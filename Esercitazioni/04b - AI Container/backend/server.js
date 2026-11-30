const express = require('express');

const PORT = process.env.PORT || 3000;
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 120000);
const MAX_MESSAGES = 20;
const MAX_CHARS = 2000;
const SYSTEM_PROMPT =
  process.env.SYSTEM_PROMPT ||
  'Sei un assistente utile. Rispondi sempre in italiano, in modo breve e chiaro.';

const models = new Map(
  (process.env.MODELS || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const i = entry.indexOf('=');
      return [entry.slice(0, i), entry.slice(i + 1)];
    })
);

const app = express();
app.use(express.json({ limit: '100kb' }));

function validate(body) {
  const { model, messages } = body || {};
  if (typeof model !== 'string' || !models.has(model)) {
    return { status: 400, error: `Modello non supportato. Disponibili: ${[...models.keys()].join(', ')}` };
  }
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    return { status: 400, error: `Servono da 1 a ${MAX_MESSAGES} messaggi` };
  }
  for (const m of messages) {
    const ok =
      m && ['user', 'assistant'].includes(m.role) &&
      typeof m.content === 'string' && m.content.trim() && m.content.length <= MAX_CHARS;
    if (!ok) {
      return { status: 400, error: `Messaggi non validi (ruolo user/assistant, testo non vuoto, max ${MAX_CHARS} caratteri)` };
    }
  }
  if (messages[messages.length - 1].role !== 'user') {
    return { status: 400, error: "L'ultimo messaggio deve essere dell'utente" };
  }
  return null;
}

app.post('/api/chat', async (req, res) => {
  const invalid = validate(req.body);
  if (invalid) return res.status(invalid.status).json({ error: invalid.error });

  const { model, messages } = req.body;
  const url = models.get(model);

  const payload = {
    model,
    stream: false,
    think: false,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      ...messages.map(({ role, content }) => ({ role, content })),
    ],
  };

  const started = Date.now();
  try {
    const response = await fetch(`${url}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      const text = await response.text();
      if (response.status === 404 || /not found/i.test(text)) {
        return res.status(503).json({ error: 'Modello non ancora scaricato nel container (vedi README: ollama pull).' });
      }
      console.error('Errore da Ollama:', response.status, text);
      return res.status(502).json({ error: 'Errore dal servizio del modello.' });
    }

    const data = await response.json();
    res.json({
      model,
      reply: data.message?.content ?? '',
      elapsedMs: Date.now() - started,
    });
  } catch (err) {
    if (err.name === 'TimeoutError') {
      return res.status(504).json({ error: 'Il modello ha impiegato troppo tempo a rispondere.' });
    }
    console.error('Ollama non raggiungibile:', err.cause?.code || err.message);
    res.status(503).json({ error: 'Il container del modello non è raggiungibile (avviato? ancora in avvio?).' });
  }
});

app.listen(PORT, () => {
  console.log(`Backend in ascolto sulla porta ${PORT}`);
  for (const [m, u] of models) console.log(`  ${m} -> ${u}`);
});
