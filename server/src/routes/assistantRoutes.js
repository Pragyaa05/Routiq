const router = require('express').Router();
const { verifyToken } = require('../middleware/auth');
const assistant = require('../services/assistantService');

router.use(verifyToken);

// GET /api/assistant/status  -> which brain is active: claude | nlp (our own model) | rules (keywords)
router.get('/status', async (req, res) => {
  const mode = await assistant.getMode();
  res.json({ mode, model: mode === 'claude' ? assistant.model() : null });
});

// POST /api/assistant/chat   body: { message, history: [{role, content}] }
router.post('/chat', async (req, res) => {
  const message = String(req.body?.message || '').trim().slice(0, 500);
  if (!message) return res.status(400).json({ message: 'message is required' });

  let history = (Array.isArray(req.body?.history) ? req.body.history : [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }));
  while (history.length && history[0].role !== 'user') history.shift();   // must start with a user turn

  try {
    res.json(await assistant.chat(message, history));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'The assistant failed. Please try again.' });
  }
});

module.exports = router;
