const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { JWT_SECRET } = require('../middleware/authMiddleware');

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

// Register User
async function register(req, res) {
  try {
    const { name, email, password, phone, college_id, department, user_type } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, and password are required fields.'
      });
    }

    // Only @psgtech.ac.in emails allowed
    if (!email.trim().toLowerCase().endsWith('@psgtech.ac.in')) {
      return res.status(400).json({
        success: false,
        message: 'Only @psgtech.ac.in email addresses are allowed for registration.'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.'
      });
    }

    // Map user_type from frontend to DB role
    const allowedTypes = ['student', 'faculty', 'staff', 'admin'];
    const selectedType = allowedTypes.includes(user_type) ? user_type : 'student';

    // student & faculty get role='user'; staff gets 'staff'; admin gets 'admin'
    let dbRole = 'user';
    if (selectedType === 'staff') dbRole = 'staff';
    else if (selectedType === 'admin') dbRole = 'admin';

    // No wallet bonus for any role
    const initialWallet = 0.00;

    // Check if email already exists
    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists. Please log in instead.'
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [result] = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, phone, college_id, department, wallet_balance, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        name.trim(),
        email.trim().toLowerCase(),
        hashedPassword,
        dbRole,
        phone ? phone.trim() : null,
        college_id ? college_id.trim() : null,
        department ? department.trim() : null,
        initialWallet
      ]
    );

    const userId = result.insertId;

    let welcomeMsg = 'Registration successful! Please sign in to continue.';
    if (dbRole === 'staff') {
      welcomeMsg = 'Canteen staff account created! Please sign in to manage kitchen orders.';
    } else if (dbRole === 'admin') {
      welcomeMsg = 'Admin account created! Please sign in to access the admin dashboard.';
    }

    return res.status(201).json({
      success: true,
      message: welcomeMsg,
      user: {
        id: userId,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        role: dbRole,
        phone: phone || null,
        college_id: college_id || null,
        department: department || null,
        wallet_balance: initialWallet
      }
    });
  } catch (err) {
    console.error('Registration error:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal server error while processing registration.'
    });
  }
}

// Login
async function login(req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both email and password.'
      });
    }

    const [users] = await pool.query(
      'SELECT id, name, email, password_hash, role, phone, college_id, department, wallet_balance, is_active FROM users WHERE email = ?',
      [email.trim().toLowerCase()]
    );

    if (users.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials. User with this email does not exist.'
      });
    }

    const user = users[0];

    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Please contact the administrator.'
      });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid password. Please check and try again.'
      });
    }

    const token = jwt.sign(
      { id: user.id, role: user.role, email: user.email },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    res.cookie('canteen_token', token, {
      httpOnly: true,
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    return res.json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        college_id: user.college_id,
        department: user.department,
        wallet_balance: parseFloat(user.wallet_balance)
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during login.'
    });
  }
}

// Get current logged-in user profile
async function me(req, res) {
  try {
    const [users] = await pool.query(
      'SELECT id, name, email, role, phone, college_id, department, wallet_balance, is_active, created_at FROM users WHERE id = ?',
      [req.user.id]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found.'
      });
    }

    return res.json({
      success: true,
      user: {
        ...users[0],
        wallet_balance: parseFloat(users[0].wallet_balance)
      }
    });
  } catch (err) {
    console.error('Fetch me error:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching profile.'
    });
  }
}

// Logout
function logout(req, res) {
  res.clearCookie('canteen_token');
  return res.json({
    success: true,
    message: 'Logged out successfully.'
  });
}

// Wallet Top-up
async function topupWallet(req, res) {
  try {
    const amount = parseFloat(req.body.amount);
    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid top-up amount.'
      });
    }

    await pool.query(
      'UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?',
      [amount, req.user.id]
    );

    const [rows] = await pool.query('SELECT wallet_balance FROM users WHERE id = ?', [req.user.id]);

    return res.json({
      success: true,
      message: `Successfully added ₹${amount.toFixed(2)} to your campus smart wallet!`,
      wallet_balance: parseFloat(rows[0].wallet_balance)
    });
  } catch (err) {
    console.error('Topup error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to complete wallet top-up.'
    });
  }
}

// Update Profile
async function updateProfile(req, res) {
  try {
    const { name, phone, department, college_id } = req.body;
    await pool.query(
      'UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone), department = COALESCE(?, department), college_id = COALESCE(?, college_id) WHERE id = ?',
      [name, phone, department, college_id, req.user.id]
    );

    const [rows] = await pool.query(
      'SELECT id, name, email, role, phone, college_id, department, wallet_balance FROM users WHERE id = ?',
      [req.user.id]
    );

    return res.json({
      success: true,
      message: 'Profile updated successfully.',
      user: {
        ...rows[0],
        wallet_balance: parseFloat(rows[0].wallet_balance)
      }
    });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update profile.'
    });
  }
}

module.exports = {
  register,
  login,
  me,
  logout,
  topupWallet,
  updateProfile
};

