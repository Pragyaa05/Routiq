import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  ArrowUpRight,
  Boxes,
  CalendarClock,
  CircleAlert,
  Clock3,
  Gauge,
  PackageCheck,
  RefreshCw,
  Sparkles,
  Truck,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { api, getApiErrorMessage } from '../utils/api';
import AIInsightsPanel from '../components/AIInsightsPanel';
import ForecastCard from '../components/ForecastCard';

const SHIPMENT_STATUSES = ['booked', 'dispatched', 'in_transit', 'delivered', 'cancelled'];

const STATUS_META = {
  booked: { label: 'Booked', color: '#818cf8' },
  dispatched: { label: 'Dispatched', color: '#c084fc' },
  in_transit: { label: 'In transit', color: '#22d3ee' },
  delivered: { label: 'Delivered', color: '#34d399' },
  cancelled: { label: 'Cancelled', color: '#fb7185' },
};

const INITIAL_DASHBOARD = {
  statusCounts: SHIPMENT_STATUSES.reduce((result, status) => ({ ...result, [status]: 0 }), {}),
  deliveredRows: [],
  vehicles: [],
  latest: [],
};

function asList(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  return [];
}

function asCount(value) {
  const count = Number(value);
  return Number.isFinite(count) ? count : 0;
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('en-IN');
}

