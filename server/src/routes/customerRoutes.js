const router = require('express').Router();
const c = require('../controllers/customerController');
const { verifyToken, allowRoles } = require('../middleware/auth');

router.use(verifyToken);

router.get('/', c.getCustomers);
router.get('/:id', c.getCustomer);
router.post('/', allowRoles('admin', 'manager', 'operator'), c.createCustomer);
router.put('/:id', allowRoles('admin', 'manager'), c.updateCustomer);
router.delete('/:id', allowRoles('admin'), c.deleteCustomer);

module.exports = router;