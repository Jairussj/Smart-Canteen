require('dotenv').config();
const mysql = require('mysql2/promise');
const { seedData } = require('./seedData');

const dbHost = process.env.DB_HOST || 'localhost';
const dbPort = parseInt(process.env.DB_PORT || '3306', 10);
const useSSL =
  process.env.DB_SSL === 'true' ||
  dbPort === 4000 ||
  dbHost.includes('tidbcloud.com');

const poolConfig = process.env.DATABASE_URL
  ? {
      uri: process.env.DATABASE_URL,
      waitForConnections: true,
      connectionLimit: process.env.VERCEL ? 5 : 15,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      dateStrings: true,
      ssl: {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false'
      }
    }
  : {
      host: dbHost,
      port: dbPort,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASS || 'root',
      database: process.env.DB_NAME || 'canteen_db',
      waitForConnections: true,
      connectionLimit: process.env.VERCEL ? 5 : 15,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      dateStrings: true,
      ...(useSSL
        ? {
            ssl: {
              minVersion: 'TLSv1.2',
              rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false'
            }
          }
        : {})
    };

const pool = mysql.createPool(poolConfig);

// Ensure every pooled connection uses IST (+05:30) consistently across TiDB (UTC default) and local MySQL
if (pool.pool && typeof pool.pool.on === 'function') {
  pool.pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+05:30'");
  });
}

async function initDB() {
  try {
    const connection = await pool.getConnection();
    console.log('✅ Connected to MySQL database:', process.env.DB_NAME || 'canteen_db');

    // 1. Users table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        email VARCHAR(150) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        role ENUM('user', 'staff', 'admin') DEFAULT 'user',
        phone VARCHAR(20),
        college_id VARCHAR(50),
        department VARCHAR(100),
        wallet_balance DECIMAL(10, 2) DEFAULT 0.00,
        is_active TINYINT(1) DEFAULT 1,
        is_deleted TINYINT(1) DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_role (role),
        INDEX idx_college_id (college_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 2. Categories table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL UNIQUE,
        icon VARCHAR(60) DEFAULT 'bi-egg-fried',
        display_order INT DEFAULT 0,
        is_active TINYINT(1) DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 3. Food items table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS food_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        category_id INT NOT NULL,
        name VARCHAR(150) NOT NULL,
        description TEXT,
        price DECIMAL(10, 2) NOT NULL,
        food_type ENUM('veg', 'non_veg', 'egg') DEFAULT 'veg',
        image_url VARCHAR(500),
        prep_time_minutes INT DEFAULT 10,
        is_available TINYINT(1) DEFAULT 1,
        stock_quantity INT DEFAULT 50,
        min_threshold INT DEFAULT 10,
        is_deleted TINYINT(1) DEFAULT 0,
        rating_avg DECIMAL(3, 2) DEFAULT 5.00,
        rating_count INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
        INDEX idx_avail_cat (is_available, category_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 4. Orders table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_token VARCHAR(30) NOT NULL UNIQUE,
        user_id INT NOT NULL,
        total_amount DECIMAL(10, 2) NOT NULL,
        tax_amount DECIMAL(10, 2) DEFAULT 0.00,
        discount_amount DECIMAL(10, 2) DEFAULT 0.00,
        final_amount DECIMAL(10, 2) NOT NULL,
        payment_method ENUM('wallet', 'upi', 'card', 'cash') NOT NULL,
        payment_status ENUM('pending', 'paid', 'failed', 'refunded') DEFAULT 'paid',
        transaction_id VARCHAR(100),
        order_status ENUM('placed', 'preparing', 'ready', 'completed', 'cancelled') DEFAULT 'placed',
        pickup_type ENUM('immediate', 'scheduled') DEFAULT 'immediate',
        scheduled_time VARCHAR(50),
        special_instructions TEXT,
        verification_code VARCHAR(10) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
        INDEX idx_order_status (order_status),
        INDEX idx_user_orders (user_id, created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 5. Order items table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS order_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        food_item_id INT NOT NULL,
        item_name VARCHAR(150) NOT NULL,
        unit_price DECIMAL(10, 2) NOT NULL,
        quantity INT NOT NULL,
        subtotal DECIMAL(10, 2) NOT NULL,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 6. Order status history table (for real-time tracking audits)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS order_status_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        status ENUM('placed', 'preparing', 'ready', 'completed', 'cancelled') NOT NULL,
        notes VARCHAR(255),
        created_by INT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 7. Inventory logs table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS inventory_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        food_item_id INT NOT NULL,
        action_type ENUM('restock', 'order_deduct', 'cancellation_restock', 'manual_adjustment') NOT NULL,
        quantity_changed INT NOT NULL,
        previous_quantity INT NOT NULL,
        new_quantity INT NOT NULL,
        notes VARCHAR(255),
        created_by INT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 8. Reviews & Ratings table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS reviews (
        id INT AUTO_INCREMENT PRIMARY KEY,
        order_id INT NOT NULL,
        user_id INT NOT NULL,
        food_item_id INT NOT NULL,
        rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 9. System settings table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS system_settings (
        setting_key VARCHAR(100) PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    connection.release();

    // Safe column migration for existing databases (MySQL / TiDB)
    try {
      const [foodCols] = await pool.query("SHOW COLUMNS FROM food_items LIKE 'is_deleted'");
      if (foodCols.length === 0) {
        await pool.query('ALTER TABLE food_items ADD COLUMN is_deleted TINYINT(1) DEFAULT 0');
      }
      const [userCols] = await pool.query("SHOW COLUMNS FROM users LIKE 'is_deleted'");
      if (userCols.length === 0) {
        await pool.query('ALTER TABLE users ADD COLUMN is_deleted TINYINT(1) DEFAULT 0');
      }
    } catch (migErr) {
      console.warn('Column migration notice:', migErr.message);
    }

    // Seed initial data
    await seedData(pool);
  } catch (err) {
    console.error('❌ Error initializing database tables:', err.message);
    throw err;
  }
}

module.exports = {
  pool,
  initDB
};