function formatDateTime(value) {
  if (!value) return 'Date not available';
  const normalized = String(value).includes(' ') ? String(value).replace(' ', 'T') : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function useCountUp(value) {
  const reduceMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState(value);

  useEffect(() => {
    if (reduceMotion) {
      setDisplayValue(value);
      return undefined;
    }

    const startValue = displayValue;
    const difference = value - startValue;
    const duration = 720;
    let frameId;
    const startTime = performance.now();

    function animate(now) {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      setDisplayValue(Math.round(startValue + difference * eased));
      if (progress < 1) frameId = requestAnimationFrame(animate);
    }

    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
    // displayValue is intentionally the animation's starting point, not a trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, reduceMotion]);

  return displayValue;
}

function StatCard({ label, value, detail, icon: Icon, tone, suffix = '', index }) {
  const animatedValue = useCountUp(value);
  return (
    <motion.article
      className={`dashboard-stat-card stat-tone-${tone}`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06, duration: 0.4 }}
    >
      <div className="stat-card-top">
        <span className="stat-label">{label}</span>
        <span className="stat-icon"><Icon size={17} /></span>
      </div>
      <div className="stat-value">{formatNumber(animatedValue)}<span className="stat-value-suffix">{suffix}</span></div>
      <div className="stat-detail"><span className="stat-detail-dot" />{detail}</div>
    </motion.article>
  );
}

function DashboardSkeleton() {
  return (
    <div className="dashboard-skeleton" aria-label="Loading dashboard">
      <div className="dashboard-stats">
        {[0, 1, 2, 3].map((item) => <div className="dashboard-skeleton-card" key={item} />)}
      </div>
      <div className="dashboard-skeleton-main">
        <div className="dashboard-skeleton-panel dashboard-skeleton-chart" />
        <div className="dashboard-skeleton-panel" />
      </div>
      <div className="dashboard-skeleton-bottom">
        <div className="dashboard-skeleton-panel" />
        <div className="dashboard-skeleton-panel" />
      </div>
    </div>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="dashboard-tooltip">
      <span>{label}</span>
      <strong>{formatNumber(payload[0].value)} shipments</strong>
    </div>
  );
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || { label: status || 'Unknown', color: '#94a3b8' };
  return (
    <span className="shipment-status" style={{ '--status-color': meta.color }}>
      <span />{meta.label}
    </span>
  );
}

function FleetStatusRow({ label, count, color, total }) {
  const percentage = total ? Math.round((count / total) * 100) : 0;
  return (
    <div className="fleet-row">
      <div className="fleet-row-label"><span className="fleet-dot" style={{ background: color }} />{label}<strong>{formatNumber(count)}</strong></div>
      <div className="fleet-meter"><span style={{ width: `${percentage}%`, background: color }} /></div>
    </div>
  );
}

function EmptyPanel({ message }) {
  return <div className="dashboard-empty"><Activity size={18} /><span>{message}</span></div>;
}

export function DashboardPage() {
  const [dashboard, setDashboard] = useState(INITIAL_DASHBOARD);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const [statusResponses, deliveredResponse, vehiclesResponse, latestResponse] = await Promise.all([
        Promise.all(SHIPMENT_STATUSES.map((status) => api.get('/api/shipments', { params: { status, limit: 1 } }))),
        api.get('/api/shipments', { params: { status: 'delivered', limit: 100 } }),
        api.get('/api/vehicles'),
        api.get('/api/shipments', { params: { limit: 6 } }),
      ]);

      const statusCounts = SHIPMENT_STATUSES.reduce((result, status, index) => {
        result[status] = asCount(statusResponses[index]?.data?.total);
        return result;
      }, {});

      setDashboard({
        statusCounts,
        deliveredRows: asList(deliveredResponse.data),
        vehicles: asList(vehiclesResponse.data),
        latest: asList(latestResponse.data),
      });
    } catch (loadError) {
      const message = getApiErrorMessage(loadError, 'Dashboard data could not be loaded right now.');
      setError(message);
      toast.error('Dashboard unavailable', { description: message });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const metrics = useMemo(() => {
    const { statusCounts, deliveredRows, vehicles } = dashboard;
    const delayedCount = deliveredRows.filter((shipment) => Number(shipment.is_delayed) === 1).length;
    const onTimeCount = Math.max(deliveredRows.length - delayedCount, 0);
    const deliveredSample = deliveredRows.length;
    const totalShipments = SHIPMENT_STATUSES.reduce((sum, status) => sum + asCount(statusCounts[status]), 0);
    const fleetCounts = vehicles.reduce((result, vehicle) => {
      const status = vehicle.status || 'unknown';
      result[status] = (result[status] || 0) + 1;
      return result;
    }, {});
    const fleetTotal = vehicles.length;
    const availableFleet = asCount(fleetCounts.available);

    return {
      totalShipments,
      inTransit: asCount(statusCounts.in_transit),
      delivered: asCount(statusCounts.delivered),
      delayedPercent: deliveredSample ? Math.round((delayedCount / deliveredSample) * 100) : 0,
      delayedCount,
      onTimeCount,
      deliveredSample,
      fleetCounts,
      fleetTotal,
      availableFleet,
      fleetAvailability: fleetTotal ? Math.round((availableFleet / fleetTotal) * 100) : 0,
      statusChart: SHIPMENT_STATUSES.map((status) => ({ name: STATUS_META[status].label, value: asCount(statusCounts[status]), color: STATUS_META[status].color })),
    };
  }, [dashboard]);

  if (isLoading && !dashboard.latest.length && !dashboard.vehicles.length) return <DashboardSkeleton />;

  return (
    <motion.div className="dashboard-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <div className="dashboard-heading">
        <div>
          <div className="eyebrow accent-eyebrow"><Gauge size={14} /> Network pulse</div>
          <h2>Welcome! Here’s the shape of your day.</h2>
          <p>A live view of movement, delivery health, and the fleet ready for its next route.</p>
        </div>
        <button className="dashboard-refresh" onClick={loadDashboard} disabled={isLoading}>
          <RefreshCw size={15} className={isLoading ? 'spin-icon' : ''} /> {isLoading ? 'Refreshing' : 'Refresh data'}
        </button>
      </div>

      {error && <div className="dashboard-alert" role="alert"><CircleAlert size={17} /><span>{error}</span><button onClick={loadDashboard}>Try again</button></div>}

      <div className="dashboard-stats">
        <StatCard label="Total shipments" value={metrics.totalShipments} detail="Across every status" icon={Boxes} tone="violet" index={0} />
        <StatCard label="In transit" value={metrics.inTransit} detail="Currently moving" icon={Truck} tone="cyan" index={1} />
        <StatCard label="Delivered" value={metrics.delivered} detail="Completed shipments" icon={PackageCheck} tone="green" index={2} />
        <StatCard label="Delayed" value={metrics.delayedPercent} suffix="%" detail={metrics.deliveredSample ? `${formatNumber(metrics.delayedCount)} of last ${formatNumber(metrics.deliveredSample)} delivered` : 'Waiting for deliveries'} icon={Clock3} tone="amber" index={3} />
      </div>

      <div className="dashboard-main-grid">
        <section className="dashboard-panel shipment-chart-panel">
          <div className="dashboard-panel-header">
            <div><div className="panel-kicker">Shipment flow</div><h3>Movement by status</h3></div>
            <div className="chart-total"><strong>{formatNumber(metrics.totalShipments)}</strong><span>total records</span></div>
          </div>
          <div className="chart-legend">
            {metrics.statusChart.map((item) => <span className="chart-legend-item" key={item.name}><span style={{ background: item.color }} />{item.name}</span>)}
          </div>
          <div className="shipment-chart-wrap">
            {metrics.totalShipments ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={metrics.statusChart} margin={{ top: 12, right: 3, left: -22, bottom: 0 }}>
                  <defs>
                    <linearGradient id="shipmentFlowGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#818cf8" stopOpacity={0.52} />
                      <stop offset="100%" stopColor="#22d3ee" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="rgba(148,163,184,0.09)" strokeDasharray="4 6" />
                  <XAxis dataKey="name" tick={{ fill: '#8f9ab9', fontSize: 10 }} tickLine={false} axisLine={false} dy={9} />
                  <YAxis allowDecimals={false} tick={{ fill: '#66718e', fontSize: 10 }} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'rgba(167,139,250,0.35)', strokeDasharray: '4 4' }} />
                  <Area type="monotone" dataKey="value" stroke="#a78bfa" strokeWidth={2.5} fill="url(#shipmentFlowGradient)" activeDot={{ r: 5, fill: '#22d3ee', stroke: '#e0e7ff', strokeWidth: 2 }} />
                </AreaChart>
              </ResponsiveContainer>
            ) : <EmptyPanel message="No shipment records yet" />}
          </div>
        </section>

        <section className="dashboard-panel delivery-health-panel">
          <div className="dashboard-panel-header"><div><div className="panel-kicker">Delivery health</div><h3>On-time vs delayed</h3></div><CalendarClock size={17} className="panel-header-icon" /></div>
          <div className="donut-layout">
            <div className="donut-chart-wrap">
              {metrics.deliveredSample ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={[{ name: 'On time', value: metrics.onTimeCount }, { name: 'Delayed', value: metrics.delayedCount }]} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="88%" paddingAngle={4} stroke="none">
                      <Cell fill="#34d399" /><Cell fill="#fb7185" />
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              ) : <div className="donut-empty"><Clock3 size={18} /><span>No deliveries yet</span></div>}
              {metrics.deliveredSample > 0 && <div className="donut-center"><strong>{Math.round((metrics.onTimeCount / metrics.deliveredSample) * 100)}%</strong><span>on time</span></div>}
            </div>
            <div className="donut-stats">
              <div className="donut-stat"><span className="donut-stat-label"><span className="donut-dot on-time" />On time</span><strong>{formatNumber(metrics.onTimeCount)}</strong></div>
              <div className="donut-stat"><span className="donut-stat-label"><span className="donut-dot delayed" />Delayed</span><strong>{formatNumber(metrics.delayedCount)}</strong></div>
              <div className="donut-note"><ArrowUpRight size={13} />Based on the latest {formatNumber(metrics.deliveredSample || 0)} delivered records.</div>
            </div>
          </div>
        </section>
      </div>

      <div className="dashboard-bottom-grid">
        <section className="dashboard-panel fleet-panel">
          <div className="dashboard-panel-header"><div><div className="panel-kicker">Fleet readiness</div><h3>Availability at a glance</h3></div><Truck size={17} className="panel-header-icon" /></div>
          <div className="fleet-summary"><div><span className="fleet-summary-label">Available now</span><strong>{metrics.fleetTotal ? `${metrics.fleetAvailability}%` : '—'}</strong></div><div className="fleet-summary-meta"><span className="status-dot" />{formatNumber(metrics.availableFleet)} of {formatNumber(metrics.fleetTotal)} vehicles ready</div></div>
          <div className="fleet-rows">
            <FleetStatusRow label="Available" count={asCount(metrics.fleetCounts.available)} color="#34d399" total={metrics.fleetTotal} />
            <FleetStatusRow label="On trip" count={asCount(metrics.fleetCounts.on_trip)} color="#22d3ee" total={metrics.fleetTotal} />
            <FleetStatusRow label="Maintenance" count={asCount(metrics.fleetCounts.maintenance)} color="#fbbf24" total={metrics.fleetTotal} />
          </div>
          {!metrics.fleetTotal && <div className="fleet-empty"><Truck size={16} /> No vehicles connected yet.</div>}
        </section>

        <section className="dashboard-panel latest-panel">
          <div className="dashboard-panel-header"><div><div className="panel-kicker">Live log</div><h3>Latest shipments</h3></div><a className="panel-link" href="/shipments">View all <ArrowUpRight size={14} /></a></div>
          {dashboard.latest.length ? (
            <div className="shipment-list">
              {dashboard.latest.map((shipment, index) => (
                <motion.div className="shipment-row" key={shipment.id || shipment.lr_no || `${shipment.origin}-${index}`} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.045 }}>
                  <div className="shipment-row-main"><div className="shipment-lr">{shipment.lr_no || 'LR pending'} <StatusBadge status={shipment.status} /></div><div className="shipment-route">{shipment.origin || 'Origin pending'} <ArrowUpRight size={12} /> {shipment.destination || 'Destination pending'}</div></div>
                  <div className="shipment-row-meta"><span>{shipment.customer_name || 'Customer not linked'}</span><time>{formatDateTime(shipment.dispatch_time || shipment.expected_delivery)}</time></div>
                </motion.div>
              ))}
            </div>
          ) : <EmptyPanel message="No shipment activity yet" />}
        </section>

      </div>

      <ForecastCard />

      <AIInsightsPanel />
    </motion.div>
  );
}
