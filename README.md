# QuizBlitz

A real-time, high-performance quiz platform built with NestJS, Next.js, and Redis.

## Features
- **Real-time synchronization**: Up to 200 concurrent users using WebSockets.
- **Modern UI**: Dark theme with black and purple aesthetics.
- **Live Leaderboards**: Instant updates after each question.
- **Authoritative Timer**: Server-side countdown synchronization.
- **Scalable Backend**: NestJS with Redis Pub/Sub support.

## Getting Started

### Prerequisites
- Node.js (v18+)
- Docker (for local DB and Redis)

### Installation
1. Clone the repository.
2. Run `docker-compose up -d` to start the database and Redis.
3. Setup Backend:
   ```bash
   cd backend
   npm install
   npm run start:dev
   ```
4. Setup Frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

## Architecture
See [architecture.md](./architecture.md) for details.
