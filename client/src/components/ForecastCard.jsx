import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarRange } from 'lucide-react';
import { api, getApiErrorMessage } from '../utils/api';

const RANGES = [7, 14, 28];
const short = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function ForecastTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="forecast-tip">
      <strong>{d.weekday}, {short(d.date)}</strong>
      <span>About {Math.round(d.forecast)} shipments</span>
      <span>Likely range {Math.round(d.low)} to {Math.round(d.high)}</span>
      <span>About {d.vehicles_needed} vehicles needed</span>
    </div>
  );
}

export default function ForecastCard() {
  const [days, setDays] = useState(14);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setData(null); setError('');
    api.get('/api/predictions/forecast', { params: { days } })
      .then((r) => alive && setData(r.data))
      .catch((e) => alive && setError(e.response?.status === 503 ? 'offline' : e.response?.status === 404 ? 'missing' : getApiErrorMessage(e)));
    return () => { alive = false; };
  }, [days]);

  const rows = data?.days.map((d) => ({ ...d, label: `${d.weekday} ${d.date.slice(8)}` })) || [];
  const busiest = rows.length ? rows.reduce((a, b) => (b.forecast > a.forecast ? b : a)) : null;
  const peakVehicles = rows.length ? Math.max(...rows.map((r) => r.vehicles_needed)) : 0;

  return (
    <section className="dashboard-panel forecast-panel">
      <div className="ai-panel-head">
        <span className="ai-mark"><CalendarRange size={16} /></span>
        <div><div className="panel-kicker">Demand forecasting</div><h3>Expected shipments</h3></div>
        <div className="ai-actions">
          {RANGES.map((r) => (
            <button key={r} className={`ai-btn ${days === r ? 'forecast-range-on' : ''}`} onClick={() => setDays(r)}>{r} days</button>
          ))}
        </div>
      </div>

      {error === 'offline' && <p className="ai-note">The forecast service is offline. Start the ML service (uvicorn, port 8000) and refresh.</p>}
      {error === 'missing' && <p className="ai-note">The server has no forecast route yet. Add the updated prediction controller and routes, then restart Node.</p>}
      {error && error !== 'offline' && error !== 'missing' && <p className="ai-note">{error}</p>}
      {!data && !error && <p className="ai-note">Loading forecast…</p>}

      {data && (
        <>
          <div className="ai-stats forecast-stats">
            <div className="ai-stat"><strong>{Math.round(data.total_forecast)}</strong><span>Shipments in the next {days} days</span></div>
            <div className="ai-stat"><strong>{(data.total_forecast / days).toFixed(1)}</strong><span>Average per day</span></div>
            <div className="ai-stat"><strong>{busiest.weekday} {busiest.date.slice(8)}</strong><span>Busiest day (~{Math.round(busiest.forecast)})</span></div>
            <div className="ai-stat" style={{ '--stat-color': '#a78bfa' }}><strong>~{peakVehicles}</strong><span>Vehicles needed on the peak day</span></div>
          </div>

          <div className="forecast-chart">
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={rows} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="rgba(148,163,184,0.16)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 9, fill: '#94a3b8' }} interval={days > 14 ? 1 : 0} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 9, fill: '#94a3b8' }} />
                <Tooltip content={<ForecastTip />} cursor={{ fill: 'rgba(139,92,246,0.08)' }} />
                <Bar dataKey="forecast" radius={[6, 6, 0, 0]} isAnimationActive>
                  {rows.map((r) => <Cell key={r.date} fill={r.weekday === 'Sun' ? '#475569' : '#8b5cf6'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="factor-tags">
            {data.weeks.map((w) => (
              <span className="factor-tag" key={w.week_start}>{short(w.week_start)} to {short(w.week_end)}: <b>{Math.round(w.forecast)} shipments</b></span>
            ))}
          </div>
          <p className="ai-note">Based on past dispatch patterns (weekday, season and trend). "Vehicles needed" is a rough planning estimate, not an exact figure.</p>
        </>
      )}
    </section>
  );
}
