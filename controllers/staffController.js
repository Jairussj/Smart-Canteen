const { pool } = require('../config/db');
const {
  notifyOrderStatus,
  notifyInventoryAlert
} = require('../sockets/socketManager');

// 1. Get Live Orders Queue for Kitchen & Counter
async function getLiveOrdersQueue(req, res) {
  try {
    const { status, limit } = req.query;

    let query = `
      SELECT o.*, u.name as user_name, u.email as user_email, u.phone as user_phone, 
             u.college_id, u.department
      FROM orders o
      JOIN users u ON o.user_id = u.id
      WHERE 1=1
    `;
    const params = [];

    if (status && status !== 'all') {
      query += ` AND o.order_status = ?`;
      params.push(status);
    } else {
      // By default show active orders (placed, preparing, ready) or today's completed
      query += ` AND (o.order_status IN ('placed', 'preparing', 'ready') OR (o.order_status = 'completed' AND DATE(o.created_at) = CURDATE()))`;
    }

    query += ` ORDER BY 
      CASE o.order_status
        WHEN 'placed' THEN 1
        WHEN 'preparing' THEN 2
        WHEN 'ready' THEN 3
        WHEN 'completed' THEN 4
        ELSE 5
      END,
      o.created_at ASC`;

    if (limit) {
      query += ` LIMIT ?`;
      params.push(parseInt(limit));
    }

    const [orders] = await pool.query(query, params);

    // Attach items for each order
    for (const order of orders) {
      const [items] = await pool.query(
        `SELECT oi.id, oi.food_item_id, oi.item_name, oi.unit_price, oi.quantity, oi.subtotal,
                f.food_type, f.prep_time_minutes
         FROM order_items oi
         LEFT JOIN food_items f ON oi.food_item_id = f.id
         WHERE oi.order_id = ?`,
        [order.id]
      );
      order.items = items;
      order.final_amount = parseFloat(order.final_amount);
      order.total_amount = parseFloat(order.total_amount);
    }

    return res.json({
      success: true,
      count: orders.length,
      orders
    });
  } catch (err) {
    console.error('getLiveOrdersQueue error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch live orders queue.'
    });
  }
}

