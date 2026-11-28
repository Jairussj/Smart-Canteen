require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { Server } = require('socket.io');

const { initDB } = require('./config/db');
const { initSocket } = require('./sockets/socketManager');

// Route Imports
const authRoutes = require('./routes/authRoutes');
const foodRoutes = require('./routes/foodRoutes');
const orderRoutes = require('./routes/orderRoutes');
const staffRoutes = require('./routes/staffRoutes');
const adminRoutes = require('./routes/adminRoutes');

const isVercel = Boolean(process.env.VERCEL);
const app = express();
const server = http.createServer(app);

// Socket.io initialization (only for persistent Node server, skipped in Vercel serverless)
if (!isVercel) {
  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']
    }
  });
  initSocket(io);
} else {
  app.get('/socket.io/socket.io.js', (req, res) => {
    res.type('application/javascript').send('// Real-time polling fallback active in serverless mode');
  });
}

// Lazy DB initialization for serverless & local startup
let dbInitPromise = null;
function ensureDB() {
  if (!dbInitPromise) {
    dbInitPromise = initDB().catch((err) => {
      dbInitPromise = null;
      throw err;
    });
  }
  return dbInitPromise;
}

// Ensure DB tables & seed data are initialized before API requests
app.use('/api', async (req, res, next) => {
  try {
    await ensureDB();
    next();
  } catch (err) {
    console.error('Database initialization error:', err);
    res.status(500).json({
      success: false,
      message: 'Database connection/initialization failed. Check DB environment variables.'
    });
  }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads')));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/food', foodRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/admin', adminRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    service: 'Smart Canteen Management System',
    timestamp: new Date().toISOString()
  });
});

// Fallback for API 404
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ success: false, message: 'API endpoint not found' });
  }
  next();
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

const PORT = process.env.PORT || 3000;

// Start server after DB initialization (local / persistent Node hosting only)
async function startServer() {
  try {
    await ensureDB();
    server.listen(PORT, () => {
      console.log(`====================================================`);
      console.log(`🚀 Smart Canteen Management Server is RUNNING!`);
      console.log(`🌐 Local URL: http://localhost:${PORT}`);
      console.log(`📡 Real-Time Socket.io: ENABLED`);
      console.log(`💾 Database: MySQL/TiDB (${process.env.DB_NAME || 'canteen_db'})`);
      console.log(`====================================================`);
    });
  } catch (err) {
    console.error('Fatal error starting server:', err);
    process.exit(1);
  }
}

if (require.main === module && !isVercel) {
  startServer();
}

module.exports = app;
