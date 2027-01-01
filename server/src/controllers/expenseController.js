const pool = require('../config/db');
const mlService = require('../services/mlService');
// GET /api/expenses?shipment_id=1
// Replace the existing `exports.getExpenses` in server/src/controllers/expenseController.js with this.
// GET /api/expenses?search=SYN-0042&flagged=1&shipment_id=5&page=1&limit=10
// Returns { data: [...], total, page, limit }
exports.getExpenses = async (req, res) => {
  try {
    const { search, shipment_id, flagged } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 10, 100);
    const offset = (page - 1) * limit;

    const from = `FROM expenses e
                  JOIN shipments s ON e.shipment_id = s.id
                  LEFT JOIN anomaly_flags a ON a.expense_id = e.id AND a.is_anomaly = 1`;
    let where = ' WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (s.lr_no LIKE ? OR s.origin LIKE ? OR s.destination LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (shipment_id) {
      where += ' AND e.shipment_id = ?';
      params.push(shipment_id);
    }
    if (flagged === '1') where += ' AND a.id IS NOT NULL';

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${from} ${where}`, params);

    const order = flagged === '1' ? 'a.anomaly_score DESC' : 'e.id DESC';
    const [rows] = await pool.query(
      `SELECT e.*, s.lr_no, s.origin, s.destination,
              a.is_anomaly AS flagged, a.reason AS anomaly_reason, a.anomaly_score
       ${from} ${where}
       ORDER BY ${order}
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ data: rows, total, page, limit });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};



// POST /api/expenses   (total khud calculate hota hai, mat bhejna)
exports.createExpense = async (req, res) => {
  try {
    const { shipment_id, fuel, toll, driver_allowance, other } = req.body;
    if (!shipment_id) return res.status(400).json({ message: 'shipment_id required' });

    const [result] = await pool.query(
      `INSERT INTO expenses (shipment_id, fuel, toll, driver_allowance, other)
       VALUES (?, ?, ?, ?, ?)`,
      [shipment_id, fuel || 0, toll || 0, driver_allowance || 0, other || 0]
    );
    mlService.checkExpense(result.insertId);
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ message: 'Invalid shipment_id' });
    }
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// PUT /api/expenses/:id (partial update)
exports.updateExpense = async (req, res) => {
  try {
    const allowed = ['fuel', 'toll', 'driver_allowance', 'other'];
    const fields = allowed.filter((f) => req.body[f] !== undefined);
    if (fields.length === 0) return res.status(400).json({ message: 'No valid fields' });

    const [result] = await pool.query(
      `UPDATE expenses SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
      [...fields.map((f) => req.body[f]), req.params.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Expense not found' });
    mlService.checkExpense(req.params.id);
    res.json({ message: 'Expense updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// DELETE /api/expenses/:id
exports.deleteExpense = async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM expenses WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Expense not found' });
    res.json({ message: 'Expense deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};