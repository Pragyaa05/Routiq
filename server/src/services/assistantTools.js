// The "tools" the assistant can use. Every tool is a READ-ONLY question about the ERP data.
// The AI model never writes SQL: it can only pick one of these tools and fill in simple arguments.
const pool = require('../config/db');
const ml = require('./mlService');

const rupee = (v) => `₹${Number(v || 0).toLocaleString('en-IN')}`;
const d10 = (v) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : '—');
const asArray = (v) => { if (!v) return []; if (Array.isArray(v)) return v; try { return JSON.parse(v); } catch { return []; } };
const clamp = (n, lo, hi, dflt) => { n = Number(n); return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), lo), hi) : dflt; };
const bullets = (arr) => arr.map((s) => `- ${s}`).join('\n');
const ACTIVE = `('booked','dispatched','in_transit')`;
const ATTENTION_MIN = 8; // a vehicle needs attention from this rule-based score upwards

const tools = {
  get_shipment_summary: {
    label: 'Shipment summary',
    description: 'Number of shipments by status (booked, dispatched, in_transit, delivered, cancelled) and the delay rate of deliveries in the last 90 days.',
    input_schema: { type: 'object', properties: {} },
    async run() {
      const [rows] = await pool.query('SELECT status, COUNT(*) AS n FROM shipments GROUP BY status');
      const [[d]] = await pool.query(
        `SELECT COUNT(*) AS total, COALESCE(SUM(is_delayed = 1), 0) AS late_count FROM shipments
         WHERE status = 'delivered' AND actual_delivery >= NOW() - INTERVAL 90 DAY`);
      const by_status = Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
      const total = Number(d.total), delayed = Number(d.late_count);
      return {
        by_status, total_shipments: Object.values(by_status).reduce((a, b) => a + b, 0),
        delivered_last_90_days: total, late_last_90_days: delayed, late_rate_pct: total ? Math.round((delayed * 1000) / total) / 10 : 0,
      };
    },
    format: (r) => `**Shipments overview** (${r.total_shipments} in total)\n` +
      bullets(Object.entries(r.by_status).map(([k, v]) => `${k.replace('_', ' ')}: ${v}`)) +
      `\n- Last 90 days: ${r.late_last_90_days} of ${r.delivered_last_90_days} deliveries were late (${r.late_rate_pct}%)`,
  },

  get_high_risk_shipments: {
    label: 'High-risk shipments',
    description: 'Active shipments (booked, dispatched, in transit) that the ML model thinks are likely to be delayed, with the probability and main reasons. Use for questions about delay risk or shipments that may be late.',
    input_schema: { type: 'object', properties: {
      min_probability: { type: 'number', description: 'Minimum delay probability between 0 and 1. Default 0.5' },
      limit: { type: 'integer', description: 'How many shipments to return (1-10). Default 5' } } },
    async run({ min_probability, limit } = {}) {
      const min = Math.min(Math.max(Number(min_probability) || 0.5, 0), 1);
      const lim = clamp(limit, 1, 10, 5);
      const where = `FROM predictions p JOIN shipments s ON p.shipment_id = s.id JOIN customers c ON s.customer_id = c.id
                     WHERE s.status IN ${ACTIVE} AND p.delay_probability >= ?`;
      const [[cnt]] = await pool.query(`SELECT COUNT(*) AS n ${where}`, [min]);
      const [rows] = await pool.query(
        `SELECT s.lr_no, s.origin, s.destination, s.status, c.name AS customer, p.delay_probability, p.risk_level, p.top_factors
         ${where} ORDER BY p.delay_probability DESC LIMIT ?`, [min, lim]);
      return {
        total_matching: Number(cnt.n),
        shipments: rows.map((r) => ({
          lr_no: r.lr_no, route: `${r.origin} to ${r.destination}`, customer: r.customer, status: r.status,
          delay_probability_pct: Math.round(Number(r.delay_probability) * 100), risk_level: r.risk_level,
          main_reasons: asArray(r.top_factors).slice(0, 3).map((f) => f.label),
        })),
      };
    },
    format: (r) => !r.shipments.length
      ? 'No active shipment is above the risk threshold right now (or none have been scored yet; use "Score active shipments" on the dashboard).'
      : `**${r.total_matching} shipment(s) at high delay risk** (showing ${r.shipments.length}):\n` +
        bullets(r.shipments.map((s) => `${s.lr_no}: ${s.route} (${s.customer}), ${s.delay_probability_pct}% chance of delay${s.main_reasons.length ? ', mainly ' + s.main_reasons.join(', ') : ''}`)),
  },

  get_delayed_shipments: {
    label: 'Late deliveries',
    description: 'Recently delivered shipments that arrived later than the expected delivery time, with how many hours late.',
    input_schema: { type: 'object', properties: { limit: { type: 'integer', description: 'How many to return (1-10). Default 5' } } },
    async run({ limit } = {}) {
      const [rows] = await pool.query(
        `SELECT s.lr_no, s.origin, s.destination, c.name AS customer, s.actual_delivery,
                TIMESTAMPDIFF(HOUR, s.expected_delivery, s.actual_delivery) AS hours_late
         FROM shipments s JOIN customers c ON s.customer_id = c.id
         WHERE s.status = 'delivered' AND s.is_delayed = 1 ORDER BY s.actual_delivery DESC LIMIT ?`, [clamp(limit, 1, 10, 5)]);
      return { shipments: rows.map((r) => ({ lr_no: r.lr_no, route: `${r.origin} to ${r.destination}`, customer: r.customer, delivered_on: d10(r.actual_delivery), hours_late: Number(r.hours_late) })) };
    },
    format: (r) => !r.shipments.length ? 'No late deliveries found.' :
      `**Most recent late deliveries:**\n` + bullets(r.shipments.map((s) => `${s.lr_no}: ${s.route} (${s.customer}), ${s.hours_late}h late, delivered ${s.delivered_on}`)),
  },

  get_shipment_details: {
    label: 'Shipment details',
    description: 'Full details of one shipment by its LR number (for example SYN-006025 or LR-49998838): route, status, vehicle, driver, schedule, freight, delay risk and cost alerts.',
    input_schema: { type: 'object', properties: { lr_no: { type: 'string', description: 'The LR number' } }, required: ['lr_no'] },
    async run({ lr_no } = {}) {
      const lr = String(lr_no || '').trim().toUpperCase();
      const [rows] = await pool.query(
        `SELECT s.*, c.name AS customer, v.reg_no, d.name AS driver, p.delay_probability, p.risk_level, p.top_factors
         FROM shipments s JOIN customers c ON s.customer_id = c.id
         LEFT JOIN vehicles v ON s.vehicle_id = v.id LEFT JOIN drivers d ON s.driver_id = d.id
         LEFT JOIN predictions p ON p.shipment_id = s.id WHERE s.lr_no = ? LIMIT 1`, [lr]);
      const s = rows[0];
      if (!s) return { found: false, lr_no: lr };
      const [[e]] = await pool.query(
        `SELECT COALESCE(SUM(e.total), 0) AS total, MAX(a.reason) AS reason FROM expenses e
         LEFT JOIN anomaly_flags a ON a.expense_id = e.id AND a.is_anomaly = 1 WHERE e.shipment_id = ?`, [s.id]);
      return {
        found: true, lr_no: s.lr_no, route: `${s.origin} to ${s.destination}`, customer: s.customer, status: s.status,
        vehicle: s.reg_no || null, driver: s.driver || null, distance_km: Number(s.distance_km), weight_kg: Number(s.weight_kg),
        expected_delivery: s.expected_delivery ? String(s.expected_delivery).slice(0, 16) : null,
        actual_delivery: s.actual_delivery ? String(s.actual_delivery).slice(0, 16) : null,
        was_late: s.is_delayed === null ? null : Number(s.is_delayed) === 1, freight_amount: Number(s.freight_amount),
        delay_probability_pct: s.delay_probability !== null ? Math.round(Number(s.delay_probability) * 100) : null, risk_level: s.risk_level || null,
        main_reasons: asArray(s.top_factors).slice(0, 3).map((f) => f.label),
        expenses_total: Number(e.total), cost_alert: e.reason || null,
      };
    },
    format: (r) => !r.found ? `I could not find a shipment with LR number ${r.lr_no}.` :
      `**${r.lr_no}**: ${r.route}\n` + bullets([
        `Customer: ${r.customer}`, `Status: ${r.status.replace('_', ' ')}`, `Vehicle / driver: ${r.vehicle || 'not assigned'} / ${r.driver || 'not assigned'}`,
        `Distance and load: ${r.distance_km} km, ${r.weight_kg} kg`, `Expected delivery: ${r.expected_delivery || '—'}`,
        ...(r.actual_delivery ? [`Delivered: ${r.actual_delivery} (${r.was_late ? 'late' : 'on time'})`] : []),
        `Freight: ${rupee(r.freight_amount)}, expenses so far: ${rupee(r.expenses_total)}`,
        ...(r.delay_probability_pct !== null ? [`Delay risk: ${r.delay_probability_pct}% (${r.risk_level})${r.main_reasons.length ? ', mainly ' + r.main_reasons.join(', ') : ''}`] : []),
        ...(r.cost_alert ? [`Cost alert: ${r.cost_alert}`] : []),
      ]),
  },

  get_vehicles_needing_attention: {
    label: 'Vehicle maintenance check',
    description: 'Vehicles that need maintenance attention, ranked by a rule-based score from breakdowns and repairs in the last 12 months, days since the last routine service, kilometres since that service and vehicle age.',
    input_schema: { type: 'object', properties: { limit: { type: 'integer', description: 'How many vehicles (1-10). Default 5' } } },
    async run({ limit } = {}) {
      const [rows] = await pool.query(
        `SELECT v.reg_no, v.type, v.status, v.manufacture_year, v.current_mileage,
           (SELECT COUNT(*) FROM maintenance_records m WHERE m.vehicle_id = v.id AND m.type = 'breakdown' AND m.service_date >= CURDATE() - INTERVAL 365 DAY) AS breakdowns_12m,
           (SELECT COUNT(*) FROM maintenance_records m WHERE m.vehicle_id = v.id AND m.type = 'repair' AND m.service_date >= CURDATE() - INTERVAL 365 DAY) AS repairs_12m,
           (SELECT MAX(service_date) FROM maintenance_records m WHERE m.vehicle_id = v.id AND m.type = 'routine') AS last_service,
           (SELECT mileage_at_service FROM maintenance_records m WHERE m.vehicle_id = v.id AND m.type = 'routine' ORDER BY service_date DESC LIMIT 1) AS last_service_km
         FROM vehicles v`);
      const year = new Date().getFullYear();
      const scored = rows.map((v) => {
        const reasons = []; let score = 0;
        const days = v.last_service ? Math.floor((Date.now() - new Date(v.last_service)) / 864e5) : null;
        const km = v.last_service_km !== null ? Number(v.current_mileage) - Number(v.last_service_km) : null;
        if (v.breakdowns_12m > 0) { score += 3 * v.breakdowns_12m; reasons.push(`${v.breakdowns_12m} breakdown(s) in 12 months`); }
        if (v.repairs_12m > 1) { score += v.repairs_12m; reasons.push(`${v.repairs_12m} repairs in 12 months`); }
        if (days === null) { score += 2; reasons.push('no routine service on record'); }
        else if (days > 180) { score += 2; reasons.push(`last routine service ${days} days ago`); }
        if (km !== null && km > 15000) { score += 2; reasons.push(`${km.toLocaleString('en-IN')} km since last service`); }
        if (year - Number(v.manufacture_year) > 8) { score += 1; reasons.push(`${year - Number(v.manufacture_year)} years old`); }
        return { reg_no: v.reg_no, type: v.type, status: v.status, attention_score: score, reasons };
      }).filter((v) => v.attention_score >= ATTENTION_MIN).sort((a, b) => b.attention_score - a.attention_score);
      return { note: 'Rule-based maintenance score, not an ML prediction', total_flagged: scored.length, vehicles: scored.slice(0, clamp(limit, 1, 10, 5)) };
    },
    format: (r) => !r.vehicles.length ? 'No vehicle needs attention right now.' :
      `**${r.total_flagged} vehicle(s) need attention** (top ${r.vehicles.length}, rule-based score):\n` +
      bullets(r.vehicles.map((v) => `${v.reg_no} (${v.type}, ${v.status.replace('_', ' ')}): ${v.reasons.join('; ')}`)),
  },

  get_cost_anomalies: {
    label: 'Cost anomalies',
    description: 'Expenses (fuel, toll, other charges) that the anomaly detector flagged as unusually high compared with the same route and truck size.',
    input_schema: { type: 'object', properties: { limit: { type: 'integer', description: 'How many to return (1-10). Default 5' } } },
    async run({ limit } = {}) {
      const [[cnt]] = await pool.query('SELECT COUNT(*) AS n FROM anomaly_flags WHERE is_anomaly = 1');
      const [rows] = await pool.query(
        `SELECT s.lr_no, s.origin, s.destination, e.total, a.reason FROM anomaly_flags a
         JOIN expenses e ON a.expense_id = e.id JOIN shipments s ON e.shipment_id = s.id
         WHERE a.is_anomaly = 1 ORDER BY a.anomaly_score DESC LIMIT ?`, [clamp(limit, 1, 10, 5)]);
      return { total_flagged: Number(cnt.n), expenses: rows.map((r) => ({ lr_no: r.lr_no, route: `${r.origin} to ${r.destination}`, total_expense: Number(r.total), reason: r.reason })) };
    },
    format: (r) => !r.expenses.length ? 'No unusual expenses have been flagged.' :
      `**${r.total_flagged} unusual expense(s) flagged** (top ${r.expenses.length}):\n` + bullets(r.expenses.map((e) => `${e.lr_no}: ${e.route}, total ${rupee(e.total_expense)}, ${e.reason}`)),
  },

  get_demand_forecast: {
    label: 'Demand forecast',
    description: 'Forecast of how many shipments will be dispatched per day over the next days, with a rough estimate of vehicles and drivers needed. Use for questions about future demand, volume or capacity planning.',
    input_schema: { type: 'object', properties: { days: { type: 'integer', description: 'Days ahead from today (1-30). Default 7' } } },
    async run({ days } = {}) {
      const n = clamp(days, 1, 30, 7);
      const f = await ml.callMl(`/forecast/demand?days=${n}`, null, 8000);
      const busiest = f.days.reduce((a, b) => (b.forecast > a.forecast ? b : a));
      return {
        days: n, total_expected_shipments: f.total_forecast, busiest_day: `${busiest.weekday} ${busiest.date} (${busiest.forecast} shipments)`,
        peak_vehicles_needed: Math.max(...f.days.map((d) => d.vehicles_needed)), average_trip_days: f.avg_trip_days,
        daily: f.days.map((d) => ({ date: d.date, weekday: d.weekday, expected_shipments: d.forecast, vehicles_needed: d.vehicles_needed })),
        note: 'Statistical forecast; vehicles_needed is a rough planning estimate',
      };
    },
    format: (r) => `**Demand forecast for the next ${r.days} day(s):** about ${r.total_expected_shipments} shipments\n` +
      bullets([`Busiest day: ${r.busiest_day}`, `Peak need: about ${r.peak_vehicles_needed} vehicles (and drivers) on a single day`,
        ...r.daily.slice(0, 7).map((d) => `${d.weekday} ${d.date}: ~${Math.round(d.expected_shipments)} shipments, ~${d.vehicles_needed} vehicles`)]),
  },

  get_fleet_status: {
    label: 'Fleet status',
    description: 'How many vehicles and drivers are available, on a trip, in maintenance or inactive.',
    input_schema: { type: 'object', properties: {} },
    async run() {
      const [v] = await pool.query('SELECT status, COUNT(*) AS n FROM vehicles GROUP BY status');
      const [d] = await pool.query('SELECT status, COUNT(*) AS n FROM drivers GROUP BY status');
      const conv = (rows) => Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
      return { vehicles: conv(v), drivers: conv(d) };
    },
    format: (r) => `**Fleet status**\n` + bullets([
      `Vehicles: ${Object.entries(r.vehicles).map(([k, n]) => `${n} ${k.replace('_', ' ')}`).join(', ') || 'none'}`,
      `Drivers: ${Object.entries(r.drivers).map(([k, n]) => `${n} ${k.replace('_', ' ')}`).join(', ') || 'none'}`]),
  },

  get_top_delay_routes: {
    label: 'Delay-prone routes',
    description: 'Routes with the highest share of late deliveries (only routes with at least 20 delivered shipments).',
    input_schema: { type: 'object', properties: { limit: { type: 'integer', description: 'How many routes (1-10). Default 5' } } },
    async run({ limit } = {}) {
      const [rows] = await pool.query(
        `SELECT origin, destination, COUNT(*) AS total, SUM(is_delayed = 1) AS late_count FROM shipments
         WHERE status = 'delivered' AND is_delayed IS NOT NULL GROUP BY origin, destination
         HAVING COUNT(*) >= 20 ORDER BY SUM(is_delayed = 1) / COUNT(*) DESC LIMIT ?`, [clamp(limit, 1, 10, 5)]);
      return { routes: rows.map((r) => ({ route: `${r.origin} to ${r.destination}`, shipments: Number(r.total), late_pct: Math.round((Number(r.late_count) * 1000) / Number(r.total)) / 10 })) };
    },
    format: (r) => !r.routes.length ? 'Not enough delivered shipments per route yet.' :
      `**Most delay-prone routes:**\n` + bullets(r.routes.map((x) => `${x.route}: ${x.late_pct}% late (${x.shipments} shipments)`)),
  },
};

