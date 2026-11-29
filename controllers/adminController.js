const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { notifyCanteenSettings } = require('../sockets/socketManager');

// 1. Dashboard Analytics & KPIs
async function getDashboardAnalytics(req, res) {
  try {
    // Today's summary
    const [todaySummary] = await pool.query(`
      SELECT 
        COUNT(id) AS today_orders_count,
        COALESCE(SUM(CASE WHEN order_status != 'cancelled' THEN final_amount ELSE 0 END), 0) AS today_revenue,
        COUNT(CASE WHEN order_status = 'completed' THEN 1 END) AS today_completed_orders,
        COUNT(CASE WHEN order_status = 'cancelled' THEN 1 END) AS today_cancelled_orders,
        COUNT(CASE WHEN order_status IN ('placed', 'preparing', 'ready') THEN 1 END) AS active_orders_count
      FROM orders
      WHERE DATE(created_at) = CURDATE()
    `);

    // All time totals
    const [totalSummary] = await pool.query(`
      SELECT 
        COUNT(id) AS total_orders,
        COALESCE(SUM(CASE WHEN order_status != 'cancelled' THEN final_amount ELSE 0 END), 0) AS total_revenue
      FROM orders
    `);

    // Total Users
    const [userCounts] = await pool.query(`
      SELECT 
        COUNT(CASE WHEN role = 'user' THEN 1 END) AS student_count,
        COUNT(CASE WHEN role = 'staff' THEN 1 END) AS staff_count,
        COUNT(CASE WHEN role = 'admin' THEN 1 END) AS admin_count,
        COUNT(id) AS total_users
      FROM users
      WHERE is_active = 1 AND COALESCE(is_deleted, 0) = 0
    `);

    // Top 5 Selling Food Items
    const [topItems] = await pool.query(`
      SELECT 
        oi.food_item_id,
        oi.item_name,
        SUM(oi.quantity) AS total_quantity_sold,
        SUM(oi.subtotal) AS total_revenue_generated,
        f.food_type,
        f.image_url
      FROM order_items oi
      JOIN orders o ON oi.order_id = o.id
      LEFT JOIN food_items f ON oi.food_item_id = f.id
      WHERE o.order_status != 'cancelled'
      GROUP BY oi.food_item_id, oi.item_name, f.food_type, f.image_url
      ORDER BY total_quantity_sold DESC
      LIMIT 5
    `);

    // 7-day revenue trend (TiDB & MySQL compatible)
    const [rawDailySales] = await pool.query(`
      SELECT 
        DATE(created_at) AS order_date,
        DATE_FORMAT(created_at, '%d %b') AS day_label,
        COALESCE(SUM(final_amount), 0) AS daily_revenue,
        COUNT(id) AS daily_orders
      FROM orders
      WHERE order_status != 'cancelled'
        AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
      GROUP BY DATE(created_at), DATE_FORMAT(created_at, '%d %b')
      ORDER BY order_date ASC
    `);
    const dailyMap = {};
    rawDailySales.forEach(r => {
      dailyMap[String(r.order_date).slice(0, 10)] = r;
    });
    const dailySales = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 86400000);
      const iso = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      const row = dailyMap[iso];
      dailySales.push({
        day_label: row ? row.day_label : label,
        order_date: iso,
        daily_revenue: row ? parseFloat(row.daily_revenue) : 0,
        daily_orders: row ? Number(row.daily_orders) : 0
      });
    }

    // Category Sales Breakdown
    const [categorySales] = await pool.query(`
      SELECT 
        c.name AS category_name,
        COALESCE(SUM(oi.quantity), 0) AS total_items_sold,
        COALESCE(SUM(oi.subtotal), 0) AS total_sales
      FROM categories c
      JOIN food_items f ON c.id = f.category_id
      JOIN order_items oi ON f.id = oi.food_item_id
      JOIN orders o ON oi.order_id = o.id
      WHERE o.order_status != 'cancelled'
      GROUP BY c.id, c.name
      ORDER BY total_sales DESC
    `);

    // Peak Ordering Hours (8 AM to 7 PM)
    const [peakHours] = await pool.query(`
      SELECT 
        HOUR(created_at) AS order_hour,
        COUNT(id) AS order_count
      FROM orders
      WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
      GROUP BY HOUR(created_at)
      ORDER BY order_hour ASC
    `);

    // Recent Customer Reviews & Ratings
    const [recentReviews] = await pool.query(`
      SELECT 
        r.id,
        r.rating,
        r.comment,
        r.created_at,
        u.name AS customer_name,
        f.name AS item_name,
        o.order_token
      FROM reviews r
      JOIN users u ON r.user_id = u.id
      JOIN food_items f ON r.food_item_id = f.id
      JOIN orders o ON r.order_id = o.id
      ORDER BY r.created_at DESC
      LIMIT 20
    `);

    return res.json({
      success: true,
      analytics: {
        today: {
          revenue: parseFloat(todaySummary[0].today_revenue),
          ordersCount: todaySummary[0].today_orders_count,
          completedCount: todaySummary[0].today_completed_orders,
          cancelledCount: todaySummary[0].today_cancelled_orders,
          activeCount: todaySummary[0].active_orders_count
        },
        allTime: {
          revenue: parseFloat(totalSummary[0].total_revenue),
          totalOrders: totalSummary[0].total_orders
        },
        users: userCounts[0],
        topItems,
        dailySales,
        categorySales,
        peakHours,
        recentReviews
      }
    });
  } catch (err) {
    console.error('getDashboardAnalytics error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve dashboard analytics.'
    });
  }
}

