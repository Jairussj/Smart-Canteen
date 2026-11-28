const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { authenticate, optionalAuth } = require('../middleware/authMiddleware');

router.post('/', authenticate, orderController.createOrder);
router.get('/my-orders', authenticate, orderController.getUserOrders);
router.get('/track/:idOrToken', optionalAuth, orderController.getOrderDetails);
router.post('/:id/cancel', authenticate, orderController.cancelOrder);
router.post('/review', authenticate, orderController.submitReview);

module.exports = router;

