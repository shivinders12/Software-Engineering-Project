# 🔋 Battify — Prototype 2 (75% Evaluation Milestone)

> **Course**: UCS503P — Software Engineering Lab  
> **Institution**: Thapar Institute of Engineering and Technology (TIET), Patiala  
> **Platform**: On-Demand Battery Delivery, Installation & Buyback Platform  
> **Team**: Vyomesh Joshi, Sarika Garg, Shivinder Singh, Yatish Goyal  

---

## 🚀 Quick Start (One-Command Setup)

To launch Prototype 2:

1. Open your terminal inside the `prototype 2` folder:
   ```bash
   cd "d:/SEM 5/SE Project/prototype 2"
   ```

2. Start the server (runs independently on port **3001** to avoid conflict with Prototype 1):
   ```bash
   npm start
   ```

3. Open your browser:
   👉 **http://localhost:3001**

---

## 🎯 What is New in Prototype 2?

Prototype 2 expands the foundational vertical slice into a **multi-role, operational field platform** with authenticated personas, on-site technician validation, and dynamic product wizards:

### 1. 🛡️ Authentication & Role-Based Access Control (RBAC) (FR1)
- **Role Differentiation**: Supports `Customer`, `Field Technician`, and `Operations Admin`.
- **Crypto-Hashed Passwords**: Salted and hashed credentials via `node:crypto` (`scryptSync`).
- **1-Click Evaluator Persona Switcher**: Top-right user pill opens a one-click switcher to toggle immediately between **Aman Sharma (Customer)**, **Vikram Singh (Technician)**, and **Aditi Verma (Admin)** without tedious re-logging.

### 2. 👷 Dedicated Field Technician Mobile Portal (FR5, FR7)
- **Assigned Job Queue**: View assigned customer dispatches with delivery addresses and urgent time slots.
- **Trip Lifecycle Controls**: Advance order status from `Assigned` ➔ `Dispatched (Start Trip)` ➔ `Delivered (Arrived at Customer)`.
- **On-Site Installation Certification (FR7)**:
  - **Multimeter Resting Voltage Input**: Tests resting voltage ($12.6\text{V} - 12.8\text{V}$) with live diagnostic indicator (Optimal, Low Charge Alert, Overcharge Alternator Warning, Defective Cell Alert).
  - **Serial Number Barcode Capture**: Mandates manufacturer barcode entry to register the warranty.
  - **Physical Scrap Battery Inspection**: On-site weight and condition grading (Grade A/B/C) to confirm final scrap rebate.
  - **Sign-off**: Certifies physical installation, updating order to `Completed`.

### 3. 🔍 Smart Discovery Tools & Calculators (FR2)
- **Step-by-Step Vehicle Battery Finder**:
  - Cascades: `Category` ➔ `Manufacturer Make` (Maruti, Hyundai, Tata, Mahindra, Swaraj, etc.) ➔ `Model` (Swift, Creta, Thar, 744 FE).
  - Displays OEM casing code and typical Ah rating with a 1-click button to filter the catalog.
- **Home Inverter Load & Backup Sizing Calculator**:
  - Sliders for Ceiling Fans, LED Bulbs, TV, and Fridge + desired backup hours.
  - Computes connected wattage, inverter VA sizing, required battery capacity (Ah), and recommends the exact tubular battery model.
- **Scrap Buyback Valuation Engine**:
  - Real-time scrap math calculation at ₹85/kg benchmark based on category and condition multiplier.

### 4. 🔄 Real-Time State Synchronization (FR6)
- Customer order tracker polls live status transitions. When the Field Technician clicks `Start Trip` or records the voltage, the customer's 7-step FSM stepper automatically updates in real time!

### 5. 📊 Operations & Warehouse Admin Console (FR4, FR9)
- Real-time KPI summary (Total Orders, Active In-Transit, Completed, Revenue, Scrap Diverted).
- Unified dispatch table with manual 1-click status advancement.
- Warehouse stock matrix with 1-click inventory replenishment (`+ Restock 5 units`).

---

## 📂 Project Structure

```text
prototype 2/
├── package.json          # Node configuration & scripts
├── server.js             # REST API + Auth & static server (Port 3001)
├── database/
│   ├── db.js             # SQLite schema, users, batteries, orders & crypto auth
│   └── prototype2.db     # Relational database file
├── public/
│   ├── index.html        # Clean, classy multi-role web interface
│   ├── style.css         # Industrial slate/carbon aesthetic (no AI clutter)
│   └── app.js            # Frontend business logic & role switching
├── docs/
│   └── PROTOTYPE_2_SPECIFICATION.md  # Detailed requirements & evaluation guide
└── README.md
```

