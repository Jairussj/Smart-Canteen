# Smart Canteen Management System for College 🍔🥗

An automated, modern web application designed for educational institutions to streamline food ordering, reduce recess cafeteria queues, and digitalize canteen kitchen operations.

---

## 🌟 Tech Stack

- **Frontend**: HTML5, CSS3, Bootstrap 5, JavaScript (Vanilla ES6), Bootstrap Icons, Chart.js
- **Backend**: Node.js, Express.js
- **Database**: MySQL (relational schema with foreign keys, transactions, and inventory logs)
- **Real-Time Communication**: Socket.io (bi-directional WebSockets for live order tracking, kitchen bells, and inventory alerts)
- **Authentication**: JWT (JSON Web Tokens) with secure password hashing via `bcryptjs`

---

## 📌 Three Major Modules

### 1. 🎓 User Module (Students & Faculty)
- **Menu Browsing**: Filter by Category (South Indian, North Indian, Breakfast, Meals, Snacks, Beverages, Desserts) and Dietary Type (Veg, Non-Veg, Egg).
- **Search & Sort**: Debounced search and sorting by price, preparation time, and customer ratings.
- **Cart & Customization**: Adjust item quantities, specify cooking instructions (e.g., "mild spice", "no onions"), and choose immediate prep or scheduled break slots (Recess / Lunch).
- **Online Payment Simulation**:
  - **Campus Smart Wallet**: 1-click payment with live balance and instant top-up simulation.
  - **Dynamic UPI QR Code**: Instant scan simulation for Google Pay, PhonePe, and Paytm.
  - **Debit / Credit Card**: Realistic payment gateway simulation.
  - **Pay Cash at Counter**: Counter pickup option.
- **Real-Time Order Tracking**:
  - Live animated 4-step progress stepper: *Placed ➔ Preparing in Kitchen ➔ Ready for Pickup ➔ Completed*.
  - Digital Pickup Token (e.g., `#T-104`) and 4-digit security PIN.
  - Instant WebSocket notifications and audio chimes when food is marked ready.
  - Printable thermal receipt and item rating & feedback submission.

### 2. 🍳 Canteen Staff Module
- **Live Kitchen Display System (KDS)**:
  - Real-time order queue with audio bell chimes on incoming student orders.
  - One-click workflow: *Accept & Cook ➔ Mark Ready for Pickup ➔ Hand Over & Complete*.
  - Express Counter Pickup verification using customer's 4-digit PIN or Token number.
- **Menu & Price Management**:
  - Add new dishes with photos, preparation time, and dietary labels.
  - Instant 1-click **Available / Out of Stock** toggle switches during lunch rushes.
- **Inventory & Stock Control**:
  - Live stock tracking with low-stock warnings when inventory drops below threshold.
  - Quick restock modal (+15, +30, +50 units) and detailed stock movement audit log.

### 3. 🛡️ Administrator Module
- **Analytics & KPIs**:
  - Real-time revenue, order volume, active user counts, and completion rate.
  - Interactive Chart.js visualizations: 7-day revenue trend, category sales doughnut, and peak rush hours bar chart.
  - Top 5 best-selling food items table.
- **User & Staff Management**:
  - Manage student, faculty, and canteen staff accounts.
  - Create staff/admin accounts, toggle account activation, and modify roles.
- **Category & Catalog Master**:
  - Add, edit, and organize food categories.
- **Financial Reports & CSV Export**:
  - Date-filtered sales and transaction reports with 1-click CSV download.
- **System Settings**:
  - Toggle Canteen Open/Closed status, operating hours, announcement ticker banner, and GST tax rates.

---

## 🔑 Demo Accounts Credentials

| Role | Email | Password | Pre-loaded Wallet |
| :--- | :--- | :--- | :--- |
| **Administrator** | `admin@canteen.edu` | `Admin@123` | N/A (Full Control) |
| **Canteen Staff** | `staff@canteen.edu` | `Staff@123` | N/A (Kitchen KDS) |
| **Student** | `student@canteen.edu` | `Student@123` | ₹500.00 |
| **Faculty** | `faculty@canteen.edu` | `Faculty@123` | ₹750.00 |

*Note: The login page also provides convenient **1-Click Demo Login** buttons for instantaneous testing.*

---

## ⚙️ Setup & Execution

### 1. Requirements
- Node.js (v18+)
- MySQL Server (v8.0+) running on port `3306`

### 2. Configure Environment (`.env`)
Ensure `.env` matches your MySQL credentials:
```env
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASS=root
DB_NAME=canteen_db
JWT_SECRET=super_secret_college_canteen_jwt_key_2026_xyz
```

### 3. Start the Application
```powershell
npm start
```
On startup, the system will automatically:
1. Connect to MySQL.
2. Create all relational tables (`users`, `categories`, `food_items`, `orders`, `order_items`, `order_status_history`, `inventory_logs`, `reviews`, `system_settings`).
3. Seed default college dishes, categories, settings, and demo accounts.
4. Launch Express HTTP & Socket.io server on `http://localhost:3000`.

---

## 📁 Project Structure

```
z:\WAD Project\
├── package.json
├── server.js                     # Express + Socket.io Server Entry Point
├── .env                          # Configuration & MySQL Credentials
├── config/
│   ├── db.js                     # MySQL Connection Pool & Auto Migrations
│   └── seedData.js               # Initial Dishes, Categories & Demo Accounts
├── controllers/
│   ├── authController.js         # Register, Login, Wallet Top-Up
│   ├── foodController.js         # Menu Catalog, Details, Categories
│   ├── orderController.js        # Checkout, Stock Verification, Ratings
│   ├── staffController.js        # Kitchen Orders Queue, Token Verification
│   └── adminController.js        # Dashboard KPIs, Users, CSV Reports
├── middleware/
│   ├── authMiddleware.js         # JWT Token & Role Authorization
│   └── uploadMiddleware.js       # Image Uploads via Multer
├── routes/
│   ├── authRoutes.js
│   ├── foodRoutes.js
│   ├── orderRoutes.js
│   ├── staffRoutes.js
│   └── adminRoutes.js
├── sockets/
│   └── socketManager.js          # Real-time WebSocket Notifications
└── public/                       # Frontend Web Client
    ├── index.html                # Home Landing Page
    ├── menu.html                 # Food Catalog & Add to Cart
    ├── cart.html                 # Food Tray, Special Notes & Break Slots
    ├── payment.html              # Multi-channel Online Payment Simulation
    ├── track-order.html          # Real-Time Live Order Tracker & Audio Bell
    ├── my-orders.html            # Order History & Thermal Invoices
    ├── profile.html              # Student ID Card & Digital Wallet
    ├── login.html                # Multi-Role Login with 1-Click Demo
    ├── register.html             # Student Registration (₹100 bonus)
    ├── css/
    │   ├── style.css             # Main Styling & Component Themes
    │   └── dashboard.css         # Staff & Admin Dashboard Styles
    ├── js/
    │   ├── main.js               # Cart, State, Web Audio Synthesizer, Toasts
    │   └── socket-client.js      # Socket.io Client & Event Handlers
    ├── staff/
    │   ├── index.html            # Staff Live KDS Order Queue
    │   ├── menu.html             # Staff Dish & Out-of-Stock Switches
    │   └── inventory.html        # Stock Levels & Replenishment Logs
    └── admin/
        ├── index.html            # Analytics, Charts & Best Sellers
        ├── users.html            # User Accounts & Roles
        ├── items.html            # Food Categories Master
        ├── reports.html          # Financial Transactions & CSV Export
        └── settings.html         # Operating Timings & Announcement
```

