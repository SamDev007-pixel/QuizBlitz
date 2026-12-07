# QuizBlitz Architecture

## 1. System Components

QuizBlitz is a real-time multiplayer quiz platform composed of four primary components:

1. **Frontend (`frontend/`)** — Next.js 16 (App Router), React 19, Tailwind CSS 4, `framer-motion`, `socket.io-client`, and `qrcode.react`.
   - **Participant routes**: `/` (landing), `/play` (PIN + name entry, supports `?pin=` prefill), `/play/[pin]` (live player arena).
   - **Host routes**: `/host/login` (admin JWT login), `/host` (quiz library), `/host/create` (quiz builder), `/host/live/[pin]` (live host console with QR code, player directory, question telemetry, answer chart, leaderboard, and podium).
   - **`useSocket` hook** (`frontend/src/hooks/useSocket.ts`): manages the Socket.IO client in React state with `['websocket', 'polling']` transport fallback.

2. **Backend (`backend/`)** — NestJS 11 + Express + `@nestjs/websockets` (Socket.IO).
   - **`AuthController` / `AuthService` / `JwtAuthGuard`**: `POST /auth/login` (bcrypt verification + JWT issuance) and `GET /auth/me`.
   - **`QuizController`**: REST CRUD for quizzes and session creation (`GET /quizzes`, `GET /quizzes/stats/overview`, plus JWT-protected `POST /quizzes`, `GET /quizzes/:id`, `POST /quizzes/:id/session`, `DELETE /quizzes/:id`) with `class-validator` DTO validation.
   - **`QuizGateway`**: Authoritative WebSocket game loop, server-side countdown timers, answer validation, grading, and cleanup.

3. **PostgreSQL + Prisma 7 (`backend/prisma/schema.prisma`)**
   - Persistent relational store for `User`, `Quiz`, `Question`, `Option`, `Session` (`LOBBY | IN_PROGRESS | FINISHED`), and `Participant` (including persisted final `score`).

4. **Redis (`ioredis`)**
   - Ephemeral low-latency store for active room state, player socket mappings, per-question submissions, cumulative scores, and sorted leaderboards.

---

## 2. Game State Machine

### Session Status (`Session.status` in PostgreSQL)
```
LOBBY  ──(startQuiz)──►  IN_PROGRESS  ──(after last question / finishGame)──►  FINISHED
```
- **`LOBBY`**: Players may join via `joinRoom` or leave/be kicked. Host displays the PIN and QR code.
- **`IN_PROGRESS`**: `joinRoom` rejects new joins (`"Game is already in progress"`). Server drives question phases.
- **`FINISHED`**: `joinRoom` rejects joins (`"Game has already finished"`). Final scores are persisted to `Participant.score`, `gameFinished` is broadcast, and Redis room keys are deleted.

### Live Question Sub-Phases (`game:{pin}.phase` in Redis)
```
QUESTION  ──(timer expires / all answered / host endQuestion)──►  RESULT
RESULT    ──(3s auto-advance or host requestLeaderboard)───────►  LEADERBOARD
LEADERBOARD ──(5s auto-advance or host nextQuestionRequest / finishGameRequest)──►
    ├─ more questions remaining ──► QUESTION (index + 1)
    └─ last question completed  ──► FINISHED
```

---

## 3. Scoring Formula

All timing and grading are computed **authoritatively on the server**; client-supplied `timeTaken` values are ignored.

When `nextQuestion` starts, the server records `startedAt = Date.now()` and `deadline = startedAt + question.timer * 1000` in Redis (`game:{pin}`). When a valid answer arrives before `deadline`:

$$\text{elapsedMs} = \max(0, \text{now} - \text{startedAt})$$

$$\text{points} = \begin{cases} \max\left(0, \left\lfloor \text{maxPoints} \times \left(1 - \frac{\text{elapsedMs}}{\text{timerSeconds} \times 1000}\right) \right\rfloor\right) & \text{if } \text{optionId} = \text{correctOptionId} \\ 0 & \text{otherwise} \end{cases}$$

Validation rules enforced by `submitAnswer`:
- Question must be active (`question_active === 'true'`) and `Date.now() <= deadline`.
- Participant must belong to the active session (`game:{pin}:players`).
- One submission per participant per question (`HEXISTS game:{pin}:question_answers participantId`).
- Submitted `optionId` must belong to the current question (`option.questionId === currentQuestionId`).

---

## 4. Redis Key Schema

All keys for a live room are scoped by session `pin`:

