const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const {
  db,
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken
} = require('./database/db');

const serviceAccountPath = path.join(__dirname, 'firebase-service-account.json');
if (fs.existsSync(serviceAccountPath) && !getApps().length) {
  initializeApp({
    credential: cert(require(serviceAccountPath))
  });
}

const app = express();
const PORT = process.env.PORT || 3001; // Runs on 3001 so it can run alongside prototype 1 (port 3000)

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Finite State Machine (FSM) sequence
const STATE_ORDER = ['Placed', 'Confirmed', 'Assigned', 'Dispatched', 'Delivered', 'Installed', 'Completed'];

// Authentication Middleware
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }
  const token = authHeader.split(' ')[1];
  const payload = verifySessionToken(token);
  req.user = payload;
  next();
}

app.use(authenticate);

// Role-Based Access Control (RBAC) Middleware
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `Access denied. Requires ${roles.join(' or ')} role.`
      });
    }
    next();
  };
}

// -------------------------------------------------------------
// 1. SYSTEM HEALTH
// -------------------------------------------------------------
app.get('/health', (req, res) => {
  res.json({
    status: 'online',
    prototype: 'Prototype 2 (75% Milestone)',
    version: '2.0.0',
    timestamp: new Date().toISOString()
  });
});

// -------------------------------------------------------------
// 2. AUTHENTICATION & RBAC ENDPOINTS
// -------------------------------------------------------------

