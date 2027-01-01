const pool = require('../config/db');

// GET /api/vehicles?search=&status=
exports.getVehicles = async (req, res) => {
  try {
    const { search, status } = req.query;
    let sql = 'SELECT * FROM vehicles WHERE 1=1';
    const params = [];

    if (search) {
      sql += ' AND (reg_no LIKE ? OR type LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }
    sql += ' ORDER BY id DESC';

    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/vehicles/:id
exports.getVehicle = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM vehicles WHERE id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ message: 'Vehicle not found' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/vehicles
exports.createVehicle = async (req, res) => {
  try {
    const { reg_no, type, capacity_kg, manufacture_year, current_mileage, status } = req.body;

    if (!reg_no) return res.status(400).json({ message: 'reg_no required' });

    const [result] = await pool.query(
      `INSERT INTO vehicles (reg_no, type, capacity_kg, manufacture_year, current_mileage, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [reg_no, type, capacity_kg, manufacture_year, current_mileage || 0, status || 'available']
    );

    res.status(201).json({ id: result.insertId, reg_no });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Vehicle with this reg_no already exists' });
    }
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// PUT /api/vehicles/:id
exports.updateVehicle = async (req, res) => {
  try {
    const { reg_no, type, capacity_kg, manufacture_year, current_mileage, status } = req.body;

    const [result] = await pool.query(
      `UPDATE vehicles
       SET reg_no = ?, type = ?, capacity_kg = ?, manufacture_year = ?, current_mileage = ?, status = ?
       WHERE id = ?`,
      [reg_no, type, capacity_kg, manufacture_year, current_mileage, status, req.params.id]
    );

    if (result.affectedRows === 0) return res.status(404).json({ message: 'Vehicle not found' });
    res.json({ message: 'Vehicle updated' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'reg_no already exists' });
    }
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// DELETE /api/vehicles/:id
exports.deleteVehicle = async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM vehicles WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Vehicle not found' });
    res.json({ message: 'Vehicle deleted' });
  } catch (err) {
    // Shipment mein use ho raha ho toh FK error aayega
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({ message: 'Vehicle is used in shipments, cannot delete' });
    }
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};