| Key | Type | Fields / Members | Lifecycle |
| --- | --- | --- | --- |
| `game:{pin}` | Hash | `status`, `phase`, `currentQuestion`, `questionId`, `question_active`, `startedAt`, `deadline`, `answers` | Set on `startQuiz`, updated per question/phase, deleted on `finishGame` |
| `game:{pin}:players` | Hash | `participantId` → JSON `{ id, name, socketId }` | Added on `joinRoom`, removed on `kickPlayer` / `handleDisconnect`, deleted on `finishGame` |
| `game:{pin}:sockets` | Hash | `socketId` → `participantId` | Added on `joinRoom`, removed on `kickPlayer` / `handleDisconnect`, deleted on `finishGame` |
| `game:{pin}:scores` | Hash | `participantId` → stringified integer cumulative score | Initialized to `'0'` on `joinRoom`, incremented on `endQuestionPhase`, deleted on `finishGame` |
| `game:{pin}:leaderboard` | Sorted Set | member `participantId`, score = cumulative integer score | Updated on `joinRoom` & `endQuestionPhase`, deleted on `finishGame` |
| `game:{pin}:question_answers` | Hash | `participantId` → JSON `{ optionId, elapsedMs }` | Written once per question in `submitAnswer`, deleted at the start of every question & on `finishGame` |

---

## 5. WebSocket Event Contract

### Client → Server

| Event | Payload | Ack Response | Behavior |
| --- | --- | --- | --- |
| `joinRoom` | `{ pin: string, name: string }` | `{ status: 'ok', participantId, players }` or `{ status: 'error', error }` | Validates PIN, `LOBBY` status, and unique name; creates `Participant`; joins room; broadcasts `playerJoined`. |
| `hostJoin` | `{ pin: string }` | `{ status: 'ok', players, sessionStatus }` or `{ status: 'error', error }` | Validates session PIN; joins host socket to room; returns current lobby players. |
| `kickPlayer` | `{ pin: string, playerId: string }` | `{ status: 'ok' }` or `{ status: 'error', error }` | Deletes `Participant` from DB and Redis; emits `playerKicked` + `playerLeft` to room and `playerKicked` + `kicked` to client; leaves room. |
| `startQuiz` | `{ pin: string }` | `{ status: 'ok' }` or `{ status: 'error', error }` | Marks session `IN_PROGRESS`; starts Q1 with server `startedAt`/`deadline`. |
| `submitAnswer` | `{ pin: string, participantId?: string, optionId: string }` | `{ status: 'ok' }` or `{ status: 'error', error }` | Validates active question, deadline, dedup, and option ownership; records server `elapsedMs`; emits `answerReceived` & `answerProcessed`; ends phase early if all connected players answered. |
| `endQuestion` *(alias: `endQuestionEarly`)* | `{ pin: string }` | `{ status: 'ok' }` or `{ status: 'error', error }` | Closes submissions immediately and grades the active question. |
| `requestLeaderboard` | `{ pin: string }` | `{ status: 'ok' }` | Immediately transitions from `RESULT` to `LEADERBOARD`. |
| `nextQuestionRequest` | `{ pin: string }` | `{ status: 'ok' }` | Immediately advances to the next question (or `finishGame` if last). |
| `finishGameRequest` | `{ pin: string }` | `{ status: 'ok' }` | Immediately finishes the session and persists scores. |

### Server → Client

| Event | Target | Payload |
| --- | --- | --- |
| `error` | Requesting socket | `{ message: string }` |
| `playerJoined` | Room (`pin`) | `{ id: string, name: string }` |
| `playerLeft` | Room (`pin`) | `{ playerId: string }` |
| `playerKicked` | Room (`pin`) + Target socket | `{ playerId: string }` |
| `kicked` | Target socket | `{ playerId: string }` |
| `nextQuestion` | Room (`pin`) | `{ question: { id, text, timer, points, options: [{ id, text }] }, index: number, total: number, startedAt: number, deadline: number }` |
| `timerTick` | Room (`pin`) | `{ timeLeft: number, deadline: number }` |
| `answerReceived` | Room (`pin`) | `{ count: number }` |
| `answerProcessed` | Submitting socket | `{ status: 'submitted' }` or `{ error: string }` |
| `questionEnded` | Room (`pin`) | `{ correctOptionId: string \| null, stats: Record<string, number>, leaderboard: [{ id, name, score }], questionIndex: number, totalQuestions: number }` |
| `questionResult` | Each player socket | `{ correct: boolean, pointsEarned: number, totalScore: number, rank?: number, correctOptionId: string \| null, leaderboard: [{ id, name, score }], stats: Record<string, number> }` |
| `showLeaderboard` | Room (`pin`) | `{ leaderboard: [{ id, name, score }], autoAdvanceSeconds: number, nextQuestionAt: number, isLastQuestion: boolean }` |
| `gameFinished` | Room (`pin`) | `{ podium: [{ id, name, score }], standings: [{ id, name, score }] }` |
