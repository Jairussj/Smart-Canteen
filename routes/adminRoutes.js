const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { authenticate, requireRole } = require('../middleware/authMiddleware');

// Protect all admin routes
router.use(authenticate, requireRole('admin'));

// Analytics
router.get('/analytics', adminController.getDashboardAnalytics);

// User & Staff Management
router.get('/users', adminController.getUsersList);
router.post('/users', adminController.createUserAccount);
router.patch('/users/:id/toggle-status', adminController.toggleUserStatus);
router.patch('/users/:id/role', adminController.updateUserRole);
router.delete('/users/:id', adminController.deleteUser);

// Categories
router.post('/categories', adminController.addCategory);
router.put('/categories/:id', adminController.updateCategory);
router.delete('/categories/:id', adminController.deleteCategory);

// System Settings
router.get('/settings', adminController.getSettings);
router.put('/settings', adminController.updateSettings);

// Reports
router.get('/reports', adminController.getSalesReport);

module.exports = router;

