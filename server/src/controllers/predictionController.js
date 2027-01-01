const pool = require('../config/db');
const ml = require('../services/mlService');

// GET /api/predictions/summary   (numbers for dashboard cards)
exports.summary = async (req, res) => {
  try {
    const [[active]] = await pool.query(
      `SELECT COUNT(*) AS active,
              SUM(p.risk_level = 'high')   AS high,
              SUM(p.risk_level = 'medium') AS medium,
              SUM(p.risk_level = 'low')    AS low,
              SUM(p.id IS NULL)            AS unscored
       FROM shipments s LEFT JOIN predictions p ON p.shipment_id = s.id
       WHERE s.status IN ('booked','dispatched','in_transit')`
    );
    const [[an]] = await pool.query('SELECT COUNT(*) AS anomalies FROM anomaly_flags WHERE is_anomaly = 1');
    res.json({
      active: Number(active.active),
      high: Number(active.high || 0),
      medium: Number(active.medium || 0),
      low: Number(active.low || 0),
      unscored: Number(active.unscored || 0),
      anomalies: Number(an.anomalies),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/predictions/high-risk?min=0.5&limit=20
exports.highRisk = async (req, res) => {
  try {
    const min = Number(req.query.min) || 0.5;
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const [rows] = await pool.query(
      `SELECT s.id, s.lr_no, s.origin, s.destination, s.status, s.expected_delivery,
              c.name AS customer_name, v.reg_no AS vehicle_reg_no, d.name AS driver_name,
              p.delay_probability, p.risk_level, p.top_factors, p.created_at AS predicted_at
       FROM predictions p
       JOIN shipments s ON p.shipment_id = s.id
       JOIN customers c ON s.customer_id = c.id
       LEFT JOIN vehicles v ON s.vehicle_id = v.id
       LEFT JOIN drivers  d ON s.driver_id  = d.id
       WHERE s.status IN ('booked','dispatched','in_transit') AND p.delay_probability >= ?
       ORDER BY p.delay_probability DESC
       LIMIT ?`,
      [min, limit]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/predictions/anomalies?limit=20
exports.anomalies = async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const [rows] = await pool.query(
      `SELECT a.id, a.expense_id, a.anomaly_score, a.method, a.reason, a.created_at,
              s.id AS shipment_id, s.lr_no, s.origin, s.destination,
              e.fuel, e.toll, e.driver_allowance, e.other, e.total
       FROM anomaly_flags a
       JOIN expenses  e ON a.expense_id = e.id
       JOIN shipments s ON e.shipment_id = s.id
       WHERE a.is_anomaly = 1
       ORDER BY a.anomaly_score DESC
       LIMIT ?`,
      [limit]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/predictions/shipment/:id
exports.forShipment = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM predictions WHERE shipment_id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ message: 'No prediction for this shipment yet' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/predictions/shipment/:id/refresh
exports.refresh = async (req, res) => {
  const result = await ml.predictShipment(req.params.id);
  if (!result.ok) return res.status(422).json({ message: result.reason });
  res.json(result.prediction);
};

// POST /api/predictions/backfill   (score all active shipments)
exports.backfill = async (req, res) => {
  try {
    res.json(await ml.backfillShipments());
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/predictions/health   (is the ML service reachable?)
exports.mlHealth = async (req, res) => {
  try {
    res.json(await ml.callMl('/health', null, 3000));
  } catch (err) {
    res.status(503).json({ status: 'down', message: 'ML service is not reachable. Start it with: uvicorn main:app --port 8000' });
  }
};

// GET /api/predictions/forecast?days=14   (demand forecast from the ML service)
exports.forecast = async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days) || 14, 1), 60);
  try {
    res.json(await ml.callMl(`/forecast/demand?days=${days}`, null, 8000));
  } catch (err) {
    res.status(503).json({ message: 'Forecast service is not reachable. Start the ML service on port 8000.' });
  }
};
