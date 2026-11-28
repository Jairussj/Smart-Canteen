const express = require('express');
const router = express.Router();
const foodController = require('../controllers/foodController');

router.get('/items', foodController.getFoodItems);
router.get('/items/:id', foodController.getFoodItemById);
router.get('/categories', foodController.getCategories);
router.get('/canteen-status', foodController.getCanteenStatus);

module.exports = router;