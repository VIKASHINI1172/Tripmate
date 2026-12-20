# Tripmate — Smart Group Expense Splitter

Tripmate is a full-stack group travel expense manager and settlement engine built with plain **HTML5, CSS3, Vanilla JavaScript (ES6+)**, **Node.js + Express**, and **MongoDB Atlas (Mongoose)**. Inspired by real group trips across Arunachal Pradesh, it replaces messy spreadsheets with exact integer-paisa accounting, itemized GST restaurant bill splitting, minimized repayment transfers, and scannable UPI QR payment helpers.

---

## Technology Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES6+ modules), Fetch API, Chart.js, Lucide Icons
- **Backend:** Node.js, Express.js REST API, Helmet, CORS, Dotenv, QRCode (`qrcode`)
- **Database:** MongoDB Atlas with Mongoose ODM

---

## Project Structure

```
├── backend/
│   ├── config/db.js                  # MongoDB Atlas connection & health diagnostics
│   ├── models/                       # Mongoose schemas: Trip, Participant, Expense, Settlement
│   ├── controllers/                  # Request validation & orchestration
│   ├── routes/                       # Express REST routers
│   ├── services/
│   │   ├── calculationService.js     # Expense allocation & live balance engine
│   │   └── settlementService.js      # Minimum-transfer cash-flow solver
│   ├── utils/
│   │   ├── paisaMath.js              # Integer paisa math, GST splitting, INR formatting
│   │   ├── tripCode.js               # Unique trip sharing code generator
│   │   └── validators.js             # Input sanitization & validation
│   ├── middleware/                   # DB availability guard & centralized error handler
│   ├── tests/calculationEngine.test.js
│   └── server.js                     # Express entrypoint serving API + frontend
├── frontend/
│   ├── index.html
│   ├── css/                          # style.css, dashboard.css, responsive.css
│   └── js/                           # Modular ES6 client scripts
├── scripts/
│   ├── build.js
│   └── lint.js
├── .env.example
└── package.json
```

---

## Local Installation & Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your MongoDB Atlas connection string:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/tripmate?retryWrites=true&w=majority
   PORT=3000
   NODE_ENV=development
   CORS_ORIGIN=
   ```
3. **Run unit tests (verifies exact paisa math & Arunachal worked example):**
   ```bash
   npm test
   ```
4. **Build & start the server:**
   ```bash
   npm run build
   npm start
   ```
   Open `http://localhost:3000` in your browser.

---

## Environment Variables

| Variable | Required | Description |
| :--- | :--- | :--- |
| `MONGODB_URI` | Yes | MongoDB Atlas SRV connection string for persistent storage |
| `PORT` | No | HTTP server port (defaults to `3000`) |
| `NODE_ENV` | No | `development` or `production` |
| `CORS_ORIGIN` | No | Comma-separated allowed browser origins |

---

## Database Schema (Mongoose)

- **Trips (`Trip`):** `name`, `destination`, `startDate`, `endDate`, `participants` (`ObjectId[]` ref `Participant`), `tripCode` (unique uppercase index), `timestamps`.
- **Participants (`Participant`):** `name`, `upiId` (optional), `tripId` (`ObjectId` ref `Trip`), `timestamps`.
- **Expenses (`Expense`):** `tripId`, `title`, `category`, `amountPaise` (integer), `paidBy`, `participantsInvolved`, `splitMethod` (`equal | subset | itemized`), `itemizedBill` (`items[]`, `subtotalPaise`, `totalGstPaise`, `grandTotalPaise`), `participantShares[]`, `date`, `description`, `timestamps`.
- **Settlements (`Settlement`):** `tripId`, `sender`, `receiver`, `originalAmountPaise`, `amountPaidPaise`, `remainingAmountPaise`, `status` (`pending | partial | completed`), `paymentDate`, `transactions[]` (`amountPaise`, `paidAt`, `method`, `note`), `timestamps`.

---

## REST API Endpoints

### Health & Utilities
- `GET /api/health` — Server and MongoDB Atlas connection status
- `POST /api/utils/upi-qr` — Generates `upi://pay?...` URI and QR PNG data URL

### Trips
- `POST /api/trips` — Create a new trip (with optional initial participants)
- `POST /api/trips/sample-arunachal` — Populate the Arunachal Pradesh reference worked example
- `GET /api/trips` — List trips (optional `?code=TM-XXXX` filter)
- `GET /api/trips/code/:code` — Lookup trip by sharing code
- `GET /api/trips/:id` — Get trip details
- `PUT /api/trips/:id` — Update trip details
- `DELETE /api/trips/:id` — Delete trip and cascade participants, expenses, and settlements

