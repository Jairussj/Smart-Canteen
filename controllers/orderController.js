const { pool } = require('../config/db');
const { evaluateCanteenOpen } = require('../utils/canteenStatus');
const {
  notifyNewOrder,
  notifyOrderStatus,
  notifyInventoryAlert
} = require('../sockets/socketManager');

// Helper to generate readable token like "T-105"
function generateOrderToken() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const prefix = letters.charAt(Math.floor(Math.random() * letters.length));
  const num = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${num}`;
}

// Helper to generate 4-digit verification PIN
function generateVerificationCode() {
  return Math.floor(1000 + Math.random() * 9000).toString();
}

// 1. Create New Order
async function createOrder(req, res) {
  const connection = await pool.getConnection();
  try {
    const userId = req.user.id;
    const {
      items,
      payment_method,
      pickup_type,
      scheduled_time,
      special_instructions
    } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      connection.release();
      return res.status(400).json({
        success: false,
        message: 'Your cart is empty. Please add items before placing an order.'
      });
    }

    if (!['upi', 'card'].includes(payment_method)) {
      connection.release();
      return res.status(400).json({
        success: false,
        message: 'Please choose a valid payment method (upi or card).'
      });
    }

    // Start database transaction
    await connection.beginTransaction();

    // Check canteen open status and configured opening/closing hours
    const [statusRows] = await connection.query(
      "SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('canteen_status', 'canteen_opening_time', 'canteen_closing_time')"
    );
    const canteenSettings = {};
    statusRows.forEach(r => { canteenSettings[r.setting_key] = r.setting_value; });
    const evalStatus = evaluateCanteenOpen(canteenSettings);

    if (!evalStatus.isOpen) {
      await connection.rollback();
      connection.release();
      return res.status(400).json({
        success: false,
        message: evalStatus.closedReason
      });
    }

    let subtotal = 0;
    const orderItemsToInsert = [];
    const lowStockAlerts = [];

    // Verify stock & calculate subtotal for each item
    for (const item of items) {
      const foodId = parseInt(item.food_id);
      const qty = parseInt(item.quantity);

      if (!foodId || !qty || qty <= 0) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          success: false,
          message: 'Invalid item or quantity in order.'
        });
      }

      // Lock row for update
      const [foodRows] = await connection.query(
        'SELECT id, name, price, is_available, stock_quantity, min_threshold FROM food_items WHERE id = ? FOR UPDATE',
        [foodId]
      );

      if (foodRows.length === 0) {
        await connection.rollback();
        connection.release();
        return res.status(404).json({
          success: false,
          message: `Food item ID ${foodId} not found.`
        });
      }

      const food = foodRows[0];

      if (!food.is_available) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          success: false,
          message: `"${food.name}" is currently unavailable.`
        });
      }

      if (food.stock_quantity < qty) {
        await connection.rollback();
        connection.release();
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for "${food.name}". Only ${food.stock_quantity} left.`
        });
      }

      const itemPrice = parseFloat(food.price);
      const itemSubtotal = itemPrice * qty;
      subtotal += itemSubtotal;

      const newStock = food.stock_quantity - qty;
      orderItemsToInsert.push({
        food_item_id: food.id,
        item_name: food.name,
        unit_price: itemPrice,
        quantity: qty,
        subtotal: itemSubtotal,
        previous_quantity: food.stock_quantity,
        new_quantity: newStock,
        min_threshold: food.min_threshold
      });

      // Update food stock
      await connection.query(
        'UPDATE food_items SET stock_quantity = ? WHERE id = ?',
        [newStock, food.id]
      );

      // Record inventory log
      await connection.query(
        `INSERT INTO inventory_logs 
         (food_item_id, action_type, quantity_changed, previous_quantity, new_quantity, notes, created_by)
         VALUES (?, 'order_deduct', ?, ?, ?, 'Deducted for user order', ?)`,
        [food.id, -qty, food.stock_quantity, newStock, userId]
      );

      if (newStock <= food.min_threshold) {
        lowStockAlerts.push({
          id: food.id,
          name: food.name,
          stock_quantity: newStock
        });
      }
    }

    // Calculate tax and discount
    const [taxSetting] = await connection.query(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'tax_rate_percent'"
    );
    const taxRate = taxSetting.length > 0 ? parseFloat(taxSetting[0].setting_value) : 5;
    const taxAmount = parseFloat(((subtotal * taxRate) / 100).toFixed(2));

    const discountAmount = 0.00;
    const finalAmount = parseFloat((subtotal + taxAmount).toFixed(2));

    const orderToken = generateOrderToken();
    const verificationCode = generateVerificationCode();
    const transactionId = 'TXN-' + Date.now() + '-' + Math.floor(1000 + Math.random() * 9000);
    const paymentStatus = 'paid';

    const normalizedPickupType = pickup_type === 'scheduled' ? 'scheduled' : 'immediate';
    const resolvedScheduledTime =
      normalizedPickupType === 'scheduled'
        ? scheduled_time || null
        : pickup_type && pickup_type !== 'immediate'
          ? pickup_type
          : scheduled_time || null;
    const finalPickupType = resolvedScheduledTime ? 'scheduled' : 'immediate';

    // Insert Order
    const [orderResult] = await connection.query(
      `INSERT INTO orders 
       (order_token, user_id, total_amount, tax_amount, discount_amount, final_amount, 
        payment_method, payment_status, transaction_id, order_status, pickup_type, 
        scheduled_time, special_instructions, verification_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'placed', ?, ?, ?, ?)`,
      [
        orderToken,
        userId,
        subtotal,
        taxAmount,
        discountAmount,
        finalAmount,
        payment_method,
        paymentStatus,
        transactionId,
        finalPickupType,
        resolvedScheduledTime,
        special_instructions || null,
        verificationCode
      ]
    );

    const orderId = orderResult.insertId;

    // Insert Order Items
    for (const item of orderItemsToInsert) {
      await connection.query(
        `INSERT INTO order_items 
         (order_id, food_item_id, item_name, unit_price, quantity, subtotal)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [orderId, item.food_item_id, item.item_name, item.unit_price, item.quantity, item.subtotal]
      );
    }

    // Insert initial status history
    await connection.query(
      `INSERT INTO order_status_history (order_id, status, notes, created_by)
       VALUES (?, 'placed', 'Order placed successfully by user', ?)`,
      [orderId, userId]
    );

    // Commit Transaction
    await connection.commit();
    connection.release();

    // Prepare full order object for real-time broadcast
    const [fullOrderRows] = await pool.query(
      `SELECT o.*, u.name as user_name, u.phone as user_phone, u.college_id
       FROM orders o
       JOIN users u ON o.user_id = u.id
       WHERE o.id = ?`,
      [orderId]
    );
    const fullOrder = {
      ...fullOrderRows[0],
      items: orderItemsToInsert
    };

    // Emit Real-Time Socket Event to Staff and Admin
    notifyNewOrder(fullOrder);

    // Emit Low Stock alerts if any
    for (const lowItem of lowStockAlerts) {
      notifyInventoryAlert(lowItem);
    }

    return res.status(201).json({
      success: true,
      message: 'Order placed successfully!',
      order: {
        id: orderId,
        order_token: orderToken,
        verification_code: verificationCode,
        total_amount: subtotal,
        tax_amount: taxAmount,
        discount_amount: discountAmount,
        final_amount: finalAmount,
        payment_method,
        payment_status: paymentStatus,
        transaction_id: transactionId,
        order_status: 'placed',
        pickup_type: finalPickupType,
        scheduled_time: resolvedScheduledTime,
        created_at: new Date().toISOString(),
        items: orderItemsToInsert
      }
    });
  } catch (err) {
    await connection.rollback();
    connection.release();
    console.error('createOrder error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to place order. ' + (err.message || '')
    });
  }
}

// 2. Get User Orders
async function getUserOrders(req, res) {
  try {
    const userId = req.user.id;
    const { status } = req.query;

    let query = `
      SELECT o.id, o.order_token, o.total_amount, o.tax_amount, o.discount_amount, 
             o.final_amount, o.payment_method, o.payment_status, o.transaction_id, 
             o.order_status, o.pickup_type, o.scheduled_time, o.special_instructions, 
             o.verification_code, o.created_at, o.updated_at
      FROM orders o
      WHERE o.user_id = ?
    `;
    const params = [userId];

    if (status) {
      query += ` AND o.order_status = ?`;
      params.push(status);
    }

    query += ` ORDER BY o.created_at DESC`;

    const [orders] = await pool.query(query, params);

    // Attach items and review status for each order
    for (const order of orders) {
      const [items] = await pool.query(
        `SELECT oi.id, oi.food_item_id, oi.item_name, oi.unit_price, oi.quantity, oi.subtotal,
                f.image_url, f.food_type
         FROM order_items oi
         LEFT JOIN food_items f ON oi.food_item_id = f.id
         WHERE oi.order_id = ?`,
        [order.id]
      );
      const [userReviews] = await pool.query(
        `SELECT food_item_id, rating, comment
         FROM reviews
         WHERE order_id = ? AND user_id = ?`,
        [order.id, userId]
      );
      order.items = items;
      order.reviews = userReviews;
      order.is_rated = userReviews.length > 0;
      order.user_rating = userReviews.length > 0 ? userReviews[0].rating : null;
      order.final_amount = parseFloat(order.final_amount);
      order.total_amount = parseFloat(order.total_amount);
    }

    return res.json({
      success: true,
      orders
    });
  } catch (err) {
    console.error('getUserOrders error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch order history.'
    });
  }
}

// 3. Get Single Order by ID or Token (for Tracking Page)
async function getOrderDetails(req, res) {
  try {
    const { idOrToken } = req.params;

    const [orders] = await pool.query(
      `SELECT o.*, u.name as user_name, u.email as user_email, u.phone as user_phone, u.college_id
       FROM orders o
       JOIN users u ON o.user_id = u.id
       WHERE o.id = ? OR o.order_token = ?`,
      [idOrToken, idOrToken]
    );

    if (orders.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.'
      });
    }

    const order = orders[0];

    // If regular user, ensure they own the order
    if (req.user && req.user.role === 'user' && order.user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Access denied to this order.'
      });
    }

    // Get order items
    const [items] = await pool.query(
      `SELECT oi.id, oi.food_item_id, oi.item_name, oi.unit_price, oi.quantity, oi.subtotal,
              f.image_url, f.food_type, f.prep_time_minutes
       FROM order_items oi
       LEFT JOIN food_items f ON oi.food_item_id = f.id
       WHERE oi.order_id = ?`,
      [order.id]
    );
    order.items = items;

    // Get status history
    const [history] = await pool.query(
      `SELECT status, notes, created_at
       FROM order_status_history
       WHERE order_id = ?
       ORDER BY created_at ASC`,
      [order.id]
    );
    order.history = history;

    return res.json({
      success: true,
      order: {
        ...order,
        final_amount: parseFloat(order.final_amount),
        total_amount: parseFloat(order.total_amount),
        tax_amount: parseFloat(order.tax_amount),
        discount_amount: parseFloat(order.discount_amount)
      }
    });
  } catch (err) {
    console.error('getOrderDetails error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve order details.'
    });
  }
}

// 4. Cancel Order (User can cancel if still in 'placed' status)
async function cancelOrder(req, res) {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
    const userId = req.user.id;

    await connection.beginTransaction();

    const [orders] = await connection.query(
      'SELECT * FROM orders WHERE id = ? FOR UPDATE',
      [id]
    );

    if (orders.length === 0) {
      await connection.rollback();
      connection.release();
      return res.status(404).json({
        success: false,
        message: 'Order not found.'
      });
    }

    const order = orders[0];

    if (req.user.role === 'user' && order.user_id !== userId) {
      await connection.rollback();
      connection.release();
      return res.status(403).json({
        success: false,
        message: 'You cannot cancel an order that belongs to another user.'
      });
    }

    if (order.order_status !== 'placed') {
      await connection.rollback();
      connection.release();
      return res.status(400).json({
        success: false,
        message: `Order cannot be cancelled because it is already "${order.order_status}". Only orders with status "placed" can be cancelled.`
      });
    }

    // Restore item stock
    const [orderItems] = await connection.query(
      'SELECT food_item_id, quantity FROM order_items WHERE order_id = ?',
      [order.id]
    );

    for (const item of orderItems) {
      await connection.query(
        'UPDATE food_items SET stock_quantity = stock_quantity + ? WHERE id = ?',
        [item.quantity, item.food_item_id]
      );
      await connection.query(
        `INSERT INTO inventory_logs 
         (food_item_id, action_type, quantity_changed, previous_quantity, new_quantity, notes, created_by)
         SELECT id, 'cancellation_restock', ?, stock_quantity - ?, stock_quantity, 'Restocked due to order cancellation', ?
         FROM food_items WHERE id = ?`,
        [item.quantity, item.quantity, userId, item.food_item_id]
      );
    }

    // Mark payment as refunded if paid
    if (order.payment_status === 'paid') {
      if (order.payment_method === 'wallet') {
        await connection.query(
          'UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?',
          [order.final_amount, order.user_id]
        );
      }
      await connection.query(
        "UPDATE orders SET payment_status = 'refunded' WHERE id = ?",
        [order.id]
      );
    }

    // Update order status
    await connection.query(
      "UPDATE orders SET order_status = 'cancelled' WHERE id = ?",
      [order.id]
    );

    await connection.query(
      `INSERT INTO order_status_history (order_id, status, notes, created_by)
       VALUES (?, 'cancelled', 'Order cancelled. Stock restored and money will be refunded to your payment source.', ?)`,
      [order.id, userId]
    );

    await connection.commit();
    connection.release();

    // Real-time broadcast
    notifyOrderStatus(order.id, order.user_id, 'cancelled', {
      ...order,
      order_status: 'cancelled'
    });

    return res.json({
      success: true,
      message: 'Order cancelled successfully. Money will be refunded to your original payment source.'
    });
  } catch (err) {
    await connection.rollback();
    connection.release();
    console.error('cancelOrder error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to cancel order.'
    });
  }
}

// 5. Submit Food Item Review
async function submitReview(req, res) {
  try {
    const { order_id, food_item_id, rating, comment } = req.body;
    const userId = req.user.id;

    if (!order_id || !food_item_id || !rating) {
      return res.status(400).json({
        success: false,
        message: 'Order ID, food item, and rating are required.'
      });
    }

    // Check if order exists and is completed
    const [orders] = await pool.query(
      'SELECT id, order_status FROM orders WHERE id = ? AND user_id = ?',
      [order_id, userId]
    );

    if (orders.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found for current user.'
      });
    }

    if (orders[0].order_status !== 'completed') {
      return res.status(400).json({
        success: false,
        message: 'You can only review items from completed orders.'
      });
    }

    // Prevent duplicate rating for the same order by the same user
    const [existingReviews] = await pool.query(
      'SELECT id FROM reviews WHERE order_id = ? AND user_id = ?',
      [order_id, userId]
    );
    if (existingReviews.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'You have already submitted a rating for this order.'
      });
    }

    // Insert review
    await pool.query(
      `INSERT INTO reviews (order_id, user_id, food_item_id, rating, comment)
       VALUES (?, ?, ?, ?, ?)`,
      [order_id, userId, food_item_id, rating, comment || '']
    );

    // Recalculate food item average rating
    const [stats] = await pool.query(
      'SELECT AVG(rating) as avg_rating, COUNT(id) as count FROM reviews WHERE food_item_id = ?',
      [food_item_id]
    );

    if (stats.length > 0) {
      await pool.query(
        'UPDATE food_items SET rating_avg = ?, rating_count = ? WHERE id = ?',
        [stats[0].avg_rating || 5.0, stats[0].count || 0, food_item_id]
      );
    }

    return res.json({
      success: true,
      message: 'Thank you! Your feedback has been recorded.'
    });
  } catch (err) {
    console.error('submitReview error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to submit review.'
    });
  }
}

module.exports = {
  createOrder,
  getUserOrders,
  getOrderDetails,
  cancelOrder,
  submitReview
};

