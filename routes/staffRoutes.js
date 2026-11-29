const express = require('express');
const router = express.Router();
const staffController = require('../controllers/staffController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');
const upload = require('../middleware/uploadMiddleware');

// Protect all staff routes
router.use(authenticate, requireRole('staff', 'admin'));

// Orders Queue & Actions
router.get('/orders', staffController.getLiveOrdersQueue);
router.put('/orders/:id/status', staffController.updateOrderStatus);
router.post('/orders/verify-pickup', staffController.verifyPickupCode);

// Food Item Management
router.post('/items', upload.single('image'), staffController.addFoodItem);
router.put('/items/:id', upload.single('image'), staffController.updateFoodItem);
router.delete('/items/:id', staffController.deleteFoodItem);
router.patch('/items/:id/toggle-availability', staffController.toggleFoodAvailability);

// Inventory
router.get('/inventory', staffController.getInventoryStatus);
router.post('/inventory/:id/restock', staffController.restockItem);
router.get('/inventory/logs', staffController.getInventoryLogs);

module.exports = router;

