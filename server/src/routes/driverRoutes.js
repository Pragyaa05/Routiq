const router = require('express').Router();
const c = require('../controllers/driverController');
const { verifyToken, allowRoles } = require('../middleware/auth');

router.use(verifyToken);

router.get('/', c.getDrivers);
router.get('/:id', c.getDriver);
router.post('/', allowRoles('admin', 'manager'), c.createDriver);
router.put('/:id', allowRoles('admin', 'manager'), c.updateDriver);
router.delete('/:id', allowRoles('admin'), c.deleteDriver);

module.exports = router;