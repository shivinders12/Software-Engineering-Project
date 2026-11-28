# 🔋 Battify — Final Project (End-Semester Evaluation)

> **Course**: UCS503P — Software Engineering Lab  
> **Institution**: Thapar Institute of Engineering and Technology (TIET), Patiala  
> **Platform**: On-Demand Battery Delivery, Installation & Buyback Platform  
> **Team (Group 3C41)**: Vyomesh Joshi, Sarik Garg, Shivinder Singh, Yatish Goyal  

---

## 🚀 Quick Start

1. Navigate to the `final project` directory:
   ```bash
   cd "final project"
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the server (runs on port **3001**):
   ```bash
   npm start
   ```

4. Open in your browser:
   👉 **http://localhost:3001**

> **Note:** For Firebase Admin token verification in production/local Firebase mode, place your `firebase-service-account.json` in the `final project` root (kept out of version control). Seeded demo accounts (`demo123`) work out of the box.

---

## 🎯 Implemented Features

### 1. 🛡️ Authentication, Firebase Auth & Role-Based Access Control (RBAC)
- **Dedicated Auth Portal (`login.html`)**: Supports Firebase Email/Password registration & login, Google OAuth Sign-In, Password Reset, and 1-click evaluator demo personas (`Customer`, `Field Technician`, `Operations Admin`).
- **Admin Login & Technician ID Creation**: Operations Admin (`admin@battify.local` / `demo123`) can create new Field Technician login accounts (`TECH-XXX`) directly from the Admin Dashboard via `POST /api/technicians`.
- **Crypto & Token Security**: Salted `scrypt` password hashing (`node:crypto`), 24-hour HMAC-SHA256 session tokens, and server-side `requireRole()` route guards.

### 2. 🛒 Customer Portal & Smart Discovery Wizards
- **Searchable Battery Catalogue**: Filter by category (`All`, `Car`, `Tractor`, `Inverter`, `Commercial`) or live keyword search.
- **Cascading Vehicle Battery Finder**: `Category` ➔ `Manufacturer Make` ➔ `Model` lookup with OEM casing code recommendations.
- **Home Inverter Load & Backup Sizing Calculator**: Interactive appliance sliders computing connected wattage (W), Inverter VA, and required battery Ah — with a **Search Required Batteries →** button that filters the catalogue to matching `INVERTER` batteries (`>= recommendedAh`).
- **Interactive Map Pin Checkout & Order Cancellation**: Leaflet.js + Google Street Tiles + Photon geocoding for delivery pins, Urgent 2-Hour Emergency Delivery slot, live Scrap Buyback toggle, pre-dispatch cancellation with automatic `+1` stock restoration, and printable **Tax Invoice** & **Digital Warranty Certificate**.

### 3. 📊 Operations & Warehouse Admin Console
- Real-time KPI summary (`Total Orders`, `Active / In-Transit`, `Completed`, `Gross Revenue`, `Scrap Diverted`, `Low Stock SKUs`).
- New-order notification banner, single-job **Assign Technician** modal (locking busy technicians), and **Live Order Monitor** modal (stepper, audit log, and `tel:` Call Technician button).
- **Warehouse Inventory CRUD**: `+ Add Battery`, `Edit` SKU modal, `+5 Restock`, and low-stock amber alerts (`<= 5` units).
- **Field Technicians Management**: View all registered technicians (`TECH-XXX`), availability status, and `+ Create Technician ID` modal.

### 4. 👷 Field Technician Mobile Portal
- Step-gated job workflow: **Start Journey** (`Dispatched`, auto-launching Google Maps Directions to the customer's pinned coordinates) ➔ **Mark Arrived** (`Delivered`) ➔ **Certify Installation** (`Completed`).
- **Hardware Verification**: Multimeter resting voltage diagnostics (`12.55V–12.85V` Optimal) and `html5-qrcode` barcode/QR scanner (live rear camera, photo upload, or manual entry) + physical scrap grading.

---

## 📂 Project Structure

```text
final project/
├── package.json                      # Node configuration & scripts
├── server.js                         # Express REST API + Auth & RBAC (Port 3001)
├── database/
│   └── db.js                         # SQLite (node:sqlite) schema, seeding & crypto auth
├── public/
│   ├── index.html                    # Multi-role PWA interface (Customer, Tech, Admin)
│   ├── login.html                    # Animated Firebase + Demo authentication page
│   ├── style.css                     # Minimal light theme styling
│   ├── app.js                        # Frontend business logic, maps & barcode scanner
│   ├── manifest.json                 # PWA manifest
│   └── icon.svg                      # App icon
├── docs/
│   └── PROTOTYPE_2_SPECIFICATION.md  # Detailed functional specification
└── README.md
```
