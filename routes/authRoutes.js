const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/authMiddleware');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/logout', authController.logout);
router.get('/me', authenticate, authController.me);
router.post('/wallet/topup', authenticate, authController.topupWallet);
router.put('/profile', authenticate, authController.updateProfile);

module.exports = router;

