const router = require('express').Router();
const c = require('../controllers/maintenanceController');
const { verifyToken, allowRoles } = require('../middleware/auth');

router.use(verifyToken);

router.get('/', c.getRecords);
router.post('/', allowRoles('admin', 'manager'), c.createRecord);
router.put('/:id', allowRoles('admin', 'manager'), c.updateRecord);
router.delete('/:id', allowRoles('admin'), c.deleteRecord);

module.exports = router;