# CarbonTrail 🌱

CarbonTrail is a mobile app for tracking your personal carbon footprint. You log everyday activities (transport, energy, food, waste) and the app works out the emissions (kg CO₂e). You can set goals, join community challenges, connect with friends, and see your area's footprint on a privacy-safe Carbon Map.

**Trello board:** https://trello.com/b/FjpMu5UH/software-engineering-project

---

## Live URLs

| What | URL |
|---|---|
| Backend API (Render) | https://software-engineering-project-51ps.onrender.com |
| Health check | https://software-engineering-project-51ps.onrender.com/api/health |

> The backend runs on Render's free plan and sleeps when idle. The first request can take about 30 seconds while it wakes up.

---

## Tech stack

**Mobile app (frontend)**
- Expo SDK 57 + React Native 0.86 + React 19
- TypeScript
- Expo Router (file-based screens in `src/app/`)
- Expo Location and maps (Carbon Map)

**Backend (API)**
- Node.js + Express 5, written in TypeScript (run with `tsx`)
- Prisma 7 ORM
- PostgreSQL database
- JWT authentication, bcrypt password hashing
- Email verification and password reset codes through the Brevo HTTPS API (fallbacks: Resend, Gmail SMTP)
- Vitest + Supertest for API tests

**Hosting**
- Render: web service (backend) + managed PostgreSQL, set up by `render.yaml`

---

## Features

- Sign up with email verification, login, forgot password (6-digit emailed code)
- Log activities with automatic CO₂e calculation; edit and delete logs
- Stats and trends by category
- Personal sustainability goals with progress tracking
- Connections (friend requests) and public profiles
- Privacy settings that control what others can see
- Challenges: organizers create, edit and delete them; users browse, join, see live progress and a leaderboard, and post in a challenge forum
- Carbon Map: opt-in, area-level footprint map (an area only shows once at least 3 people share it)

---

## Project structure

```
├── src/                 # Mobile app (Expo / React Native)
│   ├── app/             # Screens (Expo Router)
│   ├── components/      # Reusable UI components
│   ├── services/        # API calls to the backend
│   ├── config/          # API base URL
│   ├── data/            # Activity list and emission factors
│   └── utils/           # Helpers
├── backend/             # Express + Prisma API
│   ├── src/             # Routes, controllers, services, middleware
│   ├── prisma/          # Database schema and migrations
│   └── tests/           # Vitest API tests
├── docs/                # Test plan and test cases
└── render.yaml          # Render deployment blueprint
```

---

## Setup (run locally)

### Prerequisites
- Node.js 20+ and npm
- PostgreSQL (local, or a hosted database URL)
- The Expo Go app on your phone, or Xcode / Android Studio for a simulator

### 1. Clone
```bash
git clone https://github.com/saimsvs/Software-Engineering-project.git
cd Software-Engineering-project
```

### 2. Backend
```bash
cd backend
npm install
cp .env.example .env      # then fill in the values (see below)
npx prisma generate
npx prisma migrate dev    # creates the database tables
npm run dev               # starts the API
```

Main `.env` values:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Long random string used to sign login tokens |
| `JWT_EXPIRES_IN` | Token lifetime, e.g. `7d` |
| `APP_NAME` | Name shown in emails |
| `BREVO_API_KEY`, `EMAIL_FROM` | Email sending (optional locally) |
| `VERIFICATION_CODE_EXP_MIN` | Code expiry in minutes, e.g. `10` |

> With no email provider set, verification codes are printed in the backend console, so you can still test sign-up locally.

Optional:
```bash
npm run seed:demo          # adds demo users, challenges and map data
npm run create-organizer   # creates an organizer account
```

### 3. Mobile app
In a new terminal, from the project root:
```bash
npm install
npx expo start
```
Scan the QR code with Expo Go, or press `i` (iOS simulator) or `a` (Android emulator).

The app uses the live Render backend by default. To use your local backend instead, create a `.env` in the project root:
```
EXPO_PUBLIC_API_URL=http://<your-computer-ip>:<port>
```

---

## Testing

```bash
cd backend
npm test
```
Runs the Vitest + Supertest API test suite. The test plan and test cases are in `docs/`.

---

## Deployment

The backend deploys to Render using `render.yaml`:
- **Build:** `npm ci && npm run render-build` (generates Prisma Client and applies migrations)
- **Start:** `npm start`
- **Health check:** `/api/health`
- Secrets (`DATABASE_URL`, `JWT_SECRET`, `BREVO_API_KEY`, `EMAIL_FROM`) are set in the Render dashboard, never in the code.

---

## Team

| Member | GitHub |
|---|---|
| Saim Asad | @saimsvs |
| Umama Muhammad | |
| Neil | @Neil-16 |
| _add others_ | |