// 2. User & Staff Management
async function getUsersList(req, res) {
  try {
    const { role, search } = req.query;

    let query = `
      SELECT id, name, email, role, phone, college_id, department, 
             wallet_balance, is_active, created_at
      FROM users
      WHERE COALESCE(is_deleted, 0) = 0
    `;
    const params = [];

    if (role && role !== 'all') {
      query += ` AND role = ?`;
      params.push(role);
    }

    if (search && search.trim() !== '') {
      query += ` AND (name LIKE ? OR email LIKE ? OR college_id LIKE ?)`;
      const searchParam = `%${search.trim()}%`;
      params.push(searchParam, searchParam, searchParam);
    }

    query += ` ORDER BY role ASC, created_at DESC`;

    const [users] = await pool.query(query, params);

    return res.json({
      success: true,
      users: users.map(u => ({
        ...u,
        wallet_balance: parseFloat(u.wallet_balance)
      }))
    });
  } catch (err) {
    console.error('getUsersList error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch users list.'
    });
  }
}

// Create new Staff / Admin account
async function createUserAccount(req, res) {
  try {
    const { name, email, password, role, phone, college_id, department } = req.body;

    if (!name || !email || !password || !role) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, password, and role are required.'
      });
    }

    if (!['user', 'staff', 'admin'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role specified.'
      });
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'A user with this email address already exists.'
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const [result] = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, phone, college_id, department, wallet_balance, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0.00, 1)`,
      [
        name.trim(),
        email.trim().toLowerCase(),
        passwordHash,
        role,
        phone || null,
        college_id || null,
        department || null
      ]
    );

    return res.status(201).json({
      success: true,
      message: `Account for ${name} (${role}) created successfully!`,
      userId: result.insertId
    });
  } catch (err) {
    console.error('createUserAccount error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to create user account.'
    });
  }
}

// Toggle user active status
async function toggleUserStatus(req, res) {
  try {
    const { id } = req.params;

    if (parseInt(id) === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'You cannot deactivate your own admin account.'
      });
    }

    const [rows] = await pool.query('SELECT is_active, name FROM users WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const newStatus = rows[0].is_active === 1 ? 0 : 1;
    await pool.query('UPDATE users SET is_active = ? WHERE id = ?', [newStatus, id]);

    return res.json({
      success: true,
      message: `User ${rows[0].name} has been ${newStatus === 1 ? 'ACTIVATED' : 'DEACTIVATED'}.`,
      is_active: newStatus
    });
  } catch (err) {
    console.error('toggleUserStatus error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update user status.'
    });
  }
}

// Delete User (hard delete if no orders, soft-delete if order history exists)
async function deleteUser(req, res) {
  try {
    const { id } = req.params;

    if (parseInt(id, 10) === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'You cannot delete your own admin account.'
      });
    }

    const [rows] = await pool.query(
      'SELECT id, name, email FROM users WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const [orders] = await pool.query('SELECT COUNT(*) AS cnt FROM orders WHERE user_id = ?', [id]);
    if (orders[0].cnt > 0) {
      await pool.query(
        "UPDATE users SET is_deleted = 1, is_active = 0, email = CONCAT('deleted_', id, '_', email) WHERE id = ?",
        [id]
      );
    } else {
      await pool.query('DELETE FROM users WHERE id = ?', [id]);
    }

    return res.json({
      success: true,
      message: `User "${rows[0].name}" has been deleted.`
    });
  } catch (err) {
    console.error('deleteUser error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete user.'
    });
  }
}

// Update User Role
async function updateUserRole(req, res) {
  try {
    const { id } = req.params;
    const { role } = req.body;

    if (!['user', 'staff', 'admin'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid role.' });
    }

    if (parseInt(id) === req.user.id && role !== 'admin') {
      return res.status(400).json({
        success: false,
        message: 'You cannot change your own admin role.'
      });
    }

    await pool.query('UPDATE users SET role = ? WHERE id = ?', [role, id]);

    return res.json({
      success: true,
      message: `User role updated to ${role.toUpperCase()}.`
    });
  } catch (err) {
    console.error('updateUserRole error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update role.'
    });
  }
}

// 3. Category Management
async function addCategory(req, res) {
  try {
    const { name, icon, display_order } = req.body;
    if (!name) {
      return res.status(400).json({ success: false, message: 'Category name is required.' });
    }

    const [result] = await pool.query(
      'INSERT INTO categories (name, icon, display_order, is_active) VALUES (?, ?, ?, 1)',
      [name.trim(), icon || 'bi-egg-fried', parseInt(display_order) || 0]
    );

    return res.status(201).json({
      success: true,
      message: 'Category created successfully.',
      categoryId: result.insertId
    });
  } catch (err) {
    console.error('addCategory error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to add category.'
    });
  }
}

async function updateCategory(req, res) {
  try {
    const { id } = req.params;
    const { name, icon, display_order, is_active } = req.body;

    await pool.query(
      `UPDATE categories 
       SET name = COALESCE(?, name),
           icon = COALESCE(?, icon),
           display_order = COALESCE(?, display_order),
           is_active = COALESCE(?, is_active)
       WHERE id = ?`,
      [name, icon, display_order, is_active, id]
    );

    return res.json({
      success: true,
      message: 'Category updated successfully.'
    });
  } catch (err) {
    console.error('updateCategory error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update category.'
    });
  }
}

async function deleteCategory(req, res) {
  try {
    const { id } = req.params;
    // Check if food items exist
    const [foods] = await pool.query('SELECT COUNT(*) as count FROM food_items WHERE category_id = ?', [id]);
    if (foods[0].count > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete this category because ${foods[0].count} food items belong to it. Please reassign them first.`
      });
    }

    await pool.query('DELETE FROM categories WHERE id = ?', [id]);
    return res.json({ success: true, message: 'Category deleted successfully.' });
  } catch (err) {
    console.error('deleteCategory error:', err);
    return res.status(500).json({ success: false, message: 'Failed to delete category.' });
  }
}

