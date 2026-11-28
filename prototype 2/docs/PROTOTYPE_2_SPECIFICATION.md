# 📘 Battify Prototype 2 — Technical Specification & Evaluation Guide

> **Course**: UCS503P — Software Engineering Lab  
> **Milestone**: 75% Evaluation (Sprint 2)  
> **Institution**: Thapar Institute of Engineering and Technology (TIET), Patiala  

---

## 1. Traceability to Software Requirements Specification (SRS)

| SRS Requirement | Prototype 1 Baseline | Prototype 2 Delivery | Status |
| :--- | :--- | :--- | :--- |
| **FR1: Authentication & RBAC** | Hardcoded demo switch | Role-based table with salt + `scrypt` hashing & HMAC session tokens. Roles: `customer`, `technician`, `admin`. | ✅ **Completed** |
| **FR2: Vehicle & Inverter Wizards** | Basic static category buttons | Step-by-step vehicle make/model finder + interactive home inverter backup wattage calculator. | ✅ **Completed** |
| **FR3: Order Creation & Scheduling** | Booking modal | Enhanced booking modal with address, slot, and pre-calculated trade-in. | ✅ **Completed** |
| **FR4: Atomic Inventory Locking** | Decrements on submit | Atomic stock check + decrement + admin restock replenishment endpoint. | ✅ **Completed** |
| **FR5: Technician Assignment** | Basic text field | Real relational technician foreign key + assigned jobs queue. | ✅ **Completed** |
| **FR6: Real-Time Order Tracking** | Static progress stepper | Multi-client synchronization: customer tracker live-polls updates performed by technician. | ✅ **Completed** |
| **FR7: On-Site Voltage & Serial Verification** | Not implemented | Dedicated Technician Station with resting voltage validation ($12.6\text{V}-12.8\text{V}$) and serial barcode capture. | ✅ **Completed** |
| **FR8: Scrap Buyback Valuation** | Theoretical calculation | Dual-stage valuation: customer pre-estimate + technician on-site physical grading & lock. | ✅ **Completed** |
| **FR9: Admin & Warehouse Hub** | Basic debug buttons | Executive KPI cards, live dispatch table, and inventory management matrix. | ✅ **Completed** |

---

## 2. Step-by-Step Demonstration Script for Evaluators

1. **Customer Product Discovery**:
   - Open `http://localhost:3001` in the browser.
   - Click the **Step-by-Step Vehicle Battery Finder** tab: select *Passenger Car* ➔ *Maruti Suzuki* ➔ *Swift Petrol*.
   - Note the OEM spec recommendation (`JIS-38B20L`, `35 Ah`) and click **Find Matching Batteries** to filter the catalogue.
   - Switch to the **Home Inverter Calculator**: adjust the sliders (3 Fans, 6 LEDs, 1 TV, 4 hours backup) to see live calculation of connected load (405 W) and recommended battery rating (150 Ah).

2. **Booking & Stock Reservation**:
   - Under the catalogue, choose **Amaron Hi-Life Pro 44B20L** and click **Book Replacement**.
   - Ensure the trade-in old battery checkbox is selected (observe the ₹935 deduction).
   - Click **Confirm & Lock Inventory**. The live **Order Tracker** appears immediately with order status set to `Placed`.

3. **Field Technician Execution (FR7)**:
   - Click the top navigation tab **Field Technician** (or click the user pill in the top-right and choose **Vikram Singh**).
   - In the assigned jobs queue on the left, click the newly placed order.
   - Advance the job through stages:
     - Click **1. Start Trip (Dispatched)**
     - Click **2. Arrived at Customer (Delivered)**
   - Under the **On-Site Installation Certification** station:
     - Enter resting voltage `12.65` V and observe the diagnostic feedback: `Optimal 100% State of Charge`.
     - Enter new serial barcode: `AMR-PRO-2026-9812`.
     - Confirm scrap condition: Grade A.
     - Click **Certify Installation & Sign Off Order**.

4. **Customer Live Sync Verification**:
   - Switch back to the **Customer Portal** tab.
   - Observe that the customer tracker has updated to **Stage 7: Completed**, displaying the verified multimeter resting voltage reading and manufacturer serial number!

5. **Operations Admin & Warehouse Verification**:
   - Switch to the **Operations Admin** tab (or choose **Aditi Verma**).
   - Check the real-time KPIs: Gross Revenue, Active Jobs, and Scrap Diverted (kg).
   - Under the **Warehouse Inventory Matrix**, locate any item with stock $\le 5$ and click **+ Restock 5** to test live stock replenishment.

