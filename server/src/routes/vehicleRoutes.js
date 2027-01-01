const router = require('express').Router();
const c = require('../controllers/vehicleController');
const { verifyToken, allowRoles } = require('../middleware/auth');

router.use(verifyToken); // sab routes login maangte hain

router.get('/', c.getVehicles);
router.get('/:id', c.getVehicle);
router.post('/', allowRoles('admin', 'manager'), c.createVehicle);
router.put('/:id', allowRoles('admin', 'manager'), c.updateVehicle);
router.delete('/:id', allowRoles('admin'), c.deleteVehicle);

module.exports = router;