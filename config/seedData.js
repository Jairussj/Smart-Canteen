const bcrypt = require('bcryptjs');

const defaultCategories = [
  { name: 'Breakfast', icon: 'bi-sunrise', display_order: 1 },
  { name: 'Lunch', icon: 'bi-box2-heart', display_order: 2 },
  { name: 'Beverages & Shakes', icon: 'bi-cup-straw', display_order: 3 },
  { name: 'Fresh Juices', icon: 'bi-droplet-half', display_order: 4 },
  { name: 'Desserts and sweets', icon: 'bi-cake2', display_order: 5 },
  { name: 'Snacks', icon: 'bi-lightning-charge', display_order: 6 }
];

const defaultFoodItems = [
  // Breakfast
  {
    category_name: 'Breakfast',
    name: 'Idly(3pc)',
    description: 'Three soft fluffy steamed rice cakes served hot with sambar and fresh coconut chutney.',
    price: 30.00,
    food_type: 'veg',
    image_url: '/images/food/idly.jpg',
    stock_quantity: 80,
    min_threshold: 15
  },
  {
    category_name: 'Breakfast',
    name: 'Plain Dosa',
    description: 'Crispy golden South Indian rice-lentil crepe served with sambar and two chutneys.',
    price: 40.00,
    food_type: 'veg',
    image_url: '/images/food/plain-dosa.jpg',
    prep_time_minutes: 8,
    stock_quantity: 60,
    min_threshold: 12
  },
  {
    category_name: 'Breakfast',
    name: 'Masala Dosa',
    description: 'Crispy dosa stuffed with spiced potato masala, served with sambar and coconut chutney.',
    price: 55.00,
    food_type: 'veg',
    image_url: '/images/food/masala-dosa.jpg',
    prep_time_minutes: 10,
    stock_quantity: 50,
    min_threshold: 10
  },
  {
    category_name: 'Breakfast',
    name: 'Pongal',
    description: 'Traditional ghee-tempered Ven Pongal with black pepper, cumin, cashews, and sambar.',
    price: 45.00,
    food_type: 'veg',
    image_url: '/images/food/pongal.jpg',
    prep_time_minutes: 6,
    stock_quantity: 45,
    min_threshold: 10
  },
  {
    category_name: 'Breakfast',
    name: 'Wheat Upma',
    description: 'Wholesome broken wheat upma tempered with mustard seeds, curry leaves, and vegetables.',
    price: 35.00,
    food_type: 'veg',
    image_url: '/images/food/wheat-upma.jpg',
    prep_time_minutes: 6,
    stock_quantity: 40,
    min_threshold: 8
  },

  // Lunch
  {
    category_name: 'Lunch',
    name: 'Veg Meals',
    description: 'Complete South Indian lunch meal with steamed rice, sambar, rasam, kootu, poriyal, curd, appalam, and pickle.',
    price: 80.00,
    food_type: 'veg',
    image_url: '/images/food/veg-meals.jpg',
    prep_time_minutes: 10,
    stock_quantity: 70,
    min_threshold: 15
  },
  {
    category_name: 'Lunch',
    name: 'Tomato Rice',
    description: 'Flavorful South Indian spiced tomato rice cooked with aromatic herbs and served with raita.',
    price: 50.00,
    food_type: 'veg',
    image_url: '/images/food/tomato-rice.jpg',
    prep_time_minutes: 8,
    stock_quantity: 50,
    min_threshold: 10
  },
  {
    category_name: 'Lunch',
    name: 'Curd Rice',
    description: 'Cool, creamy seasoned curd rice tempered with mustard seeds, curry leaves, and pomegranate.',
    price: 45.00,
    food_type: 'veg',
    image_url: '/images/food/curd-rice.jpg',
    prep_time_minutes: 5,
    stock_quantity: 50,
    min_threshold: 10
  },
  {
    category_name: 'Lunch',
    name: 'Chilli parotta',
    description: 'Shredded flaky parotta stir-fried with onions, bell peppers, and spicy Indo-Chinese sauces.',
    price: 65.00,
    food_type: 'veg',
    image_url: '/images/food/chilli-parotta.jpg',
    prep_time_minutes: 12,
    stock_quantity: 40,
    min_threshold: 8
  },
  {
    category_name: 'Lunch',
    name: 'Chappatti(2pc)',
    description: 'Two soft whole-wheat chapattis served with homestyle vegetable kurma.',
    price: 40.00,
    food_type: 'veg',
    image_url: '/images/food/chappatti.jpg',
    prep_time_minutes: 8,
    stock_quantity: 60,
    min_threshold: 12
  },
  {
    category_name: 'Lunch',
    name: 'Parotta(2pc)',
    description: 'Two flaky layered Madurai-style parottas served with rich veg salna.',
    price: 45.00,
    food_type: 'veg',
    image_url: '/images/food/parotta.jpg',
    prep_time_minutes: 10,
    stock_quantity: 60,
    min_threshold: 12
  },
  {
    category_name: 'Lunch',
    name: 'Mushroom Briyani',
    description: 'Aromatic seeraga samba / basmati briyani cooked with fresh mushrooms, spices, and mint, served with onion raita.',
    price: 90.00,
    food_type: 'veg',
    image_url: '/images/food/mushroom-briyani.jpg',
    prep_time_minutes: 12,
    stock_quantity: 45,
    min_threshold: 10
  },
  {
    category_name: 'Lunch',
    name: 'Veg Briyani',
    description: 'Fragrant vegetable briyani loaded with garden veggies and whole spices, served with raita and brinjal curry.',
    price: 80.00,
    food_type: 'veg',
    image_url: '/images/food/veg-briyani.jpg',
    prep_time_minutes: 10,
    stock_quantity: 50,
    min_threshold: 10
  },

  // Beverages & Shakes
  {
    category_name: 'Beverages & Shakes',
    name: 'Tea',
    description: 'Hot, freshly brewed Indian milk tea with a refreshing aroma.',
    price: 15.00,
    food_type: 'veg',
    image_url: '/images/food/tea.jpg',
    prep_time_minutes: 3,
    stock_quantity: 120,
    min_threshold: 25
  },
  {
    category_name: 'Beverages & Shakes',
    name: 'Coffee',
    description: 'Classic South Indian filter coffee brewed rich and frothy.',
    price: 20.00,
    food_type: 'veg',
    image_url: '/images/food/coffee.jpg',
    prep_time_minutes: 3,
    stock_quantity: 100,
    min_threshold: 20
  },
  {
    category_name: 'Beverages & Shakes',
    name: 'Rosemilk',
    description: 'Chilled, creamy milk blended with fragrant rose syrup.',
    price: 30.00,
    food_type: 'veg',
    image_url: '/images/food/rosemilk.jpg',
    prep_time_minutes: 3,
    stock_quantity: 60,
    min_threshold: 12
  },
  {
    category_name: 'Beverages & Shakes',
    name: 'Badam Milk',
    description: 'Rich almond-infused chilled milk garnished with crushed pistachios and saffron.',
    price: 35.00,
    food_type: 'veg',
    image_url: '/images/food/badam-milk.jpg',
    prep_time_minutes: 4,
    stock_quantity: 50,
    min_threshold: 10
  },
  {
    category_name: 'Beverages & Shakes',
    name: 'Sprite',
    description: 'Chilled lemon-lime carbonated soft drink.',
    price: 25.00,
    food_type: 'veg',
    image_url: '/images/food/sprite.jpg',
    prep_time_minutes: 1,
    stock_quantity: 80,
    min_threshold: 15
  },

  // Fresh Juices
  {
    category_name: 'Fresh Juices',
    name: 'Pomegrante',
    description: 'Freshly pressed pure pomegranate juice packed with antioxidants.',
    price: 50.00,
    food_type: 'veg',
    image_url: '/images/food/pomegrante.jpg',
    prep_time_minutes: 5,
    stock_quantity: 40,
    min_threshold: 8
  },
  {
    category_name: 'Fresh Juices',
    name: 'Grape Juice',
    description: 'Chilled, freshly blended sweet black grape juice.',
    price: 40.00,
    food_type: 'veg',
    image_url: '/images/food/grape.jpg',
    stock_quantity: 45,
    min_threshold: 10
  },
  {
    category_name: 'Fresh Juices',
    name: 'Orange',
    description: 'Freshly squeezed sweet orange juice served chilled.',
    price: 45.00,
    food_type: 'veg',
    image_url: '/images/food/orange.jpg',
    stock_quantity: 50,
    min_threshold: 10
  },
  {
    category_name: 'Fresh Juices',
    name: 'Muskmelon Juice',
    description: 'Smooth and naturally sweet muskmelon juice blended fresh.',
    price: 40.00,
    food_type: 'veg',
    image_url: '/images/food/muskmelon.jpg',
    stock_quantity: 40,
    min_threshold: 8
  },
  {
    category_name: 'Fresh Juices',
    name: 'Mosambi Juice',
    description: 'Refreshing sweet lime (mosambi) juice squeezed fresh to order.',
    price: 40.00,
    food_type: 'veg',
    image_url: '/images/food/mosambi.jpg',
    stock_quantity: 45,
    min_threshold: 10
  },
  {
    category_name: 'Fresh Juices',
    name: 'Watermelon',
    description: 'Cool, hydrating fresh watermelon juice served chilled.',
    price: 35.00,
    food_type: 'veg',
    image_url: '/images/food/watermelon.jpg',
    prep_time_minutes: 3,
    stock_quantity: 60,
    min_threshold: 12
  },

  // Desserts and sweets
  {
    category_name: 'Desserts and sweets',
    name: 'Pudding cake',
    description: 'Soft, moist bakery-style pudding cake slice.',
    price: 30.00,
    food_type: 'veg',
    image_url: '/images/food/pudding-cake.jpg',
    prep_time_minutes: 2,
    stock_quantity: 40,
    min_threshold: 8
  },
  {
    category_name: 'Desserts and sweets',
    name: 'Brownie',
    description: 'Rich, fudgy chocolate brownie.',
    price: 45.00,
    food_type: 'veg',
    image_url: '/images/food/brownie.jpg',
    prep_time_minutes: 2,
    stock_quantity: 35,
    min_threshold: 8
  },
  {
    category_name: 'Desserts and sweets',
    name: 'Snickers',
    description: 'Classic chocolate bar packed with nougat, caramel, and roasted peanuts.',
    price: 40.00,
    food_type: 'veg',
    image_url: '/images/food/snickers.jpg',
    prep_time_minutes: 1,
    stock_quantity: 60,
    min_threshold: 15
  },

  // Snacks
  {
    category_name: 'Snacks',
    name: 'Cookies',
    description: 'Crunchy baked tea-time cookies.',
    price: 5.00,
    food_type: 'veg',
    image_url: '/images/food/cookies.jpg',
    prep_time_minutes: 1,
    stock_quantity: 100,
    min_threshold: 20
  },
  {
    category_name: 'Snacks',
    name: 'Icecream',
    description: 'Refreshing chilled cup ice cream.',
    price: 10.00,
    food_type: 'veg',
    image_url: '/images/food/icecream.jpg',
    prep_time_minutes: 1,
    stock_quantity: 60,
    min_threshold: 15
  },
  {
    category_name: 'Snacks',
    name: 'Cone icecream',
    description: 'Crunchy waffle cone filled with creamy vanilla/chocolate ice cream.',
    price: 30.00,
    food_type: 'veg',
    image_url: '/images/food/cone-icecream.jpg',
    prep_time_minutes: 1,
    stock_quantity: 50,
    min_threshold: 10
  },
  {
    category_name: 'Snacks',
    name: 'Roasted Peanuts',
    description: 'Crispy salted roasted peanuts packet.',
    price: 15.00,
    food_type: 'veg',
    image_url: '/images/food/roasted-peanuts.jpg',
    prep_time_minutes: 1,
    stock_quantity: 80,
    min_threshold: 15
  },
  {
    category_name: 'Snacks',
    name: 'Peanut chikki',
    description: 'Traditional crunchy peanut and jaggery brittle bar.',
    price: 10.00,
    food_type: 'veg',
    image_url: '/images/food/peanut-chikki.jpg',
    prep_time_minutes: 1,
    stock_quantity: 80,
    min_threshold: 15
  }
];