// Get Demo Accounts for 1-Click Persona Switching
app.get('/api/auth/demo-users', (req, res) => {
  try {
    const users = db.prepare('SELECT id, email, name, role, role_title, phone FROM users ORDER BY id ASC').all();
    res.json({ success: true, data: users });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Register New User
app.post('/api/auth/register', (req, res) => {
  try {
    const { name, email, phone, password, role } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ success: false, error: 'Name, email, and password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists.' });
    }

    const userRole = ['customer', 'technician', 'admin'].includes(role) ? role : 'customer';
    const roleTitles = {
      customer: 'Customer',
      technician: 'Field Technician',
      admin: 'Operations & Warehouse Head'
    };

    const { hash, salt } = hashPassword(password);
    const insert = db.prepare(`
      INSERT INTO users (name, email, phone, role, role_title, password_hash, salt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const result = insert.run(name.trim(), cleanEmail, phone || '', userRole, roleTitles[userRole], hash, salt);
    const newUser = db.prepare('SELECT id, email, name, role, role_title, phone FROM users WHERE id = ?').get(result.lastInsertRowid);
    const token = createSessionToken(newUser);

    res.status(201).json({
      success: true,
      message: `Account registered as ${newUser.role_title}.`,
      token,
      user: newUser
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Login User
app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password, demo_user_id } = req.body;

    let user;
    if (demo_user_id) {
      // 1-Click Fast Switcher for Lab Evaluators
      user = db.prepare('SELECT id, email, name, role, role_title, phone FROM users WHERE id = ?').get(demo_user_id);
      if (!user) return res.status(404).json({ success: false, error: 'Demo user not found.' });
    } else {
      if (!email || !password) {
        return res.status(400).json({ success: false, error: 'Email and password required.' });
      }
      const cleanEmail = email.trim().toLowerCase();
      const userRecord = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
      if (!userRecord) {
        return res.status(401).json({ success: false, error: 'Invalid credentials. User does not exist.' });
      }

      const isValid = verifyPassword(password, userRecord.password_hash, userRecord.salt);
      if (!isValid) {
        return res.status(401).json({ success: false, error: 'Incorrect password. (Default is demo123)' });
      }

      user = {
        id: userRecord.id,
        email: userRecord.email,
        name: userRecord.name,
        role: userRecord.role,
        role_title: userRecord.role_title,
        phone: userRecord.phone
      };
    }

    const token = createSessionToken(user);
    res.json({
      success: true,
      message: `Welcome, ${user.name}!`,
      token,
      user
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get Current Authenticated Profile
app.get('/api/auth/me', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Not authenticated.' });
  }
  const user = db.prepare('SELECT id, email, name, role, role_title, phone FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ success: false, error: 'User not found.' });
  res.json({ success: true, user });
});

// Firebase Sign-In / Sign-Up (Email/Password + Google) — verifies Firebase ID token & syncs user to SQLite
async function handleFirebaseAuth(req, res) {
  try {
    const { idToken, email, name, phone } = req.body;
    let cleanEmail = '';
    let displayName = '';
    let uid = Date.now().toString();

    if (getApps().length && idToken) {
      const decoded = await getAuth().verifyIdToken(idToken);
      if (!decoded.email) {
        return res.status(401).json({ success: false, error: 'Firebase account has no email.' });
      }
      cleanEmail = decoded.email.trim().toLowerCase();
      displayName = (name && name.trim()) || decoded.name || cleanEmail.split('@')[0];
      uid = decoded.uid;
    } else if (!getApps().length && email && email.includes('@')) {
      cleanEmail = email.trim().toLowerCase();
      displayName = (name && name.trim()) || cleanEmail.split('@')[0];
    } else {
      return res.status(400).json({ success: false, error: 'Missing Firebase ID token.' });
    }

    let user = db.prepare('SELECT id, email, name, role, role_title, phone FROM users WHERE email = ?').get(cleanEmail);
    if (!user) {
      const { hash, salt } = hashPassword(`firebase-${uid}`);
      const resInsert = db.prepare(`
        INSERT INTO users (name, email, phone, role, role_title, password_hash, salt)
        VALUES (?, ?, ?, 'customer', 'Customer', ?, ?)
      `).run(displayName, cleanEmail, (phone || '').trim(), hash, salt);
      user = db.prepare('SELECT id, email, name, role, role_title, phone FROM users WHERE id = ?').get(resInsert.lastInsertRowid);
    }

    const token = createSessionToken(user);
    res.json({ success: true, token, user });
  } catch (err) {
    res.status(401).json({ success: false, error: 'Invalid or expired Firebase token.' });
  }
}

app.post('/api/auth/firebase', handleFirebaseAuth);
app.post('/api/auth/google', handleFirebaseAuth);

// Forgot / Reset Password
app.post('/api/auth/reset-password', (req, res) => {
  try {
    const { email, new_password } = req.body;
    if (!email || !new_password || new_password.length < 6) {
      return res.status(400).json({ success: false, error: 'Email and a new password (min 6 characters) are required.' });
    }
    const cleanEmail = email.trim().toLowerCase();
    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (!user) {
      return res.status(404).json({ success: false, error: 'No account found with that email.' });
    }
    const { hash, salt } = hashPassword(new_password);
    db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').run(hash, salt, user.id);
    res.json({ success: true, message: 'Password updated. You can now log in.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// 3. CATALOGUE & SMART RECOMMENDATION WIZARDS
// -------------------------------------------------------------

// List Batteries with Smart Filtering
app.get('/api/batteries', (req, res) => {
  try {
    const { category, search, make, model } = req.query;
    let query = 'SELECT * FROM batteries WHERE 1=1';
    const params = [];

    if (category && category.toUpperCase() !== 'ALL') {
      query += ' AND application_type = ?';
      params.push(category.toUpperCase());
    }

    if (make) {
      query += ' AND compatible_makes LIKE ?';
      params.push(`%${make}%`);
    }

    if (model) {
      query += ' AND compatible_models LIKE ?';
      params.push(`%${model}%`);
    }

    if (search) {
      query += ' AND (brand LIKE ? OR model_name LIKE ? OR compatible_models LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    query += ' ORDER BY price ASC';
    const stmt = db.prepare(query);
    const batteries = stmt.all(...params);

    res.json({ success: true, count: batteries.length, data: batteries });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Vehicle Battery Finder Data Wizard (Structured presets)
app.get('/api/batteries/vehicle-wizard-options', (req, res) => {
  const wizardData = {
    CAR: [
      {
        make: 'Maruti Suzuki',
        models: ['Swift Petrol', 'Baleno', 'WagonR', 'Alto K10', 'Celerio', 'Brezza Petrol'],
        recommended_casing: 'JIS-38B20L / 44B20L',
        typical_ah: 35
      },
      {
        make: 'Hyundai',
        models: ['Creta Diesel', 'i20 Petrol', 'Venue', 'Verna'],
        recommended_casing: 'DIN60',
        typical_ah: 60
      },
      {
        make: 'Tata Motors',
        models: ['Nexon Diesel', 'Harrier', 'Safari Diesel', 'Tiago Petrol'],
        recommended_casing: 'DIN65',
        typical_ah: 65
      },
      {
        make: 'Mahindra',
        models: ['Scorpio-N', 'Thar Diesel', 'XUV700', 'Bolero'],
        recommended_casing: 'DIN65',
        typical_ah: 65
      }
    ],
    TRACTOR: [
      {
        make: 'Mahindra Tractors',
        models: ['Mahindra 575 DI', 'Mahindra 275 DI TU', 'Mahindra Arjun 555'],
        recommended_casing: 'TRACT-75',
        typical_ah: 75
      },
      {
        make: 'Swaraj',
        models: ['Swaraj 744 FE', 'Swaraj 855 FE', 'Swaraj 735 XT'],
        recommended_casing: 'TRACT-75',
        typical_ah: 75
      },
      {
        make: 'John Deere',
        models: ['John Deere 5050D', 'John Deere 5105', 'John Deere 5310'],
        recommended_casing: 'TRACT-88',
        typical_ah: 88
      }
    ],
    COMMERCIAL: [
      {
        make: 'Tata Commercial',
        models: ['Tata 407 Gold', 'Tata Ultra T.7', 'Tata Signa 2823'],
        recommended_casing: 'COMM-100 / COMM-150',
        typical_ah: 100
      },
      {
        make: 'Ashok Leyland',
        models: ['Dost+', 'Bada Dost', 'Ecomet 1215'],
        recommended_casing: 'COMM-100',
        typical_ah: 100
      }
    ]
  };

  res.json({ success: true, data: wizardData });
});

// Inverter Load & Backup Calculator
app.post('/api/inverter-calculator', (req, res) => {
  try {
    const { fans = 0, leds = 0, tvs = 0, fridges = 0, desired_hours = 4 } = req.body;

    const fanWatts = Number(fans) * 75;
    const ledWatts = Number(leds) * 10;
    const tvWatts = Number(tvs) * 120;
    const fridgeWatts = Number(fridges) * 200;

    const totalWatts = fanWatts + ledWatts + tvWatts + fridgeWatts;

    if (totalWatts === 0) {
      return res.json({
        success: true,
        data: {
          totalWatts: 0,
          recommendedAh: 150,
          estimatedBackupHours: 0,
          inverterVA: 700,
          recommendedBattery: 'Luminous Red Charge RC 18000 Tubular (150 Ah)'
        }
      });
    }

    // Inverter efficiency = 80%, Battery voltage = 12V, Depth of Discharge = 70%
    const efficiency = 0.8;
    const voltage = 12;
    const dod = 0.7;

    const ampsDrawn = totalWatts / (voltage * efficiency);
    const requiredAh = Math.round((ampsDrawn * Number(desired_hours)) / dod);

    let recommendedAh = 150;
    let recommendedModel = 'Luminous Red Charge RC 18000 Tubular (150 Ah)';
    if (requiredAh > 160) {
      recommendedAh = 200;
      recommendedModel = 'Exide Inva Master IMTT2000 Tall Tubular (200 Ah)';
    }

    const recommendedVA = Math.ceil((totalWatts / 0.8) / 100) * 100 + 200;
    const actualBackupHours = Number(((recommendedAh * dod * voltage * efficiency) / totalWatts).toFixed(1));

    res.json({
      success: true,
      data: {
        totalWatts,
        recommendedAh,
        actualBackupHours,
        recommendedVA,
        recommendedBattery: recommendedModel,
        breakdown: { fanWatts, ledWatts, tvWatts, fridgeWatts }
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Dynamic Buyback Scrap Calculator
app.post('/api/buyback/estimate', (req, res) => {
  try {
    const { application_type, condition, custom_weight } = req.body;

    const defaultWeights = {
      CAR: 11,
      TRACTOR: 16,
      INVERTER: 26,
      COMMERCIAL: 22
    };

    const conditionMultipliers = {
      A: 1.0, // Intact, no leakage
      B: 0.85, // Surface corrosion / minor wear
      C: 0.65  // Severe damage or broken terminal
    };

    const typeKey = (application_type || 'CAR').toUpperCase();
    const condKey = (condition || 'A').toUpperCase();

    const weight = custom_weight ? Number(custom_weight) : (defaultWeights[typeKey] || 11);
    const multiplier = conditionMultipliers[condKey] || 1.0;
    const scrapRatePerKg = 85;

    const rebate = Math.round(weight * scrapRatePerKg * multiplier);

    res.json({
      success: true,
      data: {
        application_type: typeKey,
        weight_kg: weight,
        scrap_rate_per_kg: scrapRatePerKg,
        condition_grade: condKey,
        multiplier,
        rebate_amount: rebate
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// 4. ORDERS & FSM WORKFLOW
// -------------------------------------------------------------

// Create New Order
app.post('/api/orders', (req, res) => {
  try {
    const {
      customer_name,
      customer_phone,
      delivery_address,
      delivery_slot,
      battery_id,
      buyback_opted,
      old_battery_type,
      old_battery_condition,
      old_battery_weight,
      buyback_rebate,
      delivery_lat,
      delivery_lng
    } = req.body;

    if (!customer_name || !customer_phone || !delivery_address || !battery_id) {
      return res.status(400).json({ success: false, error: 'Missing mandatory order booking fields.' });
    }

    const battery = db.prepare('SELECT * FROM batteries WHERE id = ?').get(battery_id);
    if (!battery) {
      return res.status(404).json({ success: false, error: 'Selected battery not found.' });
    }

    if (battery.stock_available <= 0) {
      return res.status(409).json({ success: false, error: 'Product is currently out of stock.' });
    }

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `BAT-${dateStr}-${randomSuffix}`;

    const rebate = buyback_opted ? (Number(buyback_rebate) || 0) : 0;
    const finalAmount = Math.max(0, battery.price - rebate);

    const insertOrder = db.prepare(`
      INSERT INTO orders (
        order_number, customer_id, customer_name, customer_phone, delivery_address, delivery_slot,
        battery_id, battery_name, seller_name, base_price, buyback_opted, old_battery_type,
        old_battery_condition, old_battery_weight, buyback_rebate, final_amount, status,
        assigned_technician_id, assigned_technician_name, delivery_lat, delivery_lng
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Placed', NULL, NULL, ?, ?)
    `);

    insertOrder.run(
      orderNumber,
      req.user ? req.user.id : null,
      customer_name,
      customer_phone,
      delivery_address,
      delivery_slot || 'Urgent 2-Hour Delivery',
      battery.id,
      `${battery.brand} ${battery.model_name}`,
      battery.seller_name,
      battery.price,
      buyback_opted ? 1 : 0,
      old_battery_type || null,
      old_battery_condition || null,
      Number(old_battery_weight) || 0,
      rebate,
      finalAmount,
      delivery_lat != null ? Number(delivery_lat) : null,
      delivery_lng != null ? Number(delivery_lng) : null
    );

    // Atomic Stock Deduction
    db.prepare('UPDATE batteries SET stock_available = stock_available - 1 WHERE id = ?').run(battery.id);

    const createdOrder = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber);

    // Log history
    db.prepare(`
      INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, notes)
      VALUES (?, NULL, 'Placed', ?, 'Order received from customer. Awaiting Operations Admin technician assignment.')
    `).run(createdOrder.id, customer_name);

    res.status(201).json({
      success: true,
      message: 'Order created successfully with locked inventory.',
      order: createdOrder
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// List Orders (Role-filtered)
app.get('/api/orders', (req, res) => {
  try {
    const { status, role, technician_id } = req.query;
    let query = `
      SELECT o.*, t.phone AS assigned_technician_phone
      FROM orders o
      LEFT JOIN users t ON o.assigned_technician_id = t.id
      WHERE 1=1
    `;
    const params = [];

    if (technician_id) {
      query += ' AND o.assigned_technician_id = ?';
      params.push(technician_id);
    } else if ((role === 'technician' || (req.user && req.user.role === 'technician')) && req.user) {
      query += ' AND o.assigned_technician_id = ?';
      params.push(req.user.id);
    } else if (req.user && req.user.role === 'customer') {
      query += ' AND (o.customer_id = ? OR o.customer_name = ?)';
      params.push(req.user.id, req.user.name);
    }

    if (status) {
      query += ' AND o.status = ?';
      params.push(status);
    }

    query += ' ORDER BY o.id DESC';
    const orders = db.prepare(query).all(...params);

    res.json({ success: true, count: orders.length, data: orders, states: STATE_ORDER });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Single Order Details + History Log
app.get('/api/orders/:identifier', (req, res) => {
  try {
    const { identifier } = req.params;
    const baseSelect = `
      SELECT o.*, t.phone AS assigned_technician_phone
      FROM orders o
      LEFT JOIN users t ON o.assigned_technician_id = t.id
    `;
    let order;
    if (isNaN(identifier)) {
      order = db.prepare(`${baseSelect} WHERE o.order_number = ?`).get(identifier);
    } else {
      order = db.prepare(`${baseSelect} WHERE o.id = ?`).get(Number(identifier));
    }

    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    const history = db.prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC').all(order.id);

    res.json({
      success: true,
      data: order,
      history,
      states: STATE_ORDER
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Advance Status (Standard FSM Transition)
app.patch('/api/orders/:id/status', (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    let nextStatus = status;
    if (!nextStatus) {
      const idx = STATE_ORDER.indexOf(order.status);
      if (idx < STATE_ORDER.length - 1) {
        nextStatus = STATE_ORDER[idx + 1];
      } else {
        return res.status(400).json({ success: false, error: 'Order is already in final completed state.' });
      }
    }

    db.prepare('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(nextStatus, id);

    const changedBy = req.user ? `${req.user.name} (${req.user.role_title})` : 'System Dispatcher';
    db.prepare(`
      INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, notes)
      VALUES (?, ?, ?, ?, ?)
    `).run(order.id, order.status, nextStatus, changedBy, notes || `Status updated to ${nextStatus}`);

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);

    res.json({
      success: true,
      message: `Order transitioned from ${order.status} to ${nextStatus}`,
      data: updated
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Cancel Order (allowed before Dispatched; restores inventory stock & frees technician)
app.post('/api/orders/:id/cancel', requireRole('customer', 'admin'), (req, res) => {
  try {
    const { id } = req.params;
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }
    if (req.user.role === 'customer' && order.customer_id && order.customer_id !== req.user.id) {
      return res.status(403).json({ success: false, error: 'You can only cancel your own orders.' });
    }
    if (!['Placed', 'Confirmed', 'Assigned'].includes(order.status)) {
      return res.status(400).json({
        success: false,
        error: `Cannot cancel order once it is ${order.status}.`
      });
    }

    db.prepare(`
      UPDATE orders SET
        status = 'Cancelled',
        assigned_technician_id = NULL,
        assigned_technician_name = NULL,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(id);

    // Restore battery stock
    db.prepare('UPDATE batteries SET stock_available = stock_available + 1 WHERE id = ?').run(order.battery_id);

    const changedBy = `${req.user.name} (${req.user.role_title || req.user.role})`;
    db.prepare(`
      INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, notes)
      VALUES (?, ?, 'Cancelled', ?, 'Order cancelled and battery stock restored (+1).')
    `).run(order.id, order.status, changedBy);

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    res.json({ success: true, message: 'Order cancelled and stock restored.', data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// 5. TECHNICIAN ON-SITE VERIFICATION & COMPLETION (FR7)
// -------------------------------------------------------------
app.post('/api/orders/:id/verify-installation', requireRole('technician', 'admin'), (req, res) => {
  try {
    const { id } = req.params;
    const {
      voltage_reading,
      serial_number,
      verified_weight,
      verified_condition,
      technician_notes
    } = req.body;

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order record not found.' });
    }

    const voltage = parseFloat(voltage_reading);
    if (isNaN(voltage) || voltage < 9.0 || voltage > 16.0) {
      return res.status(400).json({
        success: false,
        error: 'Please input a realistic resting voltage reading between 9.0V and 16.0V.'
      });
    }

    if (!serial_number || serial_number.trim().length < 5) {
      return res.status(400).json({
        success: false,
        error: 'A valid manufacturer barcode / serial number is mandatory for warranty activation.'
      });
    }

    // Diagnostic interpretation
    let voltageStatus = 'Healthy (100% Optimal Charge)';
    if (voltage >= 12.55 && voltage <= 12.85) {
      voltageStatus = 'Healthy (100% Optimal Charge)';
    } else if (voltage >= 12.20 && voltage < 12.55) {
      voltageStatus = 'Low Charge Warning (Recommend 20-min vehicle idle charge)';
    } else if (voltage > 12.85) {
      voltageStatus = 'Overcharge Alert (Alternator regulator inspection required)';
    } else {
      voltageStatus = 'Defective / Discharged Cell Detected';
    }

    // Recalculate verified scrap rebate if technician updated scrap attributes
    let finalRebate = order.buyback_rebate;
    let finalAmount = order.final_amount;

    if (order.buyback_opted && (verified_weight || verified_condition)) {
      const weight = verified_weight ? parseFloat(verified_weight) : order.old_battery_weight;
      const cond = verified_condition || order.old_battery_condition || 'A';
      const mult = cond === 'A' ? 1.0 : cond === 'B' ? 0.85 : 0.65;
      finalRebate = Math.round(weight * 85 * mult);
      finalAmount = Math.max(0, order.base_price - finalRebate);
    }

    // Update Order with verification data and set to Completed
    db.prepare(`
      UPDATE orders SET
        voltage_reading = ?,
        voltage_status = ?,
        new_serial_number = ?,
        verified_rebate = ?,
        final_amount = ?,
        technician_notes = ?,
        status = 'Completed',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      voltage,
      voltageStatus,
      serial_number.trim().toUpperCase(),
      finalRebate,
      finalAmount,
      technician_notes || 'Physical installation verified and approved.',
      id
    );

    const changedBy = req.user ? `${req.user.name} (Field Technician)` : 'Vikram Singh (Technician)';
    db.prepare(`
      INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, notes)
      VALUES (?, ?, 'Completed', ?, ?)
    `).run(
      order.id,
      order.status,
      changedBy,
      `Installation certified. Resting Voltage: ${voltage}V (${voltageStatus}). Serial: ${serial_number.toUpperCase()}`
    );

    const updatedOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);

    res.json({
      success: true,
      message: 'On-site multimeter test and serial number certified successfully.',
      data: updatedOrder
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// 6. ADMIN & WAREHOUSE INVENTORY ENDPOINTS
// -------------------------------------------------------------

// Restock Battery Inventory
app.post('/api/inventory/adjust', requireRole('admin'), (req, res) => {
  try {
    const { battery_id, delta = 5 } = req.body;
    const battery = db.prepare('SELECT * FROM batteries WHERE id = ?').get(battery_id);
    if (!battery) {
      return res.status(404).json({ success: false, error: 'Battery not found.' });
    }

    const newStock = Math.max(0, battery.stock_available + Number(delta));
    db.prepare('UPDATE batteries SET stock_available = ? WHERE id = ?').run(newStock, battery_id);

    res.json({
      success: true,
      message: `Stock for ${battery.brand} ${battery.model_name} updated to ${newStock} units.`,
      battery_id,
      new_stock: newStock
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Add New Battery SKU (Admin)
app.post('/api/batteries', requireRole('admin'), (req, res) => {
  try {
    const {
      brand, model_name, application_type, capacity_ah, voltage = 12,
      warranty_months = 36, price, stock_available = 10, casing_code = 'DIN55',
      seller_name = 'Battify Patiala Hub', compatible_makes = '', compatible_models = ''
    } = req.body;

    if (!brand || !model_name || !application_type || !capacity_ah || !price) {
      return res.status(400).json({ success: false, error: 'Brand, model, category, capacity, and price are required.' });
    }

    const result = db.prepare(`
      INSERT INTO batteries (
        brand, model_name, application_type, capacity_ah, voltage, warranty_months,
        price, stock_available, casing_code, seller_name, compatible_makes, compatible_models
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      brand.trim(),
      model_name.trim(),
      application_type.trim().toUpperCase(),
      Number(capacity_ah),
      Number(voltage),
      Number(warranty_months),
      Number(price),
      Number(stock_available),
      casing_code.trim().toUpperCase(),
      seller_name.trim(),
      compatible_makes.trim(),
      compatible_models.trim()
    );

    const created = db.prepare('SELECT * FROM batteries WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update Battery SKU Price / Stock / Warranty (Admin)
app.patch('/api/batteries/:id', requireRole('admin'), (req, res) => {
  try {
    const { id } = req.params;
    const battery = db.prepare('SELECT * FROM batteries WHERE id = ?').get(id);
    if (!battery) return res.status(404).json({ success: false, error: 'Battery not found.' });

    const newPrice = req.body.price !== undefined ? Number(req.body.price) : battery.price;
    const newStock = req.body.stock_available !== undefined ? Math.max(0, Number(req.body.stock_available)) : battery.stock_available;
    const newWarranty = req.body.warranty_months !== undefined ? Number(req.body.warranty_months) : battery.warranty_months;

    db.prepare(`
      UPDATE batteries SET price = ?, stock_available = ?, warranty_months = ? WHERE id = ?
    `).run(newPrice, newStock, newWarranty, id);

    const updated = db.prepare('SELECT * FROM batteries WHERE id = ?').get(id);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// List Technicians with Availability Status
app.get('/api/technicians', requireRole('admin'), (req, res) => {
  try {
    const techs = db.prepare(`
      SELECT id, name, email, phone, role_title
      FROM users
      WHERE role = 'technician'
      ORDER BY id ASC
    `).all();

    const activeOrders = db.prepare(`
      SELECT id, order_number, status, assigned_technician_id, customer_name
      FROM orders
      WHERE assigned_technician_id IS NOT NULL AND status NOT IN ('Completed', 'Cancelled')
    `).all();

    const data = techs.map(t => {
      const busyOrder = activeOrders.find(o => o.assigned_technician_id === t.id);
      return {
        ...t,
        is_busy: Boolean(busyOrder),
        active_order_id: busyOrder ? busyOrder.id : null,
        active_order_number: busyOrder ? busyOrder.order_number : null,
        active_order_status: busyOrder ? busyOrder.status : null
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Create New Field Technician Account (Admin Only)
app.post('/api/technicians', requireRole('admin'), (req, res) => {
  try {
    const { name, email, phone, password, role_title } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ success: false, error: 'Technician name, email, and password are required.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists.' });
    }

    const { hash, salt } = hashPassword(password);
    const title = role_title && role_title.trim() ? role_title.trim() : 'Field Technician';
    const result = db.prepare(`
      INSERT INTO users (name, email, phone, role, role_title, password_hash, salt)
      VALUES (?, ?, ?, 'technician', ?, ?, ?)
    `).run(name.trim(), cleanEmail, (phone || '').trim(), title, hash, salt);

    const created = db.prepare('SELECT id, name, email, phone, role, role_title FROM users WHERE id = ?').get(result.lastInsertRowid);
    const techCode = `TECH-${String(created.id).padStart(3, '0')}`;

    res.status(201).json({
      success: true,
      message: `Technician ID ${techCode} created for ${created.name}.`,
      data: { ...created, tech_code: techCode }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Assign Technician to Order (blocks if technician already has an active order)
app.post('/api/orders/:id/assign', requireRole('admin'), (req, res) => {
  try {
    const { id } = req.params;
    const { technician_id } = req.body;

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }
    if (order.status === 'Completed' || order.status === 'Cancelled') {
      return res.status(400).json({ success: false, error: `Cannot assign technician to a ${order.status.toLowerCase()} order.` });
    }

    const tech = db.prepare("SELECT id, name, phone FROM users WHERE id = ? AND role = 'technician'").get(technician_id);
    if (!tech) {
      return res.status(404).json({ success: false, error: 'Field technician not found.' });
    }

    // Enforce single active job per technician
    const busyOrder = db.prepare(`
      SELECT id, order_number, status
      FROM orders
      WHERE assigned_technician_id = ? AND status NOT IN ('Completed', 'Cancelled') AND id != ?
    `).get(tech.id, id);

    if (busyOrder) {
      return res.status(400).json({
        success: false,
        error: `${tech.name} is currently busy with ${busyOrder.order_number} (${busyOrder.status}). Complete that job before assigning a new order.`
      });
    }

    db.prepare(`
      UPDATE orders SET
        assigned_technician_id = ?,
        assigned_technician_name = ?,
        status = 'Assigned',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(tech.id, tech.name, id);

    db.prepare(`
      INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, notes)
      VALUES (?, ?, 'Assigned', 'Operations Admin', ?)
    `).run(id, order.status, `Assigned to technician ${tech.name} (${tech.phone || 'N/A'})`);

    const updated = db.prepare(`
      SELECT o.*, t.phone AS assigned_technician_phone
      FROM orders o
      LEFT JOIN users t ON o.assigned_technician_id = t.id
      WHERE o.id = ?
    `).get(id);

    res.json({
      success: true,
      message: `Order assigned to ${tech.name}`,
      data: updated
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// System Operations Statistics
app.get('/api/stats', (req, res) => {
  try {
    const totalOrders = db.prepare('SELECT COUNT(*) as count FROM orders').get().count;
    const activeOrders = db.prepare("SELECT COUNT(*) as count FROM orders WHERE status NOT IN ('Completed', 'Cancelled')").get().count;
    const completedOrders = db.prepare("SELECT COUNT(*) as count FROM orders WHERE status = 'Completed'").get().count;
    const lowStockCount = db.prepare('SELECT COUNT(*) as count FROM batteries WHERE stock_available <= 5').get().count;
    const totalRevenue = db.prepare("SELECT COALESCE(SUM(final_amount), 0) as total FROM orders WHERE status != 'Cancelled'").get().total;
    const totalScrapKg = db.prepare('SELECT COALESCE(SUM(old_battery_weight), 0) as total FROM orders WHERE buyback_opted = 1').get().total;

    res.json({
      success: true,
      data: {
        totalOrders,
        activeOrders,
        completedOrders,
        lowStockCount,
        totalRevenue: Math.round(totalRevenue),
        totalScrapKg: Math.round(totalScrapKg)
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Battify Prototype 2 server running at http://localhost:${PORT}`);
});

