const { pool } = require('../config/db');
const { evaluateCanteenOpen } = require('../utils/canteenStatus');

// List food items
async function getFoodItems(req, res) {
  try {
    const { category_id, search, food_type, available_only, sort } = req.query;

    let query = `
      SELECT 
        f.id,
        f.category_id,
        c.name AS category_name,
        f.name,
        f.description,
        f.price,
        f.food_type,
        f.image_url,
        f.prep_time_minutes,
        f.is_available,
        f.stock_quantity,
        f.min_threshold,
        f.rating_avg,
        f.rating_count,
        f.created_at
      FROM food_items f
      JOIN categories c ON f.category_id = c.id
      WHERE COALESCE(f.is_deleted, 0) = 0
    `;
    const params = [];

    if (category_id) {
      query += ` AND f.category_id = ?`;
      params.push(category_id);
    }

    if (food_type) {
      query += ` AND f.food_type = ?`;
      params.push(food_type);
    }

    if (available_only === 'true' || available_only === '1') {
      query += ` AND f.is_available = 1 AND f.stock_quantity > 0`;
    }

    if (search && search.trim() !== '') {
      query += ` AND (f.name LIKE ? OR f.description LIKE ? OR c.name LIKE ?)`;
      const searchParam = `%${search.trim()}%`;
      params.push(searchParam, searchParam, searchParam);
    }

    // Sorting
    if (sort === 'price_asc') {
      query += ` ORDER BY f.price ASC`;
    } else if (sort === 'price_desc') {
      query += ` ORDER BY f.price DESC`;
    } else if (sort === 'rating') {
      query += ` ORDER BY f.rating_avg DESC, f.rating_count DESC`;
    } else {
      query += ` ORDER BY c.display_order ASC, f.is_available DESC, f.name ASC`;
    }

    const [items] = await pool.query(query, params);

    return res.json({
      success: true,
      count: items.length,
      items: items.map(item => ({
        ...item,
        price: parseFloat(item.price),
        rating_avg: parseFloat(item.rating_avg)
      }))
    });
  } catch (err) {
    console.error('getFoodItems error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve food items.'
    });
  }
}

// Get single food item
async function getFoodItemById(req, res) {
  try {
    const { id } = req.params;

    const [items] = await pool.query(
      `SELECT 
        f.id,
        f.category_id,
        c.name AS category_name,
        f.name,
        f.description,
        f.price,
        f.food_type,
        f.image_url,
        f.prep_time_minutes,
        f.is_available,
        f.stock_quantity,
        f.min_threshold,
        f.rating_avg,
        f.rating_count,
        f.created_at
       FROM food_items f
       JOIN categories c ON f.category_id = c.id
       WHERE f.id = ? AND COALESCE(f.is_deleted, 0) = 0`,
      [id]
    );

    if (items.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Food item not found.'
      });
    }

    // Get item reviews
    const [reviews] = await pool.query(
      `SELECT r.id, r.rating, r.comment, r.created_at, u.name as user_name
       FROM reviews r
       JOIN users u ON r.user_id = u.id
       WHERE r.food_item_id = ?
       ORDER BY r.created_at DESC
       LIMIT 10`,
      [id]
    );

    return res.json({
      success: true,
      item: {
        ...items[0],
        price: parseFloat(items[0].price),
        rating_avg: parseFloat(items[0].rating_avg),
        reviews
      }
    });
  } catch (err) {
    console.error('getFoodItemById error:', err);
    return res.status(500).json({
      success: false,
      message: 'Error fetching food item details.'
    });
  }
}

// Get categories
async function getCategories(req, res) {
  try {
    const [categories] = await pool.query(
      `SELECT c.id, c.name, c.icon, c.display_order, c.is_active,
              COUNT(f.id) AS item_count
       FROM categories c
       LEFT JOIN food_items f ON c.id = f.category_id AND f.is_available = 1 AND COALESCE(f.is_deleted, 0) = 0
       WHERE c.is_active = 1
       GROUP BY c.id, c.name, c.icon, c.display_order, c.is_active
       ORDER BY c.display_order ASC`
    );

    return res.json({
      success: true,
      categories
    });
  } catch (err) {
    console.error('getCategories error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve categories.'
    });
  }
}

// Get canteen info & settings (open status, announcement)
async function getCanteenStatus(req, res) {
  try {
    const [settingsRows] = await pool.query('SELECT setting_key, setting_value FROM system_settings');
    const settings = {};
    settingsRows.forEach(row => {
      settings[row.setting_key] = row.setting_value;
    });

    const evalStatus = evaluateCanteenOpen(settings);

    return res.json({
      success: true,
      settings: {
        status: evalStatus.effectiveStatus,
        manualStatus: evalStatus.manualStatus,
        isOpen: evalStatus.isOpen,
        closedReason: evalStatus.closedReason,
        openingTime: evalStatus.openingTime,
        closingTime: evalStatus.closingTime,
        announcement: settings.announcement_banner || '',
        announcementActive: settings.announcement_active === '1',
        taxRate: parseFloat(settings.tax_rate_percent || '5')
      }
    });
  } catch (err) {
    console.error('getCanteenStatus error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch canteen status.'
    });
  }
}

module.exports = {
  getFoodItems,
  getFoodItemById,
  getCategories,
  getCanteenStatus
};