// 2. Update Order Status (placed -> preparing -> ready -> completed / cancelled)
async function updateOrderStatus(req, res) {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
    const { status, notes } = req.body;
    const staffId = req.user.id;

    const validStatuses = ['placed', 'preparing', 'ready', 'completed', 'cancelled'];
    if (!validStatuses.includes(status)) {
      connection.release();
      return res.status(400).json({
        success: false,
        message: `Invalid order status. Must be one of: ${validStatuses.join(', ')}`
      });
    }

    await connection.beginTransaction();

    const [orders] = await connection.query(
      `SELECT o.*, u.name as user_name, u.phone as user_phone, u.college_id
       FROM orders o
       JOIN users u ON o.user_id = u.id
       WHERE o.id = ? FOR UPDATE`,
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
    const previousStatus = order.order_status;

    if (req.user.role === 'staff' && status === 'cancelled' && previousStatus !== 'placed') {
      await connection.rollback();
      connection.release();
      return res.status(400).json({
        success: false,
        message: 'Accepted orders cannot be cancelled by canteen staff.'
      });
    }

    // If changing to cancelled, restore stock
    if (status === 'cancelled' && previousStatus !== 'cancelled') {
      const [items] = await connection.query(
        'SELECT food_item_id, quantity FROM order_items WHERE order_id = ?',
        [id]
      );
      for (const item of items) {
        await connection.query(
          'UPDATE food_items SET stock_quantity = stock_quantity + ? WHERE id = ?',
          [item.quantity, item.food_item_id]
        );
        await connection.query(
          `INSERT INTO inventory_logs 
           (food_item_id, action_type, quantity_changed, previous_quantity, new_quantity, notes, created_by)
           SELECT id, 'cancellation_restock', ?, stock_quantity - ?, stock_quantity, 'Restocked due to staff cancellation', ?
           FROM food_items WHERE id = ?`,
          [item.quantity, item.quantity, staffId, item.food_item_id]
        );
      }

      // If user paid with wallet, refund wallet
      if (order.payment_method === 'wallet' && order.payment_status === 'paid') {
        await connection.query(
          'UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?',
          [order.final_amount, order.user_id]
        );
        await connection.query(
          "UPDATE orders SET payment_status = 'refunded' WHERE id = ?",
          [id]
        );
      }
    }

    // If order was cash and is completed, mark payment as paid
    let paymentUpdateSql = '';
    if (status === 'completed' && order.payment_method === 'cash') {
      paymentUpdateSql = ", payment_status = 'paid'";
    }

    // Update order status
    await connection.query(
      `UPDATE orders SET order_status = ? ${paymentUpdateSql} WHERE id = ?`,
      [status, id]
    );

    // Record in history
    const statusLabel = status === 'preparing' ? 'accepted' : status;
    const prevLabel = previousStatus === 'preparing' ? 'accepted' : previousStatus;
    const historyNote = notes || `Status changed from ${prevLabel} to ${statusLabel} by canteen staff.`;
    await connection.query(
      `INSERT INTO order_status_history (order_id, status, notes, created_by)
       VALUES (?, ?, ?, ?)`,
      [id, status, historyNote, staffId]
    );

    await connection.commit();
    connection.release();

    // Fetch updated order with items
    const [updatedRows] = await pool.query(
      `SELECT o.*, u.name as user_name, u.phone as user_phone, u.college_id
       FROM orders o
       JOIN users u ON o.user_id = u.id
       WHERE o.id = ?`,
      [id]
    );
    const [items] = await pool.query(
      'SELECT oi.*, f.food_type FROM order_items oi LEFT JOIN food_items f ON oi.food_item_id = f.id WHERE oi.order_id = ?',
      [id]
    );
    const updatedOrder = {
      ...updatedRows[0],
      items
    };

    // Real-Time Socket Broadcast to Student & Counter
    notifyOrderStatus(id, order.user_id, status, updatedOrder);

    return res.json({
      success: true,
      message: `Order #${order.order_token} successfully marked as ${status.toUpperCase()}!`,
      order: updatedOrder
    });
  } catch (err) {
    await connection.rollback();
    connection.release();
    console.error('updateOrderStatus error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update order status.'
    });
  }
}

// 3. Verify Customer Pickup Token or 4-digit Code
async function verifyPickupCode(req, res) {
  try {
    const { codeOrToken } = req.body;
    const staffId = req.user.id;

    if (!codeOrToken) {
      return res.status(400).json({
        success: false,
        message: 'Please provide either the 4-digit verification code or Order Token.'
      });
    }

    const cleanInput = codeOrToken.trim();

    const [orders] = await pool.query(
      `SELECT o.*, u.name as user_name, u.phone as user_phone
       FROM orders o
       JOIN users u ON o.user_id = u.id
       WHERE (o.verification_code = ? OR o.order_token = ?)
         AND o.order_status IN ('ready', 'preparing', 'placed')`,
      [cleanInput, cleanInput]
    );

    if (orders.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No active order found matching this verification code or token.'
      });
    }

    const order = orders[0];

    // Mark as completed
    await pool.query(
      "UPDATE orders SET order_status = 'completed', payment_status = 'paid' WHERE id = ?",
      [order.id]
    );

    await pool.query(
      `INSERT INTO order_status_history (order_id, status, notes, created_by)
       VALUES (?, 'completed', 'Order verified and delivered at counter via pickup PIN', ?)`,
      [order.id, staffId]
    );

    // Notify student & counter
    notifyOrderStatus(order.id, order.user_id, 'completed', {
      ...order,
      order_status: 'completed'
    });

    return res.json({
      success: true,
      message: `Pickup confirmed! Order #${order.order_token} for ${order.user_name} marked as COMPLETED.`,
      order: {
        id: order.id,
        order_token: order.order_token,
        customer_name: order.user_name,
        total_amount: parseFloat(order.final_amount)
      }
    });
  } catch (err) {
    console.error('verifyPickupCode error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to verify pickup code.'
    });
  }
}

