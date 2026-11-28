const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const crypto = require('node:crypto');

const dbPath = path.join(__dirname, 'prototype2.db');
const db = new DatabaseSync(dbPath);

// Crypto helpers for authentication
function hashPassword(password, salt = null) {
  if (!salt) {
    salt = crypto.randomBytes(16).toString('hex');
  }
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password, hash, salt) {
  const calculatedHash = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(calculatedHash, 'hex'));
}

// Simple signed token implementation using HMAC-SHA256
const JWT_SECRET = 'battify-prototype-2-se-secret-key-2026';
function createSessionToken(user) {
  const payload = {
    id: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    exp: Date.now() + 24 * 60 * 60 * 1000 // 24 hours
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${signature}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, signature] = parts;
  const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(payloadB64).digest('base64url');
  if (signature !== expectedSig) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

// Initialize Database Tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('customer', 'technician', 'admin')),
    role_title TEXT NOT NULL,
    phone TEXT,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS batteries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brand TEXT NOT NULL,
    model_name TEXT NOT NULL,
    application_type TEXT NOT NULL, -- CAR, TRACTOR, INVERTER, COMMERCIAL
    capacity_ah INTEGER NOT NULL,
    voltage INTEGER NOT NULL DEFAULT 12,
    casing_code TEXT DEFAULT 'DIN50',
    compatible_makes TEXT DEFAULT '', -- e.g. Maruti Suzuki, Hyundai, Tata
    compatible_models TEXT DEFAULT '', -- e.g. Swift, Creta, Nexon
    price REAL NOT NULL,
    warranty_months INTEGER NOT NULL,
    stock_available INTEGER NOT NULL DEFAULT 10,
    seller_name TEXT NOT NULL DEFAULT 'Punjab Battery Hub — Patiala'
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT UNIQUE NOT NULL,
    customer_id INTEGER DEFAULT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    delivery_address TEXT NOT NULL,
    delivery_slot TEXT NOT NULL,
    battery_id INTEGER NOT NULL,
    battery_name TEXT NOT NULL,
    seller_name TEXT NOT NULL,
    base_price REAL NOT NULL,
    buyback_opted INTEGER DEFAULT 0,
    old_battery_type TEXT,
    old_battery_condition TEXT,
    old_battery_weight REAL DEFAULT 0,
    buyback_rebate REAL DEFAULT 0,
    final_amount REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'Placed',
    assigned_technician_id INTEGER DEFAULT NULL,
    assigned_technician_name TEXT DEFAULT NULL,
    voltage_reading REAL DEFAULT NULL,
    voltage_status TEXT DEFAULT NULL,
    new_serial_number TEXT DEFAULT NULL,
    verified_rebate REAL DEFAULT NULL,
    technician_notes TEXT DEFAULT NULL,
    delivery_lat REAL DEFAULT NULL,
    delivery_lng REAL DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS order_status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    from_status TEXT,
    to_status TEXT NOT NULL,
    changed_by TEXT NOT NULL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    notes TEXT
  );
`);

// Safe column migrations for existing databases
try { db.exec('ALTER TABLE orders ADD COLUMN delivery_lat REAL DEFAULT NULL'); } catch {}
try { db.exec('ALTER TABLE orders ADD COLUMN delivery_lng REAL DEFAULT NULL'); } catch {}

// Seed Default Users (INSERT OR IGNORE so existing DBs also get new demo accounts)
const insertUser = db.prepare(`
  INSERT OR IGNORE INTO users (email, name, role, role_title, phone, password_hash, salt)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);

const demoPass = 'demo123';
const demoAccounts = [
  ['customer@battify.local', 'Aman Sharma', 'customer', 'Customer', '+91 98765-43210'],
  ['priya@battify.local', 'Priya Nair', 'customer', 'Customer', '+91 98201-11223'],
  ['rohit@battify.local', 'Rohit Mehta', 'customer', 'Customer', '+91 98450-77889'],
  ['tech@battify.local', 'Vikram Singh', 'technician', 'Senior Field Technician', '+91 98123-45678'],
  ['arjun@battify.local', 'Arjun Patel', 'technician', 'Field Technician', '+91 98222-33445'],
  ['karan@battify.local', 'Karan Verma', 'technician', 'Field Technician', '+91 98333-55667'],
  ['admin@battify.local', 'Aditi Verma', 'admin', 'Operations & Warehouse Head', '+91 97777-88888']
];

for (const [email, name, role, roleTitle, phone] of demoAccounts) {
  const { hash, salt } = hashPassword(demoPass);
  insertUser.run(email, name, role, roleTitle, phone, hash, salt);
}