// ---- fallback: pick a tool from keywords when no AI model is configured ----
// "next 2 weeks", "30 days", "agle hafte" ... -> number of days (default 7)
function parseDays(m) {
  const num = m.match(/\b(\d{1,2})\s*(day|week|month)/);
  if (num) return Math.min(Number(num[1]) * (num[2] === 'week' ? 7 : num[2] === 'month' ? 30 : 1), 30);
  if (/month|mahine|mahina/.test(m)) return 30;
  return 7;
}

// an LR number in the text always means "show me that shipment"
function lrIntent(message) {
  const lr = message.match(/\b(?:SYN|LR)-?\d{5,}\b/i);
  return lr ? { tool: 'get_shipment_details', args: { lr_no: lr[0].toUpperCase().replace(/^([A-Z]+)-?/, '$1-') } } : null;
}

// arguments for a tool that the intent classifier picked
function extractArgs(message, tool) {
  return tool === 'get_demand_forecast' ? { days: parseDays(message.toLowerCase()) } : {};
}

function routeIntent(message) {
  const m = message.toLowerCase();
  const byLr = lrIntent(message);
  if (byLr) return byLr;
  const days = parseDays(m);
  if (/forecast|demand|volume|next (week|month)|capacity|how many (vehicles|trucks|drivers) (do we )?need/.test(m)) return { tool: 'get_demand_forecast', args: { days } };
  if (/anomal|unusual|suspicious|abnormal|expens|overspen|fuel cost|cost alert/.test(m)) return { tool: 'get_cost_anomalies', args: {} };
  if (/maintenance|attention|service|breakdown|repair|vehicle.*(issue|problem)/.test(m)) return { tool: 'get_vehicles_needing_attention', args: {} };
  if (/risk|likely.*(late|delay)|may be (late|delayed)|will.*delay|at risk|risky/.test(m)) return { tool: 'get_high_risk_shipments', args: {} };
  if (/route/.test(m)) return { tool: 'get_top_delay_routes', args: {} };
  if (/late|delayed|delay/.test(m)) return { tool: 'get_delayed_shipments', args: {} };
  if (/fleet|available|vehicles|drivers|trucks/.test(m)) return { tool: 'get_fleet_status', args: {} };
  if (/shipment|status|overview|summary|transit|how many|booked|delivered/.test(m)) return { tool: 'get_shipment_summary', args: {} };
  return null;
}

module.exports = { tools, routeIntent, lrIntent, extractArgs };
