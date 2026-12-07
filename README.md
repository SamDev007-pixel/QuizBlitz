# QuizBlitz

A Kahoot-style real-time quiz platform built with Next.js 16, NestJS 11, Socket.IO, Prisma 7 (PostgreSQL), and Redis.

## Features
- **Real-time synchronization**: Server-authoritative countdown deadlines and Socket.IO WebSocket transport with polling fallback.
- **Clinical dark UI**: Dark minimalism with black/purple aesthetics (`#6d28d9`).
- **Complete game loop**: Lobby with QR/PIN join, synchronized question rounds, per-question statistics & grading, auto-advancing leaderboards, and final championship podium with PostgreSQL score persistence.
- **Host authentication**: JWT-authenticated admin login with bcrypt-hashed passwords and DTO-validated REST endpoints.

## Prerequisites
- Node.js (v18+)
- Docker & Docker Compose (for PostgreSQL 16 and Redis 7)

## Getting Started

1. **Start infrastructure (PostgreSQL & Redis):**
   ```bash
   docker-compose up -d
   ```

2. **Configure environment variables:**
   - Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`, `REDIS_URL`, `PORT`, and `JWT_SECRET`.
   - Copy `frontend/.env.example` to `frontend/.env.local` and set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SOCKET_URL`.

3. **Setup Backend, run migrations, and seed demo data:**
   ```bash
   cd backend
   npm install
   npx prisma migrate dev
   npx prisma db seed
   npm run start:dev
   ```
   Default seeded host credentials:
   - Email: `admin@quizblitz.com`
   - Password: `password123`
   - Demo Lobby PIN: `123456`

4. **Setup Frontend:**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

## Testing & Verification

### Backend
```bash
cd backend
npm test
npm run lint
npm run build
```

### Frontend
```bash
cd frontend
npm run lint
npm run build
```

## Architecture
See [architecture.md](./architecture.md) for system components, WebSocket event contracts, Redis key schema, game state machine, and scoring details.