const defaultSettings = [
  { setting_key: 'canteen_status', setting_value: 'OPEN' },
  { setting_key: 'canteen_opening_time', setting_value: '08:00 AM' },
  { setting_key: 'canteen_closing_time', setting_value: '07:30 PM' },
  { setting_key: 'announcement_banner', setting_value: 'Welcome to Campus Smart Canteen! Order online to avoid long queues during recess and lunch breaks.' },
  { setting_key: 'announcement_active', setting_value: '1' },
  { setting_key: 'tax_rate_percent', setting_value: '5' },
  { setting_key: 'cash_payment_enabled', setting_value: '1' },
  { setting_key: 'wallet_payment_enabled', setting_value: '1' },
  { setting_key: 'online_payment_enabled', setting_value: '1' }
];

async function seedData(pool) {
  try {
    // 1. Seed System Settings
    for (const s of defaultSettings) {
      await pool.query(
        `INSERT INTO system_settings (setting_key, setting_value) 
         VALUES (?, ?) 
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
        [s.setting_key, s.setting_value]
      );
    }

    // 2. Seed Default Users if none exist
    const [existingUsers] = await pool.query('SELECT COUNT(*) as count FROM users');
    if (existingUsers[0].count === 0) {
      const adminPass = await bcrypt.hash('Admin@123', 10);
      const staffPass = await bcrypt.hash('Staff@123', 10);
      const studentPass = await bcrypt.hash('Student@123', 10);
      const facultyPass = await bcrypt.hash('Faculty@123', 10);

      await pool.query(
        `INSERT INTO users (name, email, password_hash, role, phone, college_id, department, wallet_balance, is_active)
         VALUES 
         ('System Administrator', 'admin@canteen.edu', ?, 'admin', '9876543210', 'ADM-001', 'Administration', 0.00, 1),
         ('Head Chef Rajesh', 'staff@canteen.edu', ?, 'staff', '9876543211', 'STF-101', 'Canteen Operations', 0.00, 1),
         ('Aarav Sharma (Student)', 'student@canteen.edu', ?, 'user', '9876543212', '26CS042', 'Computer Science & Engg', 500.00, 1),
         ('Prof. Ananya Rao (Faculty)', 'faculty@canteen.edu', ?, 'user', '9876543213', 'FAC-205', 'Information Technology', 750.00, 1)`,
        [adminPass, staffPass, studentPass, facultyPass]
      );
      console.log('✅ Default users seeded (Admin, Staff, Student, Faculty)');
    }

    // 3. Seed Categories if empty
    const [existingCategories] = await pool.query('SELECT COUNT(*) as count FROM categories');
    if (existingCategories[0].count === 0) {
      for (const cat of defaultCategories) {
        await pool.query(
          'INSERT INTO categories (name, icon, display_order, is_active) VALUES (?, ?, ?, 1)',
          [cat.name, cat.icon, cat.display_order]
        );
      }
      console.log('✅ Food categories seeded');
    }

    // 4. Seed Food Items if empty
    const [existingFoods] = await pool.query('SELECT COUNT(*) as count FROM food_items');
    if (existingFoods[0].count === 0) {
      // Get category id map
      const [cats] = await pool.query('SELECT id, name FROM categories');
      const catMap = {};
      cats.forEach(c => { catMap[c.name] = c.id; });

      for (const item of defaultFoodItems) {
        const catId = catMap[item.category_name] || cats[0]?.id;
        await pool.query(
          `INSERT INTO food_items 
           (category_id, name, description, price, food_type, image_url, prep_time_minutes, is_available, stock_quantity, min_threshold, rating_avg, rating_count)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 4.8, 12)`,
          [
            catId,
            item.name,
            item.description,
            item.price,
            item.food_type,
            item.image_url,
            item.prep_time_minutes || 0,
            item.stock_quantity,
            item.min_threshold
          ]
        );
      }
      console.log('✅ Default food items seeded with initial inventory');
    }
  } catch (err) {
    console.error('Error seeding data:', err);
  }
}

module.exports = { seedData };

