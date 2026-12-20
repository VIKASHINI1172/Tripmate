# TripMate – Trip Expense Splitter

A full-stack group travel expense manager built with **Node.js, Express, MongoDB Atlas (Mongoose)**, and a modular **HTML5, CSS3, and Vanilla JavaScript (ES Modules)** frontend. TripMate tracks shared trips, calculates exact splits in **integer paise** (eliminating floating-point rounding drift), handles **itemized restaurant GST bills**, generates **UPI payment QR codes**, and simplifies group debts into the fewest possible transfers.

---

## Table of Contents

1. [Problem Statement](#problem-statement)
2. [Key Features](#key-features)
3. [Technology Stack](#technology-stack)
4. [Project Architecture & Folder Structure](#project-architecture--folder-structure)
5. [Database Structure & Collections](#database-structure--collections)
6. [Expense Splitting Formula & Calculation Logic](#expense-splitting-formula--calculation-logic)
7. [API Overview](#api-overview)
8. [Environment Variables](#environment-variables)
9. [Local Installation & Setup](#local-installation--setup)
10. [Running Locally & Available Commands](#running-locally--available-commands)
11. [Deployment (Node.js & Vercel)](#deployment-nodejs--vercel)
12. [Security Considerations](#security-considerations)
13. [Future Improvements](#future-improvements)

---

## Problem Statement

Coordinating shared finances on a group trip quickly becomes messy:

- One person pays for a shared cab, another covers snacks, and a third settles a hotel booking.
- Restaurant bills contain **individual dishes** with **per-item GST**, making naive equal division unfair to people who ordered less.
- Using standard floating-point math (`0.1 + 0.2 !== 0.3`) causes totals to drift by a few paise across edits and repayments.
- Without transfer simplification, groups end up making circular payments back and forth instead of settling cleanly.

**TripMate** solves this by persisting every expense, share, repayment, invitation, and notification in MongoDB Atlas while running deterministic **integer-paise arithmetic** on the backend and minimizing repayment transfers across the group.

---

## Key Features

### User Authentication & Account Management
- Account registration, sign-in, and sign-out backed by **bcrypt** password hashing and **HMAC-SHA256** signed `HttpOnly` cookie sessions.
- Automatic unique **Account ID** generation for every user (`USR-XXXXXX`, distinct from Trip Codes) with one-click copy on the `/account` page.
- Editable display name, optional UPI ID (synced across associated trips), and persistent **Light / Dark mode** preference.
- Unified public pages for **FAQ** (`/faq`), **Feedback** (`/feedback`), **Privacy Policy** (`/privacy`), and **Terms of Service** (`/terms`).

### Creating & Joining Trips Using Trip Codes
- Create trips with name, destination, start/end dates, currency (default `INR`), and optional cover image.
- Each trip receives a unique, readable **Trip Code** (`TM-XXXXXX`, e.g., `TM-7K4P2M`).
- Collapsible **Join a Trip** flow on the homepage: clicking **Join a Trip** (hero or footer) reveals and focuses the Trip Code input to open an existing trip with the **Open Trip** action.
- Includes a one-click sample loader (`POST /api/trips/sample-arunachal`) showcasing the Arunachal Pradesh worked example.
- Trip status (`upcoming`, `ongoing`, `completed`) is derived dynamically from trip dates.

### Adding Participants
- Add friends manually as trip participants **even if they do not have a TripMate account**, with an optional UPI ID.
- Edit or remove participants (with backend safeguards protecting financial consistency).
- Link registered users automatically as official trip participants when they join via Trip Code or accept an invitation.

### Equal, Subset & Itemized GST Expense Splitting
- **Equal Split (`equal`)**: Divides an expense evenly across all trip participants.
- **Subset Split (`subset`)**: Divides an expense evenly only among the selected subset of participants (e.g., only the friends who rode in a cab).
- **Itemized Bill Split (`itemized`)**: Supports line-by-line bills (such as restaurant receipts) where each item has its own base price, GST percentage (`0%–100%`), and assigned diners. Base price and GST are split strictly among the assigned participants down to the exact paisa.
- Supported expense categories: `Food and restaurants`, `Transportation`, `Accommodation`, `Shopping`, `Activities`, `Groceries`, and `Miscellaneous`.

> **Implementation note:** The backend split engine currently supports `equal`, `subset`, and `itemized` modes (not arbitrary manual rupee or percentage weights per participant).

### Expense Tracking, Timeline & Balance Dashboard
- **Overall Dashboard** (`/dashboard`): Combined KPIs across all your trips (Total Expenditure, Paid by You, Your Actual Share, Total to Receive, Total to Pay), category spending chart, trip summary table, pending settlements, and recent activity.
- **Trip Dashboard** (`/trips/:id`): Dedicated workspace with category breakdown charts, search and multi-filter expense ledger (category, participant, date range), interactive chronological **Trip Timeline** grouped by date, and live **Activity Log** with pagination.
- **Analytics**: Interactive **Chart.js** visualizations for category distribution, daily spending over time, paid-upfront vs. actual share per participant, and settled vs. pending amounts.

### Settlements, Partial Repayments & UPI Payments
- Calculates minimum-transfer repayments using an exact-match pre-pass followed by greedy largest-debtor to largest-creditor matching.
- Records **full or partial repayments** (`upi`, `cash`, `bank`, or `other`) with optional notes, timestamps, and full repayment history.
- Live **NPCI UPI Payment QR Code** generation (`POST /api/utils/upi-qr`) formatted as `upi://pay?pa=...&pn=...&am=...&cu=INR&tn=...` rendered as a PNG Data URL.
- Tracks payment reminder counts and timestamps.

### In-App Notifications & Trip Invitations
- Look up registered users by their unique **Account ID** (`USR-XXXXXX`) and send trip invitations from inside a trip.
- Manage incoming invitations (**Accept** / **Decline**) and outgoing invitations (**Cancel**) with a unique partial index preventing duplicate pending invites for the same trip and user.
- Accepting an invitation automatically adds the user to the trip as a member and participant.
- Persistent MongoDB-backed notification inbox with unread badge counts covering trip invites, invitation responses, expense changes, settlement payments, reminders, and feedback status updates.

### Feedback Submission & Status Update Notifications
- Authenticated users can submit categorized feedback (`Bug Report`, `Feature Suggestion`, `General Feedback`, `Other`) from `/feedback`.
- Feedback always enters with status `New` and links to the authenticated submitter's account.
- Whenever an admin changes a feedback item's status (`New`, `Under Review`, or `Resolved`), the backend creates a persistent notification for the **original submitter only** (skipping duplicates when the status has not changed and skipping records without an associated account).
- Clicking that notification opens an ownership-scoped status detail modal showing the submission's subject, category, current status, timestamps, and message.

### Separate Role-Protected Admin Dashboard (`/admin`)
- Isolated admin interface with **zero links** from normal user-facing pages, footer, or navigation.
- Admin account provisioning driven by backend environment variables (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`) with bcrypt hashing.
- Forest Green sidebar navigation across 8 live MongoDB-powered sections:
  - **Overview**: 6 platform KPI cards, 4 recent-records cards (Users, Trips, Expenses, Feedback), and combined platform activity feed.
  - **Users**: Search, status filter (`active` / `disabled`), pagination, profile detail modal with associated trips, and account **Disable / Reactivate** controls (with confirmation, preventing self-disable or disabling other admins).
  - **Trips** *(read-only)*: Search by name, destination, or Trip Code; status filter; read-only detail modal showing participants, recorded expenses, and settlement summary.
  - **Expenses** *(read-only)*: Search and filter by trip, category, and date range; read-only detail modal including participant shares and itemized GST breakdown.
  - **Feedback**: Search, category/status filters, full message viewer, and persistent status workflow (`New` → `Under Review` → `Resolved`).
  - **Analytics**: Date-range selector (`30d`, `90d`, `12m`, `all`) with 6 Chart.js charts (user registrations, trips created, expenses/expenditure over time, top destinations, expense category distribution, and feedback category distribution).
  - **Activity Logs**: Paginated chronological feed combining `AdminAuditLog` entries with platform events (registrations, trips created, feedback submitted).
  - **Settings**: Update admin display name, change admin password (bcrypt-hashed), and log out.

---

## Technology Stack

### Actual Runtime Stack
| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (ES Modules) | SPA UI routed via History API (`frontend/`) |
| **Charts & Icons** | Chart.js (`chart.js`), Lucide (`lucide`) | Analytics visualizations and crisp UI icons served locally from `node_modules` / `frontend/vendor` |
| **Backend** | Node.js, Express (`express`) | REST API server, middleware pipeline, and static frontend hosting (`backend/server.js`) |
| **Database** | MongoDB Atlas via Mongoose (`mongoose`) | Pooled singleton connection, schema validation, and indexed collections |
| **Auth & Security** | `bcryptjs`, Node `crypto` (HMAC-SHA256), `helmet`, `cors`, `cookie-parser` | Password hashing, signed `HttpOnly` cookie sessions, HTTP security headers, and CORS enforcement |
| **Utilities** | `qrcode`, `dotenv` | Server-side UPI payment QR code generation and `.env` loading |
| **Testing & Tooling** | Node.js built-in test runner (`node --test`), `node --check` | Unit tests (`npm test`), module syntax lint (`npm run lint`), and asset verification (`npm run build`) |

> **Note on `package.json`:** The manifest also retains starter-template packages (`react`, `react-dom`, `vite`, `@tailwindcss/vite`, `tailwindcss`, `motion`, `@google/genai`, `tsx`, `typescript`), but the active TripMate application runs exclusively on **Express (`backend/server.js`) + HTML/CSS/Vanilla JS (`frontend/`)**.

---

## Project Architecture & Folder Structure

TripMate follows a clean MVC-style separation on the backend and a modular ES-module SPA on the frontend:

```text
.
├── backend/
│   ├── config/
│   │   └── db.js                  # Pooled singleton Mongoose connection & sanitized error diagnostics
│   ├── controllers/               # Request validation, orchestration, and response serialization
│   │   ├── activityController.js
│   │   ├── adminController.js     # Admin auth, feedback list/detail/status + submitter notifications
│   │   ├── adminPanelController.js# Overview, users, trips, expenses, analytics, audit logs, settings
│   │   ├── authController.js
│   │   ├── expenseController.js
│   │   ├── feedbackController.js  # Submit feedback + ownership-scoped GET /api/feedback/:id
│   │   ├── invitationController.js
│   │   ├── notificationController.js
│   │   ├── participantController.js
│   │   ├── settlementController.js
│   │   ├── tripController.js
│   │   └── utilController.js      # /api/health and /api/utils/upi-qr
│   ├── middleware/
│   │   ├── authMiddleware.js      # requireAuth (with live isActive check), assertTripAccess, requireAdmin
│   │   ├── dbGuard.js             # Returns 503 cleanly when MongoDB is disconnected
│   │   └── errorHandler.js
│   ├── models/                    # 10 Mongoose schemas & indexes
│   │   ├── Activity.js
│   │   ├── AdminAuditLog.js
│   │   ├── Expense.js
│   │   ├── Feedback.js
│   │   ├── Invitation.js
│   │   ├── Notification.js
│   │   ├── Participant.js
│   │   ├── Settlement.js
│   │   ├── Trip.js
│   │   └── User.js
│   ├── routes/                    # Express route definitions mounted under /api/*
│   │   ├── adminRoutes.js
│   │   ├── authRoutes.js
│   │   ├── expenseRoutes.js
│   │   ├── feedbackRoutes.js
│   │   ├── invitationRoutes.js
│   │   ├── notificationRoutes.js
│   │   ├── participantRoutes.js
│   │   ├── settlementRoutes.js
│   │   ├── tripRoutes.js
│   │   └── utilRoutes.js
│   ├── services/
│   │   ├── calculationService.js  # Expense allocation & live trip balance aggregation
│   │   └── settlementService.js   # Exact-match + greedy minimum-transfer algorithm
│   ├── tests/
│   │   ├── atlasIntegration.js
│   │   ├── auth.test.js           # bcrypt & HMAC token unit tests
│   │   └── calculationEngine.test.js # Exact paise, GST, Arunachal reference, partial repayment tests
│   ├── utils/
│   │   ├── accountId.js           # Unique USR-XXXXXX generator & backfill
│   │   ├── activityLogger.js
│   │   ├── adminAudit.js          # Non-blocking AdminAuditLog writer
│   │   ├── adminProvision.js      # Env-driven admin account creation/sync
│   │   ├── auth.js                # bcrypt hashing, HMAC-SHA256 tokens, cookie helpers
│   │   ├── notifier.js
│   │   ├── paisaMath.js           # Integer-paise conversion, splitting, and GST helpers
│   │   ├── tripCode.js            # Unique TM-XXXXXX generator
│   │   └── validators.js          # NoSQL-safe string sanitization, categories, split methods, UPI check
│   └── server.js                  # Express entry point, middleware, API mounts, static & SPA fallback
├── frontend/
│   ├── css/
│   │   ├── style.css              # Core design system (Forest Green × Tangerine), landing, auth, admin
│   │   ├── dashboard.css          # Workspace sidebar, KPI cards, charts, tables, modals
│   │   └── responsive.css         # Tablet/mobile layouts and collapsible drawers
│   ├── js/
│   │   ├── admin.js               # Isolated /admin shell (login, access denied, sidebar console)
│   │   ├── adminViews.js          # Modular renderers for all 8 admin sections & Chart.js charts
│   │   ├── analytics.js           # Trip-level Chart.js visualizations
│   │   ├── api.js                 # Fetch wrapper with credentials, AJAX header, and error mapping
│   │   ├── app.js                 # Client router, session restore, homepage carousel, overall dashboard
│   │   ├── calculations.js        # Client formatting & deterministic split preview helpers
│   │   ├── contentPages.js        # FAQ, Feedback, Privacy Policy, and Terms views
│   │   ├── expenses.js            # Expense CRUD modal & filtered ledger
│   │   ├── invitations.js         # Account ID lookup, invites, notifications & feedback detail modal
│   │   ├── itemized-bill.js       # Line-item GST bill builder
│   │   ├── participants.js        # Trip participants management
│   │   ├── settlements.js         # Minimum-transfer settlements, repayments, UPI QR modal, reminders
│   │   ├── theme.js               # Light/Dark mode manager
│   │   ├── timeline.js            # Chronological date-grouped Trip Timeline
│   │   └── trips.js               # Trip cards, create/join modals, people & settings view
│   ├── vendor/                    # Browser bundles copied during build
│   └── index.html                 # Public shell, workspace shell, and isolated #admin-shell
├── scripts/
│   ├── build.js                   # Verifies required files & copies local images/vendor bundles
│   ├── lint.js                    # Runs `node --check` on backend, frontend/js, and scripts JS files
│   └── provision-admin.js         # CLI script to provision/verify admin account from env vars
├── .env.example
└── package.json
```

---

## Database Structure & Collections

All monetary fields are persisted as **integer paise** (`1 INR = 100 paise`). Default database name is `tripmate` (configurable via `MONGODB_DB_NAME`).

| Collection (Model) | Key Fields | Purpose & Notable Indexes |
| :--- | :--- | :--- |
| `users` (`User`) | `name`, `email` (unique), `passwordHash`/`Salt`/`Algo` (`select: false`), `upiId`, `themePreference`, `accountId` (unique sparse `USR-XXXXXX`), `role` (`user` \| `admin`), `isActive`, `disabledAt` | User & admin accounts, preferences, and RBAC status enforcement |
| `trips` (`Trip`) | `name`, `destination`, `startDate`, `endDate`, `currency`, `coverImage`, `tripCode` (unique `TM-XXXXXX`), `createdBy`, `members[]`, `participants[]` | Trip metadata, sharing codes, ownership, and collaborator membership |
| `participants` (`Participant`) | `name`, `upiId`, `tripId`, `userId` (optional) | People inside a trip (supports both registered accounts and non-account friends); indexed `{ tripId, name }` |
| `expenses` (`Expense`) | `tripId`, `title`, `category`, `amountPaise`, `paidBy`, `participantsInvolved[]`, `splitMethod`, `itemizedBill` (`items[]`, `subtotalPaise`, `totalGstPaise`, `grandTotalPaise`), `participantShares[]`, `date`, `description` | Persisted bills and pre-computed per-participant shares; indexed `{ tripId, date: -1 }` |
| `settlements` (`Settlement`) | `tripId`, `sender`, `receiver`, `originalAmountPaise`, `amountPaidPaise`, `remainingAmountPaise`, `status` (`pending` \| `partial` \| `completed`), `paymentDate`, `transactions[]`, `reminderCount`, `lastReminderSentAt` | Tracks minimum-transfer settlement records, partial repayments, and reminders; indexed `{ tripId, status }` |
| `invitations` (`Invitation`) | `tripId`, `inviterId`, `inviteeId`, `inviteeAccountId`, `status` (`pending` \| `accepted` \| `declined` \| `cancelled`), `respondedAt` | Account ID trip invitations with unique partial index on `{ tripId, inviteeId }` where `status: 'pending'` |
| `notifications` (`Notification`) | `recipientId`, `actorId`, `actorName`, `tripId`, `invitationId`, `feedbackId`, `type`, `title`, `message`, `isRead` | Persistent in-app notifications; indexed `{ recipientId, createdAt: -1 }` and `{ recipientId, isRead }` |
| `feedbacks` (`Feedback`) | `userId`, `submittedByName`, `submittedByAccountId`, `category`, `subject`, `description`, `status` (`New` \| `Under Review` \| `Resolved`) | User feedback submissions and review status; indexed `{ status, category, createdAt: -1 }` |
| `activities` (`Activity`) | `tripId`, `actorUserId`, `actorName`, `action`, `message`, `amountPaise`, `meta` | Per-trip chronological audit feed; indexed `{ tripId, createdAt: -1 }` |
| `adminauditlogs` (`AdminAuditLog`) | `adminId`, `adminName`, `adminEmail`, `action`, `targetType`, `targetId`, `targetLabel`, `details` | Platform-wide audit trail for administrator logins, status changes, and profile updates; indexed `{ createdAt: -1 }` |

---

## Expense Splitting Formula & Calculation Logic

All calculations live in `backend/utils/paisaMath.js`, `backend/services/calculationService.js`, and `backend/services/settlementService.js`.

### 1. Integer-Paisa Representation
Rupee inputs (numbers or strings such as `"1110.50"`) are converted directly into integer paise (`1 INR = 100 paise`) to prevent IEEE-754 floating-point drift.

### 2. Equal & Subset Splits (Deterministic Remainder Distribution)
Given an expense of $T$ paise split across $N$ participants (ordered canonically by trip participant order):

$$\text{baseShare} = \left\lfloor \frac{T}{N} \right\rfloor, \qquad \text{remainder} = T \bmod N$$

The first `remainder` participants receive $\text{baseShare} + 1$ paisa, and the remaining participants receive $\text{baseShare}$.

- **Guarantee:** $\sum \text{shares} = T$ exactly (zero paise created or lost).
- **Example:** `₹100` (`10000` paise) across 3 friends → `[3334, 3333, 3333]` (`₹33.34`, `₹33.33`, `₹33.33`).

### 3. Itemized GST Bill Split
For each line item with integer base price $B$ paise, GST percentage $r \in [0, 100]$, and assigned participants $S$:

1. Item GST (half-up integer rounding):
   $$G = \text{round}\!\left(\frac{B \times r}{100}\right)$$
2. Item total:
   $$I = B + G$$
3. Split $I$ equally across $S$ using deterministic remainder distribution (`totalShares[p]`).
4. Allocate proportional GST per diner:
   $$\text{gstShare}[p] = \left\lfloor \frac{\text{totalShares}[p] \times G}{I} \right\rfloor$$
   Distribute any 1-paisa rounding difference deterministically so $\sum \text{gstShare}[p] = G$.
5. Compute each diner's base share:
   $$\text{baseShare}[p] = \text{totalShares}[p] - \text{gstShare}[p]$$

- **Guarantees:** For every item, `sum(totalShares) === itemTotalPaise`, `sum(gstShares) === gstPaise`, and `baseShare + gstShare === totalShare` for each participant.

### 4. Live Net Balance Formula
For every participant in a trip:

$$\text{Expense Net Balance} = \text{Total Paid} - \text{Actual Expense Share}$$

$$\text{Live Net Balance} = \text{Expense Net Balance} + \text{Repayments Sent} - \text{Repayments Received}$$

- **Positive (`> 0`)**: Participant should receive money (creditor).
- **Negative (`< 0`)**: Participant owes money (debtor).
- **Zero (`= 0`)**: Participant is settled.

### 5. Minimum-Transfer Settlement Algorithm
Complexity: $O(N \log N)$ with at most $N - 1$ acyclic direct transfers (zero circular payments, exact paisa conservation):

1. Exclude participants with `netBalancePaise === 0`.
2. **Exact-Match Pass**: Pair any debtor owing the exact amount a creditor is owed to eliminate avoidable multi-party transfers immediately.
3. **Greedy Largest-First Matching**: Repeatedly match the largest remaining debtor with the largest remaining creditor for `min(largestDebt, largestCredit)` until all balances reach zero.

---

## API Overview

All database-backed routes return `503` cleanly via `requireDatabase` when MongoDB Atlas is unavailable. Protected routes require a valid session cookie (`tripmate_session`) or `Authorization: Bearer <token>`.

| Group | Base Path | Key Endpoints |
| :--- | :--- | :--- |
| **Health & Utils** | `/api` | `GET /health`, `POST /utils/upi-qr` |
| **Auth** | `/api/auth` | `POST /register`, `POST /login`, `POST /logout`, `GET /me`, `PATCH /profile` |
| **Trips** | `/api/trips` | `GET /`, `POST /`, `POST /sample-arunachal`, `GET /code/:code`, `GET /:id`, `PUT /:id`, `DELETE /:id` |
| **Trip Sub-resources** | `/api/trips/:id` | `POST/GET /participants`, `POST/GET /expenses`, `GET /balances`, `GET/POST /settlements`, `GET /settlement-history`, `GET /activities`, `POST/GET /invitations` |
| **Participants** | `/api/participants` | `PATCH /:id`, `DELETE /:id` |
| **Expenses** | `/api/expenses` | `GET /:id`, `PUT /:id`, `DELETE /:id` |
| **Settlements** | `/api/settlements` | `PATCH /:id/pay`, `POST /:id/reminder` |
| **Invitations** | `/api/invitations` | `GET /lookup`, `GET /incoming`, `POST /:id/accept`, `POST /:id/decline`, `POST /:id/cancel` |
| **Notifications** | `/api/notifications` | `GET /`, `PATCH /read-all`, `PATCH /:id/read` |
| **Feedback** | `/api/feedback` | `POST /`, `GET /:id` *(owner-only)* |
| **Admin** | `/api/admin` | `POST /login`, `POST /logout`, `GET /me`, `PATCH /profile`, `PATCH /password`, `GET /overview`, `GET /users`, `GET /users/:id`, `PATCH /users/:id/status`, `GET /trips`, `GET /trips/:id`, `GET /expenses`, `GET /expenses/:id`, `GET /feedback`, `GET /feedback/:id`, `PATCH /feedback/:id/status`, `GET /analytics`, `GET /activity-logs` |

---

## Environment Variables

Create a `.env` file in the project root (copy from `.env.example`). Never commit `.env` or real credentials to Git.

| Variable | Required | Description |
| :--- | :---: | :--- |
| `MONGODB_URI` | **Yes** | MongoDB Atlas connection string (`mongodb+srv://...` or `mongodb://...`). Read strictly on the server. |
| `MONGODB_DB_NAME` | No | Optional database name override (defaults to `tripmate`). |
| `PORT` | No | HTTP server port (defaults to `3000`). |
| `NODE_ENV` | No | Runtime mode (`development` or `production`). |
| `CORS_ORIGIN` | No | Comma-separated list of allowed frontend origins when hosting cross-origin. Leave empty for same-origin/local dev. |
| `APP_URL` | No | Hosted application URL allowed by CORS alongside `CORS_ORIGIN`. |
| `SESSION_SECRET` | Recommended in production | Secret key used to sign HMAC-SHA256 session tokens. If omitted, a random per-process fallback secret is generated at startup (meaning active sessions reset on server restart). |
| `ADMIN_EMAIL` | For `/admin` | Email address used to provision/sync the administrator account in MongoDB. |
| `ADMIN_PASSWORD` | For `/admin` | Password hashed with bcrypt when provisioning the administrator account. |
| `ADMIN_NAME` | No | Display name for the provisioned admin account (defaults to `TripMate Admin`). |
| `GEMINI_API_KEY` | No | Present in `.env.example` from the workspace template; unused by current TripMate features. |

---

## Local Installation & Setup

### Prerequisites
- **Node.js** 18+ (uses built-in `node:crypto`, `node --test`, and `node --check`)
- **npm**
- A **MongoDB Atlas** cluster (or local MongoDB instance) with your IP allowed under *Security → Network Access*

### Steps

1. **Clone the repository**
   ```bash
   git clone <your-repository-url>
   cd <repository-folder>
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` and set `MONGODB_URI` (and optionally `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`).

4. **Verify assets & build check**
   ```bash
   npm run build
   ```

5. *(Optional)* **Manually provision or verify the admin account**
   The server automatically runs admin provisioning on startup when connected to MongoDB and `ADMIN_EMAIL` / `ADMIN_PASSWORD` are set. You can also trigger it standalone:
   ```bash
   node scripts/provision-admin.js
   ```

---

## Running Locally & Available Commands

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Express backend and serves the frontend on `http://localhost:3000` (`node backend/server.js`). |
| `npm start` | Same as `dev`; runs the production Express server (`node backend/server.js`). |
| `npm run build` | Verifies required backend/frontend files and copies local images and `chart.js`/`lucide` browser bundles into `frontend/vendor/`. |
| `npm run lint` | Runs `node --check` across all JavaScript modules in `backend/`, `frontend/js/`, and `scripts/`. |
| `npm test` | Runs unit tests for bcrypt/HMAC auth (`backend/tests/auth.test.js`) and exact-paise/GST/settlement math (`backend/tests/calculationEngine.test.js`). |

Once running, verify database connectivity at:
```text
http://localhost:3000/api/health
```

---

## Deployment (Node.js & Vercel)

### Option A: Persistent Node.js Host (Recommended)
Because TripMate runs as a single Express server (`backend/server.js`) that pools a singleton Mongoose connection and serves `frontend/` with History API fallback, it deploys directly with zero code changes to Node.js hosts such as **Render**, **Railway**, **Fly.io**, or a VPS:

- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Environment Variables:** Configure `MONGODB_URI`, `MONGODB_DB_NAME`, `SESSION_SECRET`, `NODE_ENV=production`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_NAME`.
- **Atlas Network Access:** Allow the host's outbound IP(s) in MongoDB Atlas.

### Option B: Vercel Adaptation Notes
The repository does **not** currently include a `vercel.json` or serverless API wrapper (`api/index.js`), because `backend/server.js` invokes `app.listen(PORT, ...)` directly. To deploy on Vercel:

1. Export the Express `app` from a serverless entry point (e.g., `api/index.js`) without calling `app.listen()` in serverless mode, ensuring `await connectDatabase()` reuses the cached connection promise across warm invocations.
2. Add a `vercel.json` that routes `/api/*` requests to the serverless function and serves `frontend/` static assets with SPA fallback to `frontend/index.html`.
3. Set `MONGODB_URI`, `MONGODB_DB_NAME`, `SESSION_SECRET` (required on serverless so tokens remain valid across instances), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, and `APP_URL` in **Vercel Project Settings → Environment Variables**.
4. Ensure MongoDB Atlas allows connections from Vercel (`0.0.0.0/0` or static egress IPs).

---

## Security Considerations

- **Server-Side Secrets Only:** `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `SESSION_SECRET` are read strictly in backend code. Database connection errors are sanitized to strip any `mongodb://` or `mongodb+srv://` credentials before logging or returning diagnostics.
- **Password Storage:** Passwords are hashed with **bcrypt** (`bcryptjs`, 10 salt rounds). A timing-safe legacy `scrypt` verifier exists only for older accounts. `passwordHash`, `passwordSalt`, and `passwordAlgo` use `select: false` on the Mongoose schema so they are excluded from normal queries.
- **Session Cookies & CSRF Protection:** Sessions use HMAC-SHA256 signed tokens stored in `HttpOnly; Secure; SameSite=None; Partitioned` cookies (7-day TTL) with timing-safe signature verification. Mutating cookie-authenticated requests must pass same-origin checks (`X-Requested-With: XMLHttpRequest` or matching `Origin`/`Host`).
  > *Local HTTP note:* Because session cookies set the `Secure` flag, modern browsers accept them on `http://localhost` and HTTPS deployments, whereas plain non-localhost HTTP origins (e.g., raw LAN IPs) will not persist cookies.
- **Authorization & RBAC:**
  - `requireAuth` checks live `User.isActive` in MongoDB on every request, blocking disabled accounts immediately (`403 ACCOUNT_DISABLED`).
  - `assertTripAccess` ensures users can only access trips they created or joined.
  - `requireAdmin` verifies live `User.role === 'admin'` and `isActive !== false` directly from MongoDB (never trusting client claims or token payloads alone).
  - Admin endpoints prohibit disabling your own account or another admin account, and keep Trips and Expenses strictly **read-only** so financial records cannot be tampered with.
  - `GET /api/feedback/:id` enforces strict ownership filtering (`userId: req.user.userId`) so users can only view their own submissions.
- **Input Validation & XSS Safety:** Strings are validated via `sanitizeString` (blocking NoSQL operator objects like `$gt`/`$ne`), ObjectIds are checked with `isValidObjectId`, UPI IDs are regex-validated, HTTP headers are hardened via `helmet`, and dynamic frontend values are escaped with `escapeHtml`.

---

## Future Improvements

- **Custom Split Weights:** Extend `SPLIT_METHODS` beyond `equal`, `subset`, and `itemized` to support exact manual rupee amounts and percentage splits per participant.
- **Persistent Session Store & Token Revocation:** Support server-side session revocation / token version checks on password change or logout-all-devices.
- **Automated Rate Limiting & CI Checks:** Add request rate limiting on `/api/auth/*` and `/api/admin/login`, plus GitHub Actions running `npm run lint`, `npm run build`, and `npm test`.
- **Receipt OCR & Attachments:** Allow uploading receipt images for trips and auto-extracting line items and GST rates.
- **Exportable Trip Reports:** Export settled trip ledgers and itemized GST summaries as downloadable CSV/PDF reports.
- **Multi-Currency Conversion:** Support live exchange rates for international trips alongside `INR`.
- **Vercel Serverless Entry Point:** Add an optional serverless adapter and `vercel.json` for one-click Vercel deployments.
