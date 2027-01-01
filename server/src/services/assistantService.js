const { tools, routeIntent, lrIntent, extractArgs } = require('./assistantTools');
const ml = require('./mlService');

const apiKey = () => process.env.ANTHROPIC_API_KEY;
const model = () => process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
const endpoint = () => `${process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'}/v1/messages`;

const HELP =
  'I can answer questions about your operations. Try:\n' +
  '- Which shipments have a high delay risk?\n- Which vehicles require attention?\n- Show unusual expenses\n' +
  '- Forecast demand for the next 7 days\n- Which routes are most delayed?\n- Tell me about SYN-006025';

const systemPrompt = () =>
  `You are Routiq Assistant, built into a logistics ERP for a trucking company in India. Today is ${new Date().toISOString().slice(0, 10)}.
Rules:
- Answer ONLY from the tools. Call a tool whenever you need data. Never invent numbers, LR numbers or vehicle registrations.
- If a tool returns nothing or an error, say so plainly.
- Be concise (under about 120 words). Use short bullet lines starting with "- " for lists. Amounts in rupees (₹).
- When reasons are available, explain WHY a shipment is risky.
- Delay risk, cost anomalies and demand forecast come from machine learning models; the vehicle attention score is a rule-based estimate. Say so if relevant.
- If the question is not about Routiq operations data, politely say you can only help with shipments, vehicles, drivers, costs and demand.`;

async function runTool(name, args) {
  const t = tools[name];
  if (!t) throw new Error(`Unknown tool ${name}`);
  return t.run(args || {});
}

// ---------- mode 1: Claude chooses tools and writes the answer ----------
async function chatWithClaude(message, history) {
  const toolDefs = Object.entries(tools).map(([name, t]) => ({ name, description: t.description, input_schema: t.input_schema }));
  const messages = [...history, { role: 'user', content: message }];
  const used = [];

  for (let round = 0; round < 5; round++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    let data;
    try {
      const res = await fetch(endpoint(), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey(), 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: model(), max_tokens: 1024, system: systemPrompt(), tools: toolDefs, messages }),
        signal: ctrl.signal,
      });
      data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || `Claude API error ${res.status}`);
    } finally { clearTimeout(timer); }

    if (data.stop_reason !== 'tool_use') {
      const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      return { reply: text || HELP, tools_used: used, mode: 'claude' };
    }

    // the model asked for one or more tools: run them and send the results back
    messages.push({ role: 'assistant', content: data.content });
    const results = [];
    for (const block of data.content.filter((b) => b.type === 'tool_use')) {
      try {
        const out = await runTool(block.name, block.input);
        used.push(block.name);
        results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(out) });
      } catch (err) {
        results.push({ type: 'tool_result', tool_use_id: block.id, content: `Tool failed: ${err.message}`, is_error: true });
      }
    }
    messages.push({ role: 'user', content: results });
  }
  return { reply: 'Sorry, I could not finish that request. Please try a simpler question.', tools_used: used, mode: 'claude' };
}

// ---------- mode 2: our own trained NLP model (intent classifier) picks the tool ----------
// If the ML service is down it falls back to plain keyword matching, so the assistant never goes silent.
async function classify(message) {
  try { return await ml.callMl('/nlp/intent', { text: message }, 2500); } catch { return null; }
}

async function nlpAvailable() {
  try { return !!(await ml.callMl('/health', null, 2000)).intent_model; } catch { return false; }
}

async function chatWithRules(message) {
  const cls = await classify(message);
  const mode = cls ? 'nlp' : 'rules';
  let intent = lrIntent(message);
  if (!intent && cls) intent = cls.tool ? { tool: cls.tool, args: extractArgs(message, cls.tool) } : null;
  if (!intent && !cls) intent = routeIntent(message);
  if (!intent) return { reply: HELP, tools_used: [], mode };
  try {
    const out = await runTool(intent.tool, intent.args);
    return { reply: tools[intent.tool].format(out), tools_used: [intent.tool], mode, ...(cls ? { confidence: cls.confidence } : {}) };
  } catch (err) {
    console.error('[assistant] tool failed:', err.message);
    const hint = intent.tool === 'get_demand_forecast' ? ' Is the ML service running (uvicorn on port 8000)?' : '';
    return { reply: `I could not fetch that data right now.${hint}`, tools_used: [], mode };
  }
}

async function chat(message, history = []) {
  if (apiKey()) {
    try { return await chatWithClaude(message, history); }
    catch (err) {
      console.error('[assistant] Claude call failed, using rules:', err.message);
      const r = await chatWithRules(message);
      return { ...r, note: 'The AI model was unreachable, so a built-in answer was used.' };
    }
  }
  return chatWithRules(message);
}

async function getMode() { return apiKey() ? 'claude' : (await nlpAvailable()) ? 'nlp' : 'rules'; }

module.exports = { chat, getMode, model };