### Participants
- `POST /api/trips/:id/participants` — Add participant
- `GET /api/trips/:id/participants` — List trip participants
- `PATCH /api/participants/:id` — Update name or UPI ID
- `DELETE /api/participants/:id` — Remove participant (blocked with `409` if referenced in expenses or recorded payments)

### Expenses
- `POST /api/trips/:id/expenses` — Create equal, subset, or itemized GST expense
- `GET /api/trips/:id/expenses` — List/filter expenses (`q`, `category`, `participantId`, `startDate`, `endDate`)
- `GET /api/expenses/:id` — Get single expense
- `PUT /api/expenses/:id` — Edit expense and recalculate settlements
- `DELETE /api/expenses/:id` — Delete expense and recalculate settlements

### Balances & Settlements
- `GET /api/trips/:id/balances` — Live participant balances, category breakdown, and daily spend series
- `GET /api/trips/:id/settlements` — Sync and list pending, partial, and completed settlements
- `POST /api/trips/:id/settlements` — Sync plan or record a direct repayment
- `PATCH /api/settlements/:id/pay` — Record a full or partial repayment
- `GET /api/trips/:id/settlement-history` — Chronological repayment transaction log

---

## Core Financial Logic

### 1. Exact Paisa Mathematics
Every monetary amount is converted to **integer paise** (`1 INR = 100 paise`) before calculation. When dividing `totalPaise` among `N` participants:
- Base share: `Math.floor(totalPaise / N)`
- Remainder: `totalPaise % N`
- Deterministic distribution: the first `remainder` participants in canonical trip order receive `+1` paisa. For example, `₹100` (`10000` paise) split across 3 friends yields `₹33.34`, `₹33.33`, `₹33.33` — summing to `₹100.00` with zero rounding drift.

### 2. Expense-Splitting & Net Balance Formula
- **Equal / Subset Split:** Total expense paise is split across selected `participantsInvolved`. Unselected participants have `0` share.
- **Net Balance:**
  $$\text{Expense Net Balance} = \text{Total Paid Upfront} - \text{Actual Expense Share}$$
  $$\text{Live Net Balance} = \text{Expense Net Balance} + \text{Repayments Sent} - \text{Repayments Received}$$
  - Positive balance: participant should receive money.
  - Negative balance: participant owes money.
  - Zero balance: settled.

### 3. Itemized Restaurant GST Calculation Logic
For each menu item with `basePricePaise` and `gstRate`:
1. `gstPaise = Math.round((basePricePaise * gstRate) / 100)`
2. `itemTotalPaise = basePricePaise + gstPaise`
3. `itemTotalPaise` is divided only among the participants assigned to that item using exact paisa remainder distribution, and proportional GST is allocated per participant so `baseShare + gstShare === totalShare` and `sum(items) === grandTotalPaise`.

### 4. Minimum-Transfer Settlement Algorithm
1. Exclude zero-balance participants; split remaining participants into creditors (`net > 0`) and debtors (`net < 0`).
2. **Exact-Match Pass:** Pair any debtor and creditor whose magnitudes match identically in 1 transfer.
3. **Greedy Largest-First Matching:** Repeatedly match the largest remaining debtor with the largest remaining creditor for `min(debt, credit)` until all balances reach zero (`O(N log N)` time, producing at most `N - 1` acyclic transfers with exact debt conservation). *(Note: Greedy + exact-pair matching minimizes transfers for standard group balances without claiming NP-hard global subset-sum optimality for arbitrary inputs.)*

---

## Edge Cases Handled

- **Odd rupee splits** (`₹100 / 3` -> `₹33.34, ₹33.33, ₹33.33`)
- **Single-participant / empty trips** and zero-balance participants excluded from transfers
- **Subset splits** where non-participating travellers owe ₹0
- **Mixed GST rates** (`0%`, `5%`, `18%`, custom %) on the same bill
- **Partial & full repayments** updating remaining balances and settlement rows dynamically
- **Expense edits and deletions** preserving completed repayment history while recalculating remaining pending transfers
- **Database unavailability (`503`)** surfaced explicitly in the UI without faking persistence

---

## Deployment Guide

- **Monolithic Full-Stack (Render / Railway):** Push to GitHub, connect the repo, set `MONGODB_URI` and `PORT=3000` (or platform port) in environment variables, set Build Command `npm install && npm run build`, Start Command `npm start`.
- **Split Hosting (Netlify/Vercel Frontend + Render Backend):** Deploy `backend/` as a Node web service with `CORS_ORIGIN=https://your-frontend-domain.com`, and deploy `frontend/` as a static site (updating API base URL in `frontend/js/api.js` if hosted on a separate origin).
