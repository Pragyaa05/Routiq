const pool = require('../config/db');

const ML_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';
const ACTIVE = ['booked', 'dispatched', 'in_transit'];

const pad = (n) => String(n).padStart(2, '0');
// MySQL datetimes -> "YYYY-MM-DD HH:MM:SS" (works with or without dateStrings in db.js)
const fmt = (v) =>
  v instanceof Date
    ? `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())} ${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}`
    : String(v).slice(0, 19).replace('T', ' ');

// Small fetch wrapper with a timeout, so a slow/down ML service never hangs the ERP
async function callMl(path, body, timeoutMs = 5000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(ML_URL + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const detail = data && data.detail ? JSON.stringify(data.detail) : res.statusText;
      throw new Error(`ML service ${res.status}: ${detail}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- delay prediction ----------
const SHIPMENT_SQL = `
  SELECT s.id, s.status, s.origin, s.destination, s.distance_km, s.weight_kg,
         s.dispatch_time, s.expected_delivery,
         v.type AS vehicle_type, v.capacity_kg, v.manufacture_year,
         d.experience_yrs AS driver_experience,
         (SELECT COUNT(*) FROM maintenance_records m
           WHERE m.vehicle_id = v.id AND m.type = 'breakdown') AS vehicle_breakdowns
  FROM shipments s
  JOIN vehicles v ON s.vehicle_id = v.id
  JOIN drivers  d ON s.driver_id  = d.id
  WHERE s.id = ?`;

async function predictShipment(shipmentId) {
  try {
    const [rows] = await pool.query(SHIPMENT_SQL, [shipmentId]);
    const r = rows[0];
    if (!r) return { ok: false, reason: 'A vehicle and a driver must be assigned before a delay prediction can be made' };
    if (!ACTIVE.includes(r.status)) return { ok: false, reason: 'Shipment is already closed' };

    const need = ['distance_km', 'weight_kg', 'dispatch_time', 'expected_delivery', 'capacity_kg', 'manufacture_year', 'vehicle_type'];
    const missing = need.filter((k) => r[k] === null || r[k] === undefined);
    if (missing.length) return { ok: false, reason: `Missing data: ${missing.join(', ')}` };

    const p = await callMl('/predict/delay', {
      origin: r.origin,
      destination: r.destination,
      distance_km: Number(r.distance_km),
      weight_kg: Number(r.weight_kg),
      capacity_kg: Number(r.capacity_kg),
      dispatch_time: fmt(r.dispatch_time),
      expected_delivery: fmt(r.expected_delivery),
      vehicle_type: r.vehicle_type,
      manufacture_year: Number(r.manufacture_year),
      vehicle_breakdowns: Number(r.vehicle_breakdowns),
      driver_experience: Number(r.driver_experience),
    });

    // keep only the latest prediction per shipment
    await pool.query('DELETE FROM predictions WHERE shipment_id = ?', [shipmentId]);
    await pool.query(
      `INSERT INTO predictions (shipment_id, delay_probability, risk_level, top_factors, model_version)
       VALUES (?, ?, ?, ?, ?)`,
      [shipmentId, p.delay_probability, p.risk_level, JSON.stringify(p.top_factors), p.model_version]
    );
    return {
      ok: true,
      prediction: { delay_probability: p.delay_probability, risk_level: p.risk_level, top_factors: p.top_factors, model_version: p.model_version },
    };
  } catch (err) {
    console.error('[ml] predictShipment failed:', err.message);
    return { ok: false, reason: 'ML service unavailable' };
  }
}

async function backfillShipments() {
  const [rows] = await pool.query(`SELECT id FROM shipments WHERE status IN ('booked','dispatched','in_transit')`);
  let done = 0, skipped = 0;
  for (const { id } of rows) {
    const res = await predictShipment(id);
    res.ok ? done++ : skipped++;
  }
  return { total: rows.length, predicted: done, skipped };
}

// ---------- cost anomaly check ----------
async function checkExpense(expenseId) {
  try {
    const [rows] = await pool.query(
      `SELECT e.fuel, e.toll, e.driver_allowance, e.other,
              s.origin, s.destination, s.distance_km, s.weight_kg, v.capacity_kg
       FROM expenses e
       JOIN shipments s ON e.shipment_id = s.id
       JOIN vehicles  v ON s.vehicle_id  = v.id
       WHERE e.id = ?`,
      [expenseId]
    );
    const r = rows[0];
    if (!r || r.distance_km === null || r.capacity_kg === null) return { ok: false, reason: 'Shipment needs a vehicle and distance' };

    const a = await callMl('/detect/anomaly', {
      origin: r.origin, destination: r.destination,
      distance_km: Number(r.distance_km), weight_kg: Number(r.weight_kg || 0), capacity_kg: Number(r.capacity_kg),
      fuel: Number(r.fuel), toll: Number(r.toll), driver_allowance: Number(r.driver_allowance), other: Number(r.other),
    });

    await pool.query('DELETE FROM anomaly_flags WHERE expense_id = ?', [expenseId]);
    if (a.is_anomaly) {
      await pool.query(
        `INSERT INTO anomaly_flags (expense_id, anomaly_score, is_anomaly, method, reason) VALUES (?, ?, 1, ?, ?)`,
        [expenseId, a.score, String(a.method).slice(0, 30), String(a.reason).slice(0, 255)]
      );
    }
    return { ok: true, is_anomaly: a.is_anomaly, reason: a.reason };
  } catch (err) {
    console.error('[ml] checkExpense failed:', err.message);
    return { ok: false, reason: 'ML service unavailable' };
  }
}

module.exports = { callMl, predictShipment, backfillShipments, checkExpense };
