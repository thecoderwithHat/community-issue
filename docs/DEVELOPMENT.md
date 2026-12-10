# Developer Guide

This guide describes the current implementation of Community Issue Reporter (CI Reporter), how to run it locally, and how its reporting and official workflows fit together. The source code is the final authority if behavior changes.

## Contents

- [Technology and layout](#technology-and-layout)
- [Local setup](#local-setup)
- [Configuration](#configuration)
- [Application architecture](#application-architecture)
- [Issue lifecycle](#issue-lifecycle)
- [API reference](#api-reference)
- [Firestore data model](#firestore-data-model)
- [Routing and priority](#routing-and-priority)
- [Authentication and authorization](#authentication-and-authorization)
- [Development commands](#development-commands)
- [Implementation notes](#implementation-notes)

## Technology and layout

- **Next.js 16 App Router** provides the web application and Route Handler APIs.
- **React 19 and TypeScript** provide the UI and strict type checking.
- **Tailwind CSS 4** supplies the styling system.
- **Firebase Authentication and Firestore** handle user sign-in and application data.
- **Firebase Admin SDK** provides server-side Firestore access.
- **Google Gemini** classifies reports and generates official summaries.
- **Vercel Analytics** is included in the root application layout.

```text
app/
  api/                    Next.js Route Handlers
  dashboard/              Resident report dashboard
  official/               Official operations dashboard
  report/                 Issue submission workflow
  login/ signup/           Authentication routes
  types/                  Shared application types
components/
  auth/                   Shared login and signup UI
lib/
  firebase.ts             Browser Firebase clients
  firebaseAdmin.ts        Server Firebase Admin client
  priorityQueue.ts        Queue persistence and operations
  routing.ts              Static routing rules
  routingDb.ts            Firestore-backed routing and priority rules
docs/
  DEVELOPMENT.md          This guide
```

The `@/` import alias points to the repository root, as configured in `tsconfig.json`.

## Local setup

### Prerequisites

- Node.js supported by the installed Next.js version.
- A Firebase project with Authentication and Firestore enabled.
- A Google Gemini API key.

### Install and run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Add the environment variables described below to `.env.local` in the repository root before using Firebase-backed or Gemini-backed features.

## Configuration

The application currently reads these environment variables:

| Variable | Used by | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Browser Firebase client | Firebase web API key |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Browser Firebase client | Firebase Authentication domain |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Browser Firebase client | Firebase project identifier |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Browser Firebase client | Firebase web app identifier |
| `FIREBASE_PROJECT_ID` | Firebase Admin | Server-side Firebase project identifier |
| `FIREBASE_CLIENT_EMAIL` | Firebase Admin | Service account email |
| `FIREBASE_PRIVATE_KEY` | Firebase Admin | Service account private key; escaped `\n` sequences are converted to newlines |
| `GEMINI_API_KEY` | Classification and summary APIs | Google Gemini API key |
| `ADMIN_INIT_TOKEN` | Routing setup API | Bearer token required to inspect or initialize routing configuration |

Example `.env.local` shape (replace every placeholder with values from your own projects):

```dotenv
NEXT_PUBLIC_FIREBASE_API_KEY=your_web_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-project-id
NEXT_PUBLIC_FIREBASE_APP_ID=your_web_app_id

FIREBASE_PROJECT_ID=your-project-id
FIREBASE_CLIENT_EMAIL=firebase-adminsdk@example.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nREPLACE_WITH_PRIVATE_KEY\n-----END PRIVATE KEY-----\n"

GEMINI_API_KEY=your_gemini_api_key
ADMIN_INIT_TOKEN=use-a-long-random-secret
```

Keep `.env.local` and service account credentials out of version control. The `NEXT_PUBLIC_` values are intentionally exposed to browser code; do not put server secrets in variables with that prefix.

Configure Google sign-in in Firebase Authentication if using the Google login option. The app expects the browser client and Admin SDK to address the same Firebase project.

## Application architecture

### Pages and components

- `/` is the public landing page.
- `/login` and `/signup` render the shared `AuthPage` component in the corresponding mode.
- `/report` lets a signed-in user prepare and submit an issue.
- `/dashboard` displays the signed-in user's reports using a Firestore realtime listener.
- `/official` displays the operations queue, status controls, issue clusters, and AI-generated summary.
- `ProtectedRoute` checks Firebase Authentication state and, when requested, the user's Firestore role.
- `Navbar` reacts to Firebase Authentication state and reads the role from `users/{uid}` to show role-appropriate links.

### Server and client Firebase

`lib/firebase.ts` initializes the browser Firebase app, Authentication client, Firestore client, and Google provider. It fails early when required public Firebase settings are missing.

`lib/firebaseAdmin.ts` initializes the Firebase Admin app from the server-only service account variables and exports the Admin Firestore client. API route handlers and server-side data utilities use this module.

### Shared data types

`app/types/index.ts` defines the shared issue, routing, status-history, cluster, and authority-summary types. Queue-specific interfaces are defined alongside their operations in `lib/priorityQueue.ts`.

## Issue lifecycle

1. A signed-in user enters a description, optionally attaches an image, and can request browser geolocation on `/report`.
2. The browser sends the report to `POST /api/classify`. The server asks Gemini to classify it, overrides the model's department using dynamic routing, adds a complaint ID and tracking history, writes an issue document, and inserts a queue record.
3. The UI shows the generated analysis for confirmation.
4. On confirmation, the browser sends the analysis to `POST /api/submit-report`. The server recalculates routing, merges report and user metadata into the issue document, and adds a queue record.
5. `/dashboard` listens to the signed-in user's issue documents in realtime. `/official` loads queued issues, groups matching issue types and locations, and requests a Gemini briefing.
6. Officials can update an issue's status using `POST /api/queue/update`. The handler updates queue state and appends a status-history entry to the issue document.

Complaint IDs are generated in the form `CIR-YYYYMMDD-NNNN`.

## API reference

All endpoints are Next.js Route Handlers under `app/api`. JSON examples below show the fields consumed by the current code; the handlers do not share a generated OpenAPI schema.

### `POST /api/classify`

Classifies a report, applies routing, persists the analysis, and adds it to the queue.

Request:

```json
{
  "description": "Water leaking near a campus building",
  "image": "data:image/jpeg;base64,...",
  "location": { "lat": 26.843, "lng": 75.565 }
}
```

`description`, `image`, and `location` are optional individually, but the client UI requires a description or image. Image data is expected as a base64 string, optionally prefixed by a data URL. A successful response contains the analysis fields (`issueType`, `severity`, `department`, `urgency`, `title`, `summary`, `keywords`), plus `routing`, `complaintId`, `status`, and `history`. Missing `GEMINI_API_KEY` returns HTTP 500.

### `POST /api/submit-report`

Persists a confirmed analysis and queue entry.

Request:

```json
{
  "analysis": {
    "complaintId": "CIR-20261210-1234",
    "issueType": "Water leakage",
    "severity": "High"
  },
  "location": { "lat": 26.843, "lng": 75.565 },
  "userId": "firebase-auth-uid",
  "userEmail": "resident@example.com"
}
```

The analysis object in this example is abbreviated; the route expects a complete `IssueAnalysis`. `analysis` and `analysis.complaintId` are required. On success it returns `{ "success": true, "complaintId": "...", "message": "...", "routing": ... }`.

### `GET /api/queue`

Returns queue entries ordered by queue status, priority, and enqueue time.

| Query parameter | Meaning |
| --- | --- |
| `department` | Optional department ID/name filter |
| `stats=true` | Include queue statistics in the response |

Response shape: `{ "issues": [...], "count": number, "stats"?: ... }`.

### `POST /api/queue/update`

Updates queue state. The current official dashboard sends an explicit `status`.

```json
{ "complaintId": "CIR-20261210-1234", "status": "Assigned" }
```

Supported explicit statuses are `Submitted`, `Assigned`, `Resolved`, and `Closed`. For compatibility, action-based requests are also accepted: `start`, `assign`, `resolve`, `close`, and `escalate`. Queue statuses use a separate set of values (`Queued`, `InProgress`, `Resolved`, `Escalated`).

### `POST /api/official/summary`

Generates an authority summary from a non-empty `issues` array. The server sends at most the first 20 condensed issue records to Gemini. The response has `headline`, `priorityFocus`, `summaryText`, and `recommendedActions`.

### `/api/admin/init-routing`

Both `GET` and `POST` require this header:

```http
Authorization: Bearer <ADMIN_INIT_TOKEN>
```

- `POST` writes default route and severity configurations using merge semantics.
- `GET` returns the current route configurations and severity defaults.

If `ADMIN_INIT_TOKEN` is unset, these requests are unauthorized.

## Firestore data model

The application uses these collections:

### `users/{uid}`

Created on email/password signup. Common fields include `name`, `email`, `role` (`user` or `official`), and `createdAt`. The UI treats an absent role document as a regular user in several flows.

### `issues/{complaintId}`

The issue document ID is the complaint ID. Depending on which stage wrote the document, fields include:

- `analysis`: classification and routing data, current status, and history.
- `description`, `image`, and `location`: original report inputs (written during classification).
- `userId` and `userEmail`: submitter metadata (written during confirmed submission).
- `createdAt` and `submittedAt`: timestamps written at different stages.
- `status`: current top-level complaint status.

Classification creates the document before confirmation. Submission merges additional fields into that document.

### `issueQueue/{autoId}`

Each entry records `issueId`, `complaintId`, `severity`, numeric `priority`, queue `status`, Firestore `enqueuedAt`, and `departmentId`; coordinates are optional. Queue reads fetch the matching issue document by `complaintId`.

### `routeConfigs/{routeId}` and `severityConfigs/{severity}`

These collections hold editable department keyword rules and severity policy. The admin initialization endpoint populates defaults with merge semantics. Runtime reads fall back to built-in defaults if configurations are absent or a Firestore read fails.

## Routing and priority

`lib/routingDb.ts` selects the first route configuration whose keyword appears in the lowercased issue type. If none matches, it uses the campus control-room route. Coordinates are used to derive a coarse Manipal University Jaipur campus jurisdiction; absent coordinates default to the campus, and out-of-bounds coordinates are routed via the control room.

Default severity priorities are:

| Severity | Priority number | Auto-escalate | SLA multiplier |
| --- | ---: | --- | ---: |
| High | 1 | Yes | 2 |
| Medium | 2 | No | 1.5 |
| Low | 3 | No | 1 |

Lower priority numbers are sorted first. The SLA helper divides the configured hour/day amount by the severity multiplier and rounds up.

## Authentication and authorization

Firebase Authentication supports Google and email/password sign-in. Email/password signup writes the selected role to Firestore. The role is a client-side value stored in `users/{uid}`.

`ProtectedRoute` redirects unauthenticated users to `/login`; when given a required role, it redirects mismatches to `/unauthorized`. The official dashboard requests the `official` role. The report and resident dashboard routes require a signed-in user but do not specify a role.

**Important security boundary:** These client-side guards are for navigation and UX; they do not secure API routes. The report, queue, status-update, and official-summary handlers currently do not verify Firebase ID tokens or enforce user/official roles on the server. Firestore rules also need to be configured independently. Before using this application with untrusted users or production data, enforce authorization and validate ownership/roles in server handlers and database rules. The routing initialization API uses a bearer token, but the other endpoints do not currently use that mechanism.

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local Next.js development server |
| `npm run lint` | Run ESLint |
| `npm run build` | Create a production build |
| `npm run start` | Serve a previously built production application |

The TypeScript configuration enables strict checking and `noEmit`. Run lint and build after changes that affect application code or configuration.

## Implementation notes

- Classification and confirmed submission both add queue entries. The current classification route persists the issue and enqueues it before the user confirms; the submit route then enqueues it again. Queue reads deduplicate repeated complaint IDs in the returned list, but the duplicate documents still affect raw queue statistics. If the intended UX is to enqueue only confirmed reports, move persistence/enqueueing to the confirmation step and adjust the classification endpoint accordingly.
- Queue reads include only `Queued` and `Escalated` records. An `Assigned` issue maps to `InProgress` in the queue, so it no longer appears in the queue list.
- The official dashboard currently adapts queue records to the broader `IssueReport` view model and supplies placeholder values for coordinates, ward, and duplicate count. Do not treat those placeholder fields as verified report data.
- Report descriptions and image data are stored in Firestore by the classification route. Consider document-size limits and sensitive data handling when changing image storage; an object-storage flow may be more appropriate for larger images.
- The static routing helper in `lib/routing.ts` is separate from the Firestore-backed implementation in `lib/routingDb.ts`; current classification and submission APIs call the latter.