// Seed Batteries if empty
const batteryCount = db.prepare('SELECT COUNT(*) as count FROM batteries').get().count;
if (batteryCount === 0) {
  const insertBattery = db.prepare(`
    INSERT INTO batteries (
      brand, model_name, application_type, capacity_ah, voltage, casing_code,
      compatible_makes, compatible_models, price, warranty_months, stock_available, seller_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const initialBatteries = [
    // CARS
    ['Amaron', 'Hi-Life Pro 44B20L', 'CAR', 35, 12, 'JIS-38B20L', 'Maruti Suzuki, Hyundai, Honda', 'Swift Petrol, Baleno, WagonR, i10, Amaze', 4200, 48, 14, 'Punjab Battery Hub — Patiala'],
    ['Exide', 'Mileage ML38B20R', 'CAR', 35, 12, 'JIS-38B20R', 'Maruti Suzuki, Tata, Renault', 'Alto K10, Kwid, Tiago Petrol, Celerio', 3950, 42, 12, 'Punjab Battery Hub — Patiala'],
    ['Amaron', 'Flo 55D23L Heavy Duty', 'CAR', 60, 12, 'DIN60', 'Hyundai, Kia, Mahindra, Tata', 'Creta Diesel, Seltos, Harrier, XUV300', 6800, 60, 9, 'Punjab Battery Hub — Patiala'],
    ['Exide', 'Matrix Red DIN65', 'CAR', 65, 12, 'DIN65', 'Mahindra, Toyota, Tata', 'Scorpio-N, Innova Crysta, Safari Diesel', 7900, 66, 6, 'Punjab Battery Hub — Patiala'],

    // AGRICULTURAL TRACTORS
    ['Exide', 'Jai Kisan Kisan-Pro JK75', 'TRACTOR', 75, 12, 'TRACT-75', 'Mahindra, Swaraj, Sonalika', 'Mahindra 575 DI, Swaraj 744, Sonalika DI 750', 8400, 36, 8, 'Malwa Agri Energy Center'],
    ['Amaron', 'Kisan Shield K88', 'TRACTOR', 88, 12, 'TRACT-88', 'John Deere, Massey Ferguson, New Holland', 'John Deere 5050D, MF 241, New Holland 3630', 9600, 36, 5, 'Malwa Agri Energy Center'],

    // INVERTERS & HOME BACKUP
    ['Luminous', 'Red Charge RC 18000 Tubular', 'INVERTER', 150, 12, 'TT-IT500', 'Home Backup, Solar Inverter', 'Standard 1kVA - 2kVA Sine Wave Inverters', 14200, 36, 11, 'Doaba Solar & Power Solutions'],
    ['Exide', 'Inva Master IMTT2000 Tall Tubular', 'INVERTER', 200, 12, 'TT-IT600', 'Heavy Home Backup, Shop UPS', 'Heavy Duty 2kVA - 3.5kVA Inverters', 17800, 48, 7, 'Doaba Solar & Power Solutions'],

    // COMMERCIAL FLEET
    ['Amaron', 'Harvest Commercial HC-100', 'COMMERCIAL', 100, 12, 'COMM-100', 'Tata Motors, Ashok Leyland', 'Tata 407, Ultra Truck, Eicher Pro', 11500, 24, 6, 'Patiala Fleet Spares'],
    ['Exide', 'Express XP1500 Fleet Power', 'COMMERCIAL', 150, 12, 'COMM-150', 'Tata Motors, BharatBenz', 'Tata Signa 2823, BharatBenz 1617', 15900, 24, 4, 'Patiala Fleet Spares']
  ];

  for (const b of initialBatteries) {
    insertBattery.run(...b);
  }
}

// Seed Demo Orders if empty
const orderCount = db.prepare('SELECT COUNT(*) as count FROM orders').get().count;
if (orderCount === 0) {
  const insertOrder = db.prepare(`
    INSERT INTO orders (
      order_number, customer_id, customer_name, customer_phone, delivery_address, delivery_slot,
      battery_id, battery_name, seller_name, base_price, buyback_opted, old_battery_type,
      old_battery_condition, old_battery_weight, buyback_rebate, final_amount, status,
      assigned_technician_id, assigned_technician_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `);

  insertOrder.run(
    'BAT-20261104-1001',
    1,
    'Aman Sharma',
    '+91 98765-43210',
    'House 42, Model Town, Patiala (Near Punjabi Bagh)',
    'Urgent 2-Hour Delivery',
    1,
    'Amaron Hi-Life Pro 44B20L',
    'Punjab Battery Hub — Patiala',
    4200,
    1,
    'CAR',
    'A',
    11,
    935,
    3265,
    'Assigned',
    2,
    'Vikram Singh'
  );

  insertOrder.run(
    'BAT-20261104-1002',
    1,
    'Harpreet Singh Dhillon',
    '+91 98111-22334',
    'Farmhouse Road, Nabha Gate, Patiala',
    'Standard Evening Slot (5 PM - 8 PM)',
    5,
    'Exide Jai Kisan Kisan-Pro JK75',
    'Malwa Agri Energy Center',
    8400,
    1,
    'TRACTOR',
    'B',
    16,
    1156,
    7244,
    'Dispatched',
    2,
    'Vikram Singh'
  );
}

module.exports = {
  db,
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken
};

