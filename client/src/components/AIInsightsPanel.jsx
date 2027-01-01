import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowUpRight, RefreshCw, ShieldCheck, Sparkles, Wand2, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { api, getApiErrorMessage } from '../utils/api';
import { useAuth } from '../context/AuthContext';

const RISK = {
  high: { label: 'High risk', color: '#fb7185' },
  medium: { label: 'Medium risk', color: '#fbbf24' },
  low: { label: 'Low risk', color: '#34d399' },
};

// top_factors comes back as an array (MySQL 8) or a JSON string (older servers)
export function parseFactors(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  try { return JSON.parse(value); } catch { return []; }
}

const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN')}`;

// Small coloured pill used in the dashboard and in the shipments table
export function RiskChip({ level, probability, factors = [] }) {
  if (!level) return null;
  const meta = RISK[level] || RISK.low;
  const tip = factors.length ? `Why: ${factors.map((f) => `${f.label} (+${f.impact_pct}%)`).join(', ')}` : 'AI delay-risk estimate';
  return (
    <span className="risk-chip" style={{ '--risk-color': meta.color }} title={tip}>
      <span />{meta.label} · {Math.round(Number(probability) * 100)}%
    </span>
  );
}

function Stat({ label, value, color }) {
  return (
    <div className="ai-stat" style={color ? { '--stat-color': color } : undefined}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

export default function AIInsightsPanel() {
  const { user } = useAuth();
  const canScore = user?.role === 'admin' || user?.role === 'manager';
  const [state, setState] = useState({ loading: true });
  const [scoring, setScoring] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const [summary, risky, anomalies, health] = await Promise.allSettled([
      api.get('/api/predictions/summary'),
      api.get('/api/predictions/high-risk', { params: { min: 0.5, limit: 5 } }),
      api.get('/api/predictions/anomalies', { params: { limit: 5 } }),
      api.get('/api/predictions/health'),
    ]);
    if (summary.status === 'rejected') {
      const missing = summary.reason?.response?.status === 404;
      setState({ loading: false, error: missing ? 'missing' : getApiErrorMessage(summary.reason) });
      return;
    }
    setState({
      loading: false,
      summary: summary.value.data,
      risky: risky.status === 'fulfilled' ? risky.value.data : [],
      anomalies: anomalies.status === 'fulfilled' ? anomalies.value.data : [],
      mlOnline: health.status === 'fulfilled',
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  const scoreAll = async () => {
    setScoring(true);
    try {
      const { data } = await api.post('/api/predictions/backfill');
      toast.success(`Scored ${data.predicted} of ${data.total} active shipments`);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally { setScoring(false); }
  };

  const { loading, error, summary, risky = [], anomalies = [], mlOnline } = state;

  return (
    <section className="dashboard-panel ai-panel">
      <div className="ai-panel-head">
        <span className="ai-mark"><Sparkles size={16} /></span>
        <div><div className="panel-kicker">Intelligence layer</div><h3>AI Insights</h3></div>
        <div className="ai-actions">
          {summary && (
            <span className={`ai-status ${mlOnline ? 'ai-status-on' : 'ai-status-off'}`}>
              {mlOnline ? <><ShieldCheck size={12} /> Model online</> : <><WifiOff size={12} /> ML service offline</>}
            </span>
          )}
          {canScore && summary && (
            <button className="ai-btn" onClick={scoreAll} disabled={scoring || !mlOnline}>
              <Wand2 size={13} /> {scoring ? 'Scoring…' : 'Score active shipments'}
            </button>
          )}
          <button className="ai-btn ai-btn-icon" onClick={load} disabled={loading} aria-label="Refresh insights">
            <RefreshCw size={13} className={loading ? 'spin-icon' : undefined} />
          </button>
        </div>
      </div>

      {error === 'missing' && (
        <p className="ai-note">The server does not have the AI routes yet. Add <code>/api/predictions</code> to the Node backend and restart it.</p>
      )}
      {error && error !== 'missing' && <p className="ai-note">{error}</p>}
      {loading && !summary && !error && <p className="ai-note">Loading insights…</p>}

      {summary && (
        <>
          <div className="ai-stats">
            <Stat label="Active shipments" value={summary.active} />
            <Stat label="High risk" value={summary.high} color={RISK.high.color} />
            <Stat label="Medium risk" value={summary.medium} color={RISK.medium.color} />
            <Stat label="Low risk" value={summary.low} color={RISK.low.color} />
            <Stat label="Cost anomalies" value={summary.anomalies} color="#a78bfa" />
          </div>

          {summary.unscored > 0 && (
            <p className="ai-note">
              {summary.unscored} active shipment{summary.unscored > 1 ? 's have' : ' has'} no prediction yet
              (a vehicle and driver must be assigned).{canScore && ' Use "Score active shipments" to run the model.'}
            </p>
          )}

          <div className="ai-columns">
            <div>
              <div className="ai-col-title"><span>Shipments likely to be late</span><a className="panel-link" href="/shipments">All shipments <ArrowUpRight size={13} /></a></div>
              {risky.length === 0 && <div className="ai-empty"><ShieldCheck size={16} /> No high-risk shipments right now.</div>}
              {risky.map((s, i) => {
                const pct = Math.round(Number(s.delay_probability) * 100);
                const factors = parseFactors(s.top_factors).slice(0, 3);
                return (
                  <motion.div className="risk-row" key={s.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                    <div className="risk-row-top">
                      <div>
                        <div className="shipment-lr">{s.lr_no}</div>
                        <div className="shipment-route">{s.origin} <ArrowUpRight size={12} /> {s.destination}</div>
                      </div>
                      <RiskChip level={s.risk_level} probability={s.delay_probability} />
                    </div>
                    <div className="risk-meter" style={{ '--risk-color': (RISK[s.risk_level] || RISK.high).color }}><span style={{ width: `${pct}%` }} /></div>
                    {factors.length > 0 && (
                      <div className="factor-tags">
                        {factors.map((f) => <span className="factor-tag" key={f.feature}>{f.label} <b>+{f.impact_pct}%</b></span>)}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>

            <div>
              <div className="ai-col-title"><span>Unusual costs</span><a className="panel-link" href="/expenses">Expenses <ArrowUpRight size={13} /></a></div>
              {anomalies.length === 0 && <div className="ai-empty"><ShieldCheck size={16} /> No unusual expenses flagged.</div>}
              {anomalies.map((a, i) => (
                <motion.div className="risk-row" key={a.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                  <div className="risk-row-top">
                    <div>
                      <div className="shipment-lr">{a.lr_no}</div>
                      <div className="shipment-route">{a.origin} <ArrowUpRight size={12} /> {a.destination}</div>
                    </div>
                    <strong className="anomaly-amount">{money(a.total)}</strong>
                  </div>
                  <div className="anomaly-reason"><AlertTriangle size={12} /> {a.reason}</div>
                </motion.div>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
