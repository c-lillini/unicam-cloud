## AI Container - Chat con modelli piccoli

Chat web che dialoga con due piccoli modelli linguistici (`qwen3:1.7b` e `gemma3:1b`) eseguiti in locale tramite [Ollama](https://ollama.com), ciascuno nel proprio container. L'esercitazione mostra come orchestrare piu' servizi con Docker Compose, isolando le risorse di ogni modello.

### Architettura
```
Browser ──► frontend (nginx :8080) ──/api──► backend (Node/Express :3000) ──┬──► ollama-qwen  (qwen3:1.7b, 3 GB)
                                                                            └──► ollama-gemma (gemma3:1b, 2 GB)
```

| Servizio        | Descrizione                                                                                  | Esposto sull'host |
|-----------------|----------------------------------------------------------------------------------------------|-------------------|
| `frontend`      | nginx che serve la chat statica e inoltra `/api/` al backend                                 | `8080`            |
| `backend`       | API Express: valida la richiesta, aggiunge il system prompt e la inoltra al modello scelto   | no                |
| `ollama-qwen`   | Ollama con il modello Qwen, limite di memoria 3 GB, volume `qwen-data`                       | no                |
| `ollama-gemma`  | Ollama con il modello Gemma, limite di memoria 2 GB, volume `gemma-data`                     | no                |

Tutti i servizi stanno nella rete `ai-net`: l'unico punto d'ingresso dall'esterno e' il frontend. Il backend e' l'unico a conoscere i container dei modelli.

### Avvio
Dalla cartella `Esercitazioni/04b - AI Container`:
```bash
docker compose up -d --build
```
I container Ollama usano l'immagine ufficiale `ollama/ollama` e partono **senza modelli**: vanno scaricati una sola volta, ciascuno nel proprio container.
```bash
docker compose exec ollama-qwen ollama pull qwen3:1.7b
docker compose exec ollama-gemma ollama pull gemma3:1b
```
I modelli restano nei volumi `qwen-data` e `gemma-data`, quindi non serve ripetere il download ai riavvii successivi. Finche' un modello non e' stato scaricato, la chat risponde con *"Modello non ancora scaricato nel container"*.

Terminati i download, aprire `http://localhost:8080`, scegliere il modello dal menu a tendina e scrivere un messaggio.

Per fermare lo stack:
```bash
docker compose down        # mantiene i modelli scaricati
docker compose down -v     # elimina anche i volumi (i modelli vanno riscaricati con ollama pull)
```

### Configurazione
Variabili d'ambiente (impostabili in un file `.env` accanto al `docker-compose.yml`):

| Variabile       | Default       | Descrizione                                           |
|-----------------|---------------|-------------------------------------------------------|
| `QWEN_MODEL`    | `qwen3:1.7b`  | Nome del modello che il backend cerca in `ollama-qwen`  |
| `GEMMA_MODEL`   | `gemma3:1b`   | Nome del modello che il backend cerca in `ollama-gemma` |

Il modello da scaricare con `ollama pull` deve coincidere con questo nome.

Variabili del solo backend (opzionali): `PORT` (default `3000`), `TIMEOUT_MS` (default `120000`), `SYSTEM_PROMPT` (default: assistente che risponde in italiano, in modo breve).

> Se si cambiano i modelli, aggiornare anche le `<option>` del menu in `frontend/public/index.html`, che oggi contengono i nomi di default.

### API del backend
`POST /api/chat`
```json
{
  "model": "qwen3:1.7b",
  "messages": [
    { "role": "user", "content": "Ciao, chi sei?" }
  ]
}
```
Risposta:
```json
{ "model": "qwen3:1.7b", "reply": "Ciao! Sono un assistente...", "elapsedMs": 2310 }
```

Vincoli e codici di errore:
- `400`: modello non supportato, da 1 a 20 messaggi, ruoli solo `user`/`assistant`, testo non vuoto di max 2000 caratteri, ultimo messaggio dell'utente.
- `503`: modello non ancora scaricato oppure container non raggiungibile.
- `504`: il modello ha superato `TIMEOUT_MS`.

Il system prompt e' deciso dal server e non puo' essere modificato dal client.

### Struttura
```
04b - AI Container/
├── docker-compose.yml
├── frontend/   Dockerfile, nginx.conf, public/index.html
└── backend/    Dockerfile, package.json, server.js
```
I container Ollama non hanno un Dockerfile: usano direttamente l'immagine `ollama/ollama`.

### Note
- Tutto gira su CPU: le risposte possono richiedere qualche secondo.
- I limiti `mem_limit` mostrano come vincolare la memoria di ogni modello; se un container viene terminato per memoria insufficiente, aumentare il limite nel `docker-compose.yml`.