// 4. Food Items Management
async function addFoodItem(req, res) {
  try {
    const {
      category_id,
      name,
      description,
      price,
      food_type,
      prep_time_minutes,
      stock_quantity,
      min_threshold
    } = req.body;

    if (!category_id || !name || !price) {
      return res.status(400).json({
        success: false,
        message: 'Category, item name, and price are required.'
      });
    }

    let image_url = req.body.image_url;
    if (req.file) {
      image_url = '/uploads/' + req.file.filename;
    }

    if (!image_url) {
      image_url = 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600&auto=format&fit=crop&q=80';
    }

    const [result] = await pool.query(
      `INSERT INTO food_items 
       (category_id, name, description, price, food_type, image_url, prep_time_minutes, is_available, stock_quantity, min_threshold)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        category_id,
        name.trim(),
        description || '',
        parseFloat(price),
        food_type || 'veg',
        image_url,
        parseInt(prep_time_minutes) || 0,
        parseInt(stock_quantity) || 50,
        parseInt(min_threshold) || 10
      ]
    );

    // Record inventory log
    await pool.query(
      `INSERT INTO inventory_logs 
       (food_item_id, action_type, quantity_changed, previous_quantity, new_quantity, notes, created_by)
       VALUES (?, 'restock', ?, 0, ?, 'Initial stock on item creation', ?)`,
      [result.insertId, parseInt(stock_quantity) || 50, parseInt(stock_quantity) || 50, req.user.id]
    );

    return res.status(201).json({
      success: true,
      message: 'Food item added successfully.',
      itemId: result.insertId
    });
  } catch (err) {
    console.error('addFoodItem error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to add food item.'
    });
  }
}

async function updateFoodItem(req, res) {
  try {
    const { id } = req.params;
    const {
      category_id,
      name,
      description,
      price,
      food_type,
      prep_time_minutes,
      is_available,
      min_threshold
    } = req.body;

    let image_url = req.body.image_url;
    if (req.file) {
      image_url = '/uploads/' + req.file.filename;
    }

    let query = `
      UPDATE food_items 
      SET 
        category_id = COALESCE(?, category_id),
        name = COALESCE(?, name),
        description = COALESCE(?, description),
        price = COALESCE(?, price),
        food_type = COALESCE(?, food_type),
        prep_time_minutes = COALESCE(?, prep_time_minutes),
        is_available = COALESCE(?, is_available),
        min_threshold = COALESCE(?, min_threshold)
    `;
    const params = [
      category_id || null,
      name || null,
      description || null,
      price ? parseFloat(price) : null,
      food_type || null,
      prep_time_minutes ? parseInt(prep_time_minutes) : null,
      is_available !== undefined ? parseInt(is_available) : null,
      min_threshold ? parseInt(min_threshold) : null
    ];

    if (image_url) {
      query += `, image_url = ?`;
      params.push(image_url);
    }

    query += ` WHERE id = ?`;
    params.push(id);

    await pool.query(query, params);

    return res.json({
      success: true,
      message: 'Food item updated successfully.'
    });
  } catch (err) {
    console.error('updateFoodItem error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update food item.'
    });
  }
}

// Quick toggle item availability (on/off)
async function toggleFoodAvailability(req, res) {
  try {
    const { id } = req.params;

    const [rows] = await pool.query('SELECT is_available, name FROM food_items WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Item not found.' });
    }

    const current = rows[0].is_available;
    const nextState = current === 1 ? 0 : 1;

    await pool.query('UPDATE food_items SET is_available = ? WHERE id = ?', [nextState, id]);

    return res.json({
      success: true,
      message: `"${rows[0].name}" is now ${nextState === 1 ? 'AVAILABLE' : 'OUT OF STOCK'}.`,
      is_available: nextState
    });
  } catch (err) {
    console.error('toggleFoodAvailability error:', err);
    return res.status(500).json({ success: false, message: 'Failed to toggle availability.' });
  }
}

// 5. Inventory Management
async function getInventoryStatus(req, res) {
  try {
    const [items] = await pool.query(
      `SELECT f.id, f.name, f.food_type, f.price, f.stock_quantity, f.min_threshold, 
              f.is_available, c.name as category_name,
              CASE 
                WHEN f.stock_quantity <= 0 THEN 'out_of_stock'
                WHEN f.stock_quantity <= f.min_threshold THEN 'low_stock'
                ELSE 'in_stock'
              END AS stock_status
       FROM food_items f
       JOIN categories c ON f.category_id = c.id
       WHERE COALESCE(f.is_deleted, 0) = 0
       ORDER BY 
         CASE 
           WHEN f.stock_quantity <= 0 THEN 1
           WHEN f.stock_quantity <= f.min_threshold THEN 2
           ELSE 3
         END,
         f.stock_quantity ASC`
    );

    return res.json({
      success: true,
      items
    });
  } catch (err) {
    console.error('getInventoryStatus error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch inventory status.'
    });
  }
}

// Restock an item (+quantity)
async function restockItem(req, res) {
  try {
    const { id } = req.params;
    const { quantity, notes } = req.body;
    const staffId = req.user.id;

    const addQty = parseInt(quantity);
    if (!addQty || addQty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid restock quantity greater than 0.'
      });
    }

    const [rows] = await pool.query(
      'SELECT id, name, stock_quantity, min_threshold FROM food_items WHERE id = ?',
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Food item not found.' });
    }

    const food = rows[0];
    const prevStock = food.stock_quantity;
    const newStock = prevStock + addQty;

    // Update stock & ensure item is marked available
    await pool.query(
      'UPDATE food_items SET stock_quantity = ?, is_available = 1 WHERE id = ?',
      [newStock, id]
    );

    // Record inventory log
    await pool.query(
      `INSERT INTO inventory_logs 
       (food_item_id, action_type, quantity_changed, previous_quantity, new_quantity, notes, created_by)
       VALUES (?, 'restock', ?, ?, ?, ?, ?)`,
      [id, addQty, prevStock, newStock, notes || 'Staff manual restock', staffId]
    );

    return res.json({
      success: true,
      message: `Restocked ${addQty} units of "${food.name}". Current stock: ${newStock}.`,
      item: {
        id: food.id,
        name: food.name,
        previous_quantity: prevStock,
        stock_quantity: newStock
      }
    });
  } catch (err) {
    console.error('restockItem error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to restock item.'
    });
  }
}

// Get recent inventory logs
async function getInventoryLogs(req, res) {
  try {
    const [logs] = await pool.query(
      `SELECT il.*, f.name as item_name, u.name as staff_name
       FROM inventory_logs il
       JOIN food_items f ON il.food_item_id = f.id
       LEFT JOIN users u ON il.created_by = u.id
       ORDER BY il.created_at DESC
       LIMIT 50`
    );

    return res.json({
      success: true,
      logs
    });
  } catch (err) {
    console.error('getInventoryLogs error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch inventory logs.'
    });
  }
}

// Delete food item (hard delete if never ordered, soft-delete otherwise to preserve order history)
async function deleteFoodItem(req, res) {
  try {
    const { id } = req.params;
    const [rows] = await pool.query('SELECT id, name FROM food_items WHERE id = ? AND COALESCE(is_deleted, 0) = 0', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Food item not found.' });
    }

    const [refs] = await pool.query('SELECT COUNT(*) as cnt FROM order_items WHERE food_item_id = ?', [id]);
    if (refs[0].cnt > 0) {
      await pool.query('UPDATE food_items SET is_deleted = 1, is_available = 0 WHERE id = ?', [id]);
    } else {
      await pool.query('DELETE FROM food_items WHERE id = ?', [id]);
    }

    return res.json({
      success: true,
      message: `"${rows[0].name}" has been deleted from the menu.`
    });
  } catch (err) {
    console.error('deleteFoodItem error:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete food item.' });
  }
}

module.exports = {
  getLiveOrdersQueue,
  updateOrderStatus,
  verifyPickupCode,
  addFoodItem,
  updateFoodItem,
  deleteFoodItem,
  toggleFoodAvailability,
  getInventoryStatus,
  restockItem,
  getInventoryLogs
};

