const pool = require('../config/db');

exports.getDrivers = async (req, res) => {
  try {
    const { search, status } = req.query;
    let sql = 'SELECT * FROM drivers WHERE 1=1';
    const params = [];

    if (search) {
      sql += ' AND (name LIKE ? OR phone LIKE ? OR license_no LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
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

exports.getDriver = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM drivers WHERE id = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ message: 'Driver not found' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.createDriver = async (req, res) => {
  try {
    const { name, phone, license_no, license_expiry, experience_yrs, status } = req.body;
    if (!name) return res.status(400).json({ message: 'name required' });

    const [result] = await pool.query(
      `INSERT INTO drivers (name, phone, license_no, license_expiry, experience_yrs, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name, phone, license_no, license_expiry, experience_yrs || 0, status || 'available']
    );
    res.status(201).json({ id: result.insertId, name });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'license_no already exists' });
    }
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.updateDriver = async (req, res) => {
  try {
    const { name, phone, license_no, license_expiry, experience_yrs, status } = req.body;

    const [result] = await pool.query(
      `UPDATE drivers
       SET name = ?, phone = ?, license_no = ?, license_expiry = ?, experience_yrs = ?, status = ?
       WHERE id = ?`,
      [name, phone, license_no, license_expiry, experience_yrs, status, req.params.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Driver not found' });
    res.json({ message: 'Driver updated' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'license_no already exists' });
    }
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.deleteDriver = async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM drivers WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Driver not found' });
    res.json({ message: 'Driver deleted' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({ message: 'Driver is used in shipments, cannot delete' });
    }
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};