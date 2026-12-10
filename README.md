# CI Reporter

An AI-powered campus and civic issue reporting and resolution tracking platform tailored for Manipal University Jaipur (MUJ) campus facilities. Built with Next.js 16, Firebase, and Google Gemini (`gemini-3.5-flash-lite`), CI Reporter connects residents with facility officials through automated issue classification, smart department routing, and real-time status tracking.

![Next.js](https://img.shields.io/badge/Next.js-16.1-black)
![React](https://img.shields.io/badge/React-19.2-61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%26%20Firestore-orange)
![Gemini](https://img.shields.io/badge/Google-Gemini%203.5%20Flash--Lite-blue)

---

## Features and Functionality

### For Citizens / Residents
- **Multi-Input Issue Reporting (`/report`)**: Submit campus issues with text descriptions, optional photo uploads (base64 with MIME type detection), and GPS coordinates.
- **AI-Powered Analysis**: Automatically classifies the issue type, assesses severity (`Low`, `Medium`, `High`), estimates urgency (`Immediate`, `Within 24hrs`, `Routine`), generates a concise title and summary, and extracts descriptive keywords.
- **Smart Department Routing**: Routes issues to the appropriate MUJ facilities team (e.g., Housekeeping & Sanitation, Infrastructure & Roads, Electrical Maintenance, Plumbing & Utilities, Security/Control Room) using DB-backed routing rules.
- **Real-Time Tracking (`/dashboard`)**: Live Firestore listeners (`onSnapshot`) stream complaint updates without polling, complete with a status timeline and issue details modal.

### For Officials
- **Official Dashboard (`/official`)**: Role-protected workspace for reviewing incoming campus complaints and managing resolution workflows.
- **Priority Queue (`PriorityQueueDisplay`)**: Severity-prioritized and escalated issue queue backed by Firestore.
- **Status Management**: Update complaint statuses across `Submitted`, `In Progress`, `Assigned`, `Resolved`, and `Closed` via `/api/queue/update`.
- **AI Daily Summaries**: Generate executive summaries and operational insights across active issues via `/api/official/summary`.
- **Dynamic Routing Initialization**: Seed and inspect DB-backed routing rules via `/api/admin/init-routing`.

### Authentication & Access Control
- **Multi-Provider Auth (`/login`, `/signup`)**: Supports Email/Password and Google Sign-In via Firebase Authentication.
- **Role-Based Access**: Separate Resident and Official flows with `ProtectedRoute` guards and an `/unauthorized` fallback page.

---

## Technologies Used

| Layer | Technology | Version / Details |
| :--- | :--- | :--- |
| **Frontend Framework** | Next.js (App Router) & React | `16.1.1` / `19.2.3` |
| **Language** | TypeScript | `^5` |
| **Styling & Icons** | Tailwind CSS & Lucide React | `^4` / `^0.562.0` |
| **AI Model & SDK** | Google Gemini (`gemini-3.5-flash-lite`) via `@google/genai` | `^1.35.0` |
| **Client Auth & Realtime DB** | Firebase JS SDK (Auth + Cloud Firestore `issues`/`users`) | `^12.7.0` |
| **Server-Side Persistence** | MongoDB (`mongodb`) & Firebase Admin SDK | `^13.6.0` (Admin) |
| **Analytics** | Vercel Web Analytics (`@vercel/analytics`) | `^1.6.1` |

---

## Application Architecture

CI Reporter uses Next.js App Router for both UI pages and serverless API routes, combining real-time client-side Firestore listeners with server-side Gemini AI inference and Firebase Admin writes.

```mermaid
flowchart LR
    U["Resident / Official UI<br/>(/report, /dashboard, /official)"] -->|Auth & Realtime Listeners| FA["Firebase Auth & Firestore"]
    U -->|POST /api/classify| CL["Classify API<br/>(app/api/classify)"]
    CL -->|generateContent| GM["Google Gemini<br/>gemini-3.5-flash-lite"]
    CL -->|routeIssueDynamic| RD["Dynamic Routing<br/>(lib/routingDb.ts)"]
    RD -->|routeConfigs / severityConfigs| MDB["MongoDB<br/>(lib/mongodb.ts)"]
    CL -->|Write Issue| AD["Firebase Admin SDK<br/>(lib/firebaseAdmin.ts)"]
    CL -->|addToQueue| PQ["Priority Queue<br/>(lib/priorityQueue.ts)"]
    PQ -->|issueQueue| MDB
    AD --> FA
    U -->|POST /api/official/summary| SM["Summary API<br/>(app/api/official/summary)"]
    SM -->|generateContent| GM
    U -->|GET/POST /api/queue*| Q["Queue APIs<br/>(/api/queue, /api/queue/update)"]
    Q --> PQ
    Q --> AD
```

### Project Structure

```text
community-issue/
├── app/
│   ├── api/
│   │   ├── admin/init-routing/route.ts  # Initialize DB-backed routing rules
│   │   ├── classify/route.ts            # Gemini 3.5 Flash-Lite classification & routing
│   │   ├── official/summary/route.ts    # AI daily summary for officials
│   │   ├── queue/route.ts               # Priority queue retrieval
│   │   ├── queue/update/route.ts        # Issue status updates
│   │   └── submit-report/route.ts       # Report submission handler
│   ├── dashboard/page.tsx               # Resident real-time issue dashboard
│   ├── login/page.tsx                   # Sign-in page
│   ├── official/page.tsx                # Official management dashboard
│   ├── report/page.tsx                  # Issue reporting form
│   ├── signup/page.tsx                  # Registration & role selection
│   ├── types/index.ts                   # Shared TypeScript interfaces
│   ├── unauthorized/page.tsx            # Unauthorized role fallback
│   ├── layout.tsx                       # Root layout & Vercel Analytics
│   └── page.tsx                         # Landing page
├── components/
│   ├── auth/                            # Auth form & context components
│   ├── Navbar.tsx                       # Responsive navigation bar
│   ├── PriorityQueueDisplay.tsx         # Official priority queue UI
│   └── ProtectedRoute.tsx               # Role-based route guard
├── docs/
│   └── DEVELOPMENT.md                   # Extended developer & API guide
└── lib/
    ├── firebase.ts                      # Firebase client initialization
    ├── firebaseAdmin.ts                 # Firebase Admin SDK initialization
    ├── mongodb.ts                       # Serverless-safe MongoDB connection singleton
    ├── priorityQueue.ts                 # MongoDB-backed priority queue helpers
    ├── routing.ts                       # Static/fallback routing helpers
    └── routingDb.ts                     # MongoDB-backed dynamic routing
```

For extended API contracts, Firestore schemas, and implementation notes, see [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md).

---

## Setup and Installation Instructions

### Prerequisites
- **Node.js** v18 or higher (with `npm`)
- **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/app/apikey)
- **Firebase Project** from [Firebase Console](https://console.firebase.google.com) with:
  - Email/Password and Google Sign-In enabled under **Authentication**
  - **Cloud Firestore** database created
  - A **Service Account** private key generated for Firebase Admin SDK

### Installation

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd community-issue
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure environment variables**:
   Create a `.env.local` file in the project root:
   ```env
   # Google Gemini API
   GEMINI_API_KEY=your_gemini_api_key_here

   # Firebase Client Configuration
   NEXT_PUBLIC_FIREBASE_API_KEY=your_api_key
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
   NEXT_PUBLIC_FIREBASE_APP_ID=your_app_id

   # Firebase Admin SDK (Server-side)
   FIREBASE_PROJECT_ID=your_project_id
   FIREBASE_CLIENT_EMAIL=your_service_account_email
   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYOUR_PRIVATE_KEY\n-----END PRIVATE KEY-----\n"

   # Optional: Token to protect /api/admin/init-routing
   ADMIN_INIT_TOKEN=your_admin_init_token

   # MongoDB (Priority Queue & Dynamic Routing Configs)
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
   MONGODB_DB=community_issue
   ```

---

## Instructions to Run the Application

### Development Mode
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### Production Build & Start
```bash
npm run build
npm run start
```

### Linting
```bash
npm run lint
```

---

## Screenshots and Demonstration

### End-to-End Demo Flow
1. **Report Submission (`/report`)**: A resident logs in, enters an issue description (e.g., *"Water leakage near Hostel Block B2"*), optionally attaches a photo and GPS coordinates, and submits.
2. **AI Classification & Routing (`/api/classify`)**: `gemini-3.5-flash-lite` extracts structured JSON (`issueType`, `severity`, `department`, `urgency`, `title`, `summary`, `keywords`), assigns a tracking ID (`CIR-YYYYMMDD-XXXX`), and stores the record in Firestore and the priority queue.
3. **Resident Tracking (`/dashboard`)**: The submitted issue appears immediately via Firestore's real-time listener, showing its timeline (`Submitted` → `In Progress` → `Resolved`) and full details modal.
4. **Official Triage (`/official`)**: Officials review prioritized items in `PriorityQueueDisplay`, update statuses (`Assigned`, `In Progress`, `Closed`), and generate a **Gemini Daily Summary** of open campus issues.

### Screenshots
> Add captured screenshots to `public/screenshots/` and reference them below:
> - `![Landing Page](public/screenshots/landing.png)`
> - `![Report Issue Form](public/screenshots/report.png)`
> - `![Resident Dashboard](public/screenshots/dashboard.png)`
> - `![Official Priority Queue & AI Summary](public/screenshots/official.png)`

---

## AI Development Experience (Code0)

**Code0** was used as an AI pair-programming assistant throughout development to accelerate implementation, diagnose production errors, refactor domain logic, and keep documentation aligned with the codebase. Instead of manually tracing every API route and UI component, Code0 was used to inspect the repository context, propose targeted edits, and verify TypeScript compilation after changes.

### Specific Tasks Completed with Code0
1. **Model Upgrade & Gemini SDK Migration**: Upgraded both [`app/api/classify/route.ts`](./app/api/classify/route.ts) and [`app/api/official/summary/route.ts`](./app/api/official/summary/route.ts) to `gemini-3.5-flash-lite`, diagnosed a Vercel 500/400 error caused by the legacy `ai.interactions.create` schema, and migrated `/api/classify` to `ai.models.generateContent` with `inlineData` image support.
2. **Campus-Specific Classification & Dynamic Routing Refactor**: Tailored the classification prompt and Firestore-backed routing logic (`lib/routingDb.ts`) specifically for Manipal University Jaipur (MUJ) campus departments and severity-based escalation.
3. **Real-Time Dashboard & Issue Status Management**: Replaced polling in `/dashboard` with real-time Firestore listeners, added an issue details modal, and wired status updates (`Assigned`, `Closed`, `In Progress`, `Resolved`) through `/api/queue/update`.
4. **Code Readability & Technical Documentation**: Added descriptive inline comments across core modules and authored/updated [`README.md`](./README.md) and [`docs/DEVELOPMENT.md`](./docs/DEVELOPMENT.md) to reflect the live architecture and environment setup.

---

## License

This project is licensed under the MIT License.
