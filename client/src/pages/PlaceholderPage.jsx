import { motion } from 'framer-motion';
import { ArrowUpRight, Construction, Sparkles } from 'lucide-react';

const copy = {
  Overview: {
    kicker: 'The control tower is coming online',
    title: 'A calmer way to move freight.',
    body: 'Your operational pulse will live here: shipment flow, fleet readiness, and the exceptions that deserve attention first.',
    stat: 'Phase 2',
  },
  Shipments: { kicker: 'Shipment operations', title: 'Every movement, one clear view.', body: 'Bookings, dispatches, delivery risk, and live status changes will land here next.', stat: 'Phase 3' },
  Vehicles: { kicker: 'Fleet management', title: 'Know what is ready to roll.', body: 'Vehicle availability, capacity, mileage, and service history will be connected in the next phase.', stat: 'Phase 4' },
  Drivers: { kicker: 'Driver operations', title: 'The right people on every route.', body: 'Driver availability, licenses, and experience will be managed here soon.', stat: 'Phase 4' },
  Customers: { kicker: 'Customer directory', title: 'Relationships that keep routes moving.', body: 'Customer records and delivery context will be added in the resource workspace.', stat: 'Phase 4' },
  Maintenance: { kicker: 'Maintenance desk', title: 'Prevent downtime before it starts.', body: 'Service schedules, repair history, and costs will be organized here next.', stat: 'Phase 4' },
  Expenses: { kicker: 'Cost control', title: 'A sharper view of every rupee.', body: 'Fuel, tolls, allowances, and trip-level costs will be connected in the expenses workspace.', stat: 'Phase 4' },
};

export function PlaceholderPage({ title = 'Overview' }) {
  const content = copy[title] || copy.Overview;

  return (
    <motion.div className="placeholder-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <section className="hero-card">
        <div className="hero-card-glow" />
        <div className="hero-copy">
          <div className="eyebrow accent-eyebrow"><Sparkles size={14} /> {content.kicker}</div>
          <h2>{content.title}</h2>
          <p>{content.body}</p>
          <div className="hero-meta"><span className="status-dot" /> Connected to your backend contract <ArrowUpRight size={14} /></div>
        </div>
        <div className="hero-phase">
          <div className="hero-phase-icon"><Construction size={20} /></div>
          <span>Delivery roadmap</span>
          <strong>{content.stat}</strong>
          <small>Auth + shell are ready</small>
        </div>
      </section>
      <div className="placeholder-grid">
        <div className="placeholder-panel placeholder-panel-wide"><div className="skeleton-line skeleton-line-long" /><div className="skeleton-line skeleton-line-medium" /><div className="skeleton-chart"><span /><span /><span /><span /><span /></div></div>
        <div className="placeholder-panel"><div className="placeholder-panel-heading"><span>Next signal</span><span className="soft-badge">Soon</span></div><p className="placeholder-panel-title">Turn operational data into decisions.</p><p className="placeholder-panel-copy">This surface is intentionally reserved for the next approved build phase.</p></div>
      </div>
    </motion.div>
  );
}
