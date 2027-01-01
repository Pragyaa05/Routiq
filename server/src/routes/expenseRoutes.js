const router = require('express').Router();
const c = require('../controllers/expenseController');
const { verifyToken, allowRoles } = require('../middleware/auth');

router.use(verifyToken);

router.get('/', c.getExpenses);
router.post('/', c.createExpense);                                    // operator bhi add kar sakta hai
router.put('/:id', allowRoles('admin', 'manager'), c.updateExpense);
router.delete('/:id', allowRoles('admin'), c.deleteExpense);

module.exports = router;
