const pool = require('../config/db');
const mlService = require('../services/mlService');
const SELECT_JOINED = `
  SELECT s.*,
         c.name AS customer_name,
         v.reg_no AS vehicle_reg_no,
         d.name AS driver_name,
         p.delay_probability, p.risk_level, p.top_factors
  FROM shipments s
  JOIN customers c ON s.customer_id = c.id
  LEFT JOIN vehicles v ON s.vehicle_id = v.id
  LEFT JOIN drivers d ON s.driver_id = d.id
  LEFT JOIN predictions p ON p.shipment_id = s.id
`;

// GET /api/shipments?search=&status=&page=1&limit=10
exports.getShipments = async (req, res) => {
  try {
    const { search, status, customer_id } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 10, 100);
    const offset = (page - 1) * limit;

    let where = ' WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (s.lr_no LIKE ? OR s.origin LIKE ? OR s.destination LIKE ? OR c.name LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (status) {
      where += ' AND s.status = ?';
      params.push(status);
    }
    if (customer_id) {
      where += ' AND s.customer_id = ?';
      params.push(customer_id);
    }

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM shipments s JOIN customers c ON s.customer_id = c.id ${where}`,
      params
    );

    const [rows] = await pool.query(
      `${SELECT_JOINED} ${where} ORDER BY s.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ data: rows, total: countRows[0].total, page, limit });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/shipments/:id
exports.getShipment = async (req, res) => {
  try {
    const [rows] = await pool.query(`${SELECT_JOINED} WHERE s.id = ?`, [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ message: 'Shipment not found' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/shipments
exports.createShipment = async (req, res) => {
  try {
    const {
      lr_no, customer_id, vehicle_id, driver_id, origin, destination,
      distance_km, weight_kg, goods_description,
      dispatch_time, expected_delivery, freight_amount,
    } = req.body;

    if (!customer_id || !origin || !destination) {
      return res.status(400).json({ message: 'customer_id, origin, destination required' });
    }

    // lr_no nahi diya toh auto-generate
    const finalLr = lr_no || `LR-${Date.now().toString().slice(-8)}`;

    const [result] = await pool.query(
      `INSERT INTO shipments
        (lr_no, customer_id, vehicle_id, driver_id, origin, destination,
         distance_km, weight_kg, goods_description, dispatch_time,
         expected_delivery, freight_amount, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        finalLr, customer_id, vehicle_id || null, driver_id || null, origin, destination,
        distance_km, weight_kg, goods_description, dispatch_time || null,
        expected_delivery || null, freight_amount || 0, req.user.id,
      ]
    );

   const ml = await mlService.predictShipment(result.insertId);
res.status(201).json({ id: result.insertId, lr_no: finalLr, prediction: ml.ok ? ml.prediction : null });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'lr_no already exists' });
    }
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ message: 'Invalid customer_id / vehicle_id / driver_id' });
    }
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// PUT /api/shipments/:id
exports.updateShipment = async (req, res) => {
  try {
    const {
      customer_id, vehicle_id, driver_id, origin, destination,
      distance_km, weight_kg, goods_description,
      dispatch_time, expected_delivery, freight_amount,
    } = req.body;

    const [result] = await pool.query(
      `UPDATE shipments SET
         customer_id = ?, vehicle_id = ?, driver_id = ?, origin = ?, destination = ?,
         distance_km = ?, weight_kg = ?, goods_description = ?,
         dispatch_time = ?, expected_delivery = ?, freight_amount = ?
       WHERE id = ?`,
      [
        customer_id, vehicle_id || null, driver_id || null, origin, destination,
        distance_km, weight_kg, goods_description,
        dispatch_time || null, expected_delivery || null, freight_amount || 0,
        req.params.id,
      ]
    );

    if (result.affectedRows === 0) return res.status(404).json({ message: 'Shipment not found' });
    mlService.predictShipment(req.params.id); // result ka intezaar nahi
    res.json({ message: 'Shipment updated' });
  } catch (err) {
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ message: 'Invalid customer_id / vehicle_id / driver_id' });
    }
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// PATCH /api/shipments/:id/status   body: { "status": "delivered" }
exports.updateStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const valid = ['booked', 'dispatched', 'in_transit', 'delivered', 'cancelled'];
    if (!valid.includes(status)) {
      return res.status(400).json({ message: `status must be one of: ${valid.join(', ')}` });
    }

    const [rows] = await pool.query('SELECT * FROM shipments WHERE id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ message: 'Shipment not found' });
    const s = rows[0];

    if (status === 'delivered') {
      // actual_delivery abhi ka time, aur ML target is_delayed yahin set hota hai
      await pool.query(
        `UPDATE shipments
         SET status = 'delivered',
             actual_delivery = NOW(),
             is_delayed = (expected_delivery IS NOT NULL AND NOW() > expected_delivery)
         WHERE id = ?`,
        [s.id]
      );
    } else {
      await pool.query('UPDATE shipments SET status = ? WHERE id = ?', [status, s.id]);
    }

    // Vehicle / driver ka status sync
    const busy = status === 'dispatched' || status === 'in_transit';
    const free = status === 'delivered' || status === 'cancelled';
    if (busy || free) {
      const newStatus = busy ? 'on_trip' : 'available';
      if (s.vehicle_id) await pool.query('UPDATE vehicles SET status = ? WHERE id = ?', [newStatus, s.vehicle_id]);
      if (s.driver_id) await pool.query('UPDATE drivers SET status = ? WHERE id = ?', [newStatus, s.driver_id]);
    }

    res.json({ message: `Status updated to ${status}` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// DELETE /api/shipments/:id
exports.deleteShipment = async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM shipments WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Shipment not found' });
    res.json({ message: 'Shipment deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};