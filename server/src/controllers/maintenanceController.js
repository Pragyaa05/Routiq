const pool = require('../config/db');

// GET /api/maintenance?vehicle_id=1
exports.getRecords = async (req, res) => {
  try {
    const { vehicle_id } = req.query;
    let sql = `SELECT m.*, v.reg_no FROM maintenance_records m
               JOIN vehicles v ON m.vehicle_id = v.id WHERE 1=1`;
    const params = [];
    if (vehicle_id) {
      sql += ' AND m.vehicle_id = ?';
      params.push(vehicle_id);
    }
    sql += ' ORDER BY m.service_date DESC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/maintenance
exports.createRecord = async (req, res) => {
  try {
    const { vehicle_id, service_date, mileage_at_service, type, description, cost } = req.body;
    if (!vehicle_id || !service_date) {
      return res.status(400).json({ message: 'vehicle_id, service_date required' });
    }

    const [result] = await pool.query(
      `INSERT INTO maintenance_records
        (vehicle_id, service_date, mileage_at_service, type, description, cost)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [vehicle_id, service_date, mileage_at_service || null, type || 'routine', description || null, cost || 0]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ message: 'Invalid vehicle_id' });
    }
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// PUT /api/maintenance/:id (partial update)
exports.updateRecord = async (req, res) => {
  try {
    const allowed = ['vehicle_id', 'service_date', 'mileage_at_service', 'type', 'description', 'cost'];
    const fields = allowed.filter((f) => req.body[f] !== undefined);
    if (fields.length === 0) return res.status(400).json({ message: 'No valid fields' });

    const [result] = await pool.query(
      `UPDATE maintenance_records SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
      [...fields.map((f) => req.body[f]), req.params.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Record not found' });
    res.json({ message: 'Record updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// DELETE /api/maintenance/:id
exports.deleteRecord = async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM maintenance_records WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Record not found' });
    res.json({ message: 'Record deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};