// 4. System Settings
async function getSettings(req, res) {
  try {
    const [rows] = await pool.query('SELECT setting_key, setting_value FROM system_settings');
    const settings = {};
    rows.forEach(r => { settings[r.setting_key] = r.setting_value; });
    return res.json({ success: true, settings });
  } catch (err) {
    console.error('getSettings error:', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch settings.' });
  }
}

async function updateSettings(req, res) {
  try {
    const updates = req.body;
    for (const [key, val] of Object.entries(updates)) {
      await pool.query(
        `INSERT INTO system_settings (setting_key, setting_value) 
         VALUES (?, ?) 
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
        [key, String(val)]
      );
    }

    notifyCanteenSettings(updates);

    return res.json({
      success: true,
      message: 'System settings updated successfully.'
    });
  } catch (err) {
    console.error('updateSettings error:', err);
    return res.status(500).json({ success: false, message: 'Failed to save settings.' });
  }
}

// 5. Sales Reports & Export
async function getSalesReport(req, res) {
  try {
    const { startDate, endDate, format } = req.query;

    let query = `
      SELECT o.id, o.order_token, o.created_at, u.name as customer_name, u.college_id,
             o.payment_method, o.payment_status, o.order_status, 
             o.total_amount, o.tax_amount, o.discount_amount, o.final_amount
      FROM orders o
      JOIN users u ON o.user_id = u.id
      WHERE 1=1
    `;
    const params = [];

    if (startDate) {
      query += ` AND DATE(o.created_at) >= ?`;
      params.push(startDate);
    }
    if (endDate) {
      query += ` AND DATE(o.created_at) <= ?`;
      params.push(endDate);
    }

    query += ` ORDER BY o.created_at DESC`;

    const [orders] = await pool.query(query, params);

    if (format === 'csv') {
      let csv = 'Order ID,Token,Date,Customer,College ID,Payment Mode,Payment Status,Order Status,Subtotal,Tax,Discount,Final Amount\n';
      orders.forEach(o => {
        csv += `"${o.id}","${o.order_token}","${o.created_at}","${o.customer_name}","${o.college_id || ''}","${o.payment_method}","${o.payment_status}","${o.order_status}",${o.total_amount},${o.tax_amount},${o.discount_amount},${o.final_amount}\n`;
      });
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=canteen_sales_report.csv');
      return res.send(csv);
    }

    return res.json({
      success: true,
      count: orders.length,
      orders
    });
  } catch (err) {
    console.error('getSalesReport error:', err);
    return res.status(500).json({ success: false, message: 'Failed to generate report.' });
  }
}

module.exports = {
  getDashboardAnalytics,
  getUsersList,
  createUserAccount,
  toggleUserStatus,
  deleteUser,
  updateUserRole,
  addCategory,
  updateCategory,
  deleteCategory,
  getSettings,
  updateSettings,
  getSalesReport
};

