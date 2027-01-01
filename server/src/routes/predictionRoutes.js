const router = require('express').Router();
const c = require('../controllers/predictionController');
const { verifyToken, allowRoles } = require('../middleware/auth');

router.use(verifyToken);

router.get('/summary', c.summary);
router.get('/high-risk', c.highRisk);
router.get('/anomalies', c.anomalies);
router.get('/health', c.mlHealth);
router.get('/forecast', c.forecast);
router.get('/shipment/:id', c.forShipment);
router.post('/shipment/:id/refresh', c.refresh);
router.post('/backfill', allowRoles('admin', 'manager'), c.backfill);

module.exports = router;
