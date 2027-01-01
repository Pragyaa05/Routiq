import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Maximize2, Minimize2, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { api, getApiErrorMessage } from '../utils/api';

const SUGGESTIONS = [
  'Which shipments have a high delay risk?',
  'Which vehicles require attention?',
  'Show unusual expenses',
  'Forecast demand for the next 7 days',
  'Which routes are most delayed?',
];

const TOOL_LABELS = {
  get_shipment_summary: 'Shipment summary', get_high_risk_shipments: 'Delay-risk model', get_delayed_shipments: 'Late deliveries',
  get_shipment_details: 'Shipment lookup', get_vehicles_needing_attention: 'Maintenance check', get_cost_anomalies: 'Anomaly detector',
  get_demand_forecast: 'Demand forecast', get_fleet_status: 'Fleet status', get_top_delay_routes: 'Route analysis',
};

const GREETING = { role: 'assistant', content: 'Hi! I am the Routiq assistant. Ask me about delay risk, vehicles, unusual expenses, demand or any LR number.' };

function Inline({ text }) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>);
}

function Bubble({ message }) {
  const lines = message.content.split('\n').filter((l) => l.trim() !== '');
  return (
    <div className={`chat-row chat-row-${message.role}`}>
      <div className={`chat-bubble chat-bubble-${message.role}`}>
        {lines.map((line, i) => line.startsWith('- ')
          ? <div className="chat-bullet" key={i}><i className="chat-dot" /><div className="chat-bullet-text"><Inline text={line.slice(2)} /></div></div>
          : <p key={i}><Inline text={line} /></p>)}
        {message.tools?.length > 0 && (
          <div className="chat-tools">{[...new Set(message.tools)].map((t) => <span key={t}>{TOOL_LABELS[t] || t}</span>)}</div>
        )}
      </div>
    </div>
  );
}

export default function AssistantChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([GREETING]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [full, setFull] = useState(false);
  const [mode, setMode] = useState(null);
  const endRef = useRef(null);

  useEffect(() => {
    if (open && mode === null) api.get('/api/assistant/status').then((r) => setMode(r.data.mode)).catch(() => setMode('offline'));
  }, [open, mode]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy, open, full]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') (full ? setFull(false) : setOpen(false)); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, full]);

  const send = async (text) => {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    const history = messages.filter((m) => m !== GREETING).map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, { role: 'user', content: message }]);
    setInput('');
    setBusy(true);
    try {
      const { data } = await api.post('/api/assistant/chat', { message, history });
      setMode(data.mode);
      setMessages((m) => [...m, { role: 'assistant', content: data.reply, tools: data.tools_used }]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'assistant', content: `Sorry, something went wrong. ${getApiErrorMessage(err)}` }]);
    } finally { setBusy(false); }
  };

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div className={`assistant-panel ${full ? 'assistant-panel-full' : ''}`} initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 24, scale: 0.97 }} transition={{ duration: 0.2 }}>
            <div className="assistant-head">
              <span className="ai-mark"><Sparkles size={15} /></span>
              <div><strong>Routiq Assistant</strong><small>{mode === 'claude' ? 'AI language model + your live data' : mode === 'nlp' ? 'Our own trained NLP model + your live data' : mode === 'rules' ? 'Keyword answers from your live data' : 'Ask about your operations'}</small></div>
              <div className="assistant-head-actions">
                <button onClick={() => setMessages([GREETING])} aria-label="New chat" title="New chat"><RotateCcw size={14} /></button>
                <button onClick={() => setFull((v) => !v)} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen (Esc)' : 'Full screen'}>{full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
                <button onClick={() => { setOpen(false); setFull(false); }} aria-label="Close assistant" title="Close"><X size={16} /></button>
              </div>
            </div>
            <div className="assistant-body">
              {messages.map((m, i) => <Bubble key={i} message={m} />)}
              {busy && <div className="chat-row chat-row-assistant"><div className="chat-bubble chat-bubble-assistant chat-typing"><i /><i /><i /></div></div>}
              {messages.length === 1 && (
                <div className="chat-suggestions">{SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>
              )}
              <div ref={endRef} />
            </div>
            <div className="assistant-input">
              <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="Ask about shipments, vehicles, costs..." maxLength={500} />
              <button onClick={() => send()} disabled={busy || !input.trim()} aria-label="Send"><Send size={15} /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!open && (
        <motion.button className="assistant-fab" onClick={() => setOpen(true)} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} whileHover={{ y: -2 }}>
          <Sparkles size={16} /> Ask AI
        </motion.button>
      )}
    </>
  );
}
