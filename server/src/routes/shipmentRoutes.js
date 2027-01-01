const router = require('express').Router();
const c = require('../controllers/shipmentController');
const { verifyToken, allowRoles } = require('../middleware/auth');

router.use(verifyToken);

router.get('/', c.getShipments);
router.get('/:id', c.getShipment);
router.post('/', c.createShipment);                                     // koi bhi logged-in user
router.put('/:id', allowRoles('admin', 'manager'), c.updateShipment);
router.patch('/:id/status', c.updateStatus);                            // operator bhi status badal sakta hai
router.delete('/:id', allowRoles('admin'), c.deleteShipment);

module.exports = router;