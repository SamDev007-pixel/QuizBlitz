import { QuizGateway } from './quiz.gateway';
import { RedisService } from './redis.service';
import { PrismaService } from './prisma.service';
import type { Server, Socket } from 'socket.io';

class InMemoryRedisMock {
  private kv = new Map<string, string>();
  private hashes = new Map<string, Map<string, string>>();
  private zsets = new Map<string, Map<string, number>>();

  set(key: string, value: string) {
    this.kv.set(key, value);
    return Promise.resolve();
  }
  get(key: string) {
    return Promise.resolve(this.kv.get(key) ?? null);
  }
  del(...keys: string[]) {
    for (const k of keys) {
      this.kv.delete(k);
      this.hashes.delete(k);
      this.zsets.delete(k);
    }
    return Promise.resolve(keys.length);
  }
  hset(key: string, field: string, value: string) {
    if (!this.hashes.has(key)) this.hashes.set(key, new Map());
    this.hashes.get(key)!.set(field, value);
    return Promise.resolve();
  }
  hget(key: string, field: string) {
    return Promise.resolve(this.hashes.get(key)?.get(field) ?? null);
  }
  hgetall(key: string) {
    const h = this.hashes.get(key);
    if (!h) return Promise.resolve({});
    return Promise.resolve(Object.fromEntries(h.entries()));
  }
  hdel(key: string, ...fields: string[]) {
    const h = this.hashes.get(key);
    if (!h) return Promise.resolve(0);
    let count = 0;
    for (const f of fields) {
      if (h.delete(f)) count++;
    }
    return Promise.resolve(count);
  }
  hexists(key: string, field: string) {
    return Promise.resolve(this.hashes.get(key)?.has(field) ?? false);
  }
  async hincrby(key: string, field: string, increment: number) {
    const current = parseInt((await this.hget(key, field)) ?? '0', 10);
    const next = current + increment;
    await this.hset(key, field, next.toString());
    return next;
  }
  hlen(key: string) {
    return Promise.resolve(this.hashes.get(key)?.size ?? 0);
  }
  zadd(key: string, score: number, member: string) {
    if (!this.zsets.has(key)) this.zsets.set(key, new Map());
    this.zsets.get(key)!.set(member, score);
    return Promise.resolve();
  }
  zrem(key: string, ...members: string[]) {
    const z = this.zsets.get(key);
    if (!z) return Promise.resolve(0);
    let count = 0;
    for (const m of members) {
      if (z.delete(m)) count++;
    }
    return Promise.resolve(count);
  }
  zrevrank(key: string, member: string) {
    const z = this.zsets.get(key);
    if (!z || !z.has(member)) return Promise.resolve(null);
    const sorted = Array.from(z.entries()).sort((a, b) => b[1] - a[1]);
    return Promise.resolve(sorted.findIndex(([m]) => m === member));
  }
  zrevrange(key: string, start: number, stop: number, withScores = false) {
    const z = this.zsets.get(key);
    if (!z) return Promise.resolve([]);
    const sorted = Array.from(z.entries()).sort((a, b) => b[1] - a[1]);
    const end = stop === -1 ? sorted.length : stop + 1;
    const slice = sorted.slice(start, end);
    if (!withScores) return Promise.resolve(slice.map(([m]) => m));
    const flat: string[] = [];
    for (const [m, s] of slice) {
      flat.push(m, s.toString());
    }
    return Promise.resolve(flat);
  }
}

function createMockSocket(id: string) {
  const emitted: Array<{ event: string; payload: unknown }> = [];
  const rooms = new Set<string>();
  const leaveMock = jest.fn((room: string) => {
    rooms.delete(room);
    return Promise.resolve();
  });
  const socket = {
    id,
    emitted,
    rooms,
    leaveMock,
    emit: jest.fn((event: string, payload?: unknown) => {
      emitted.push({ event, payload });
      return true;
    }),
    join: jest.fn((room: string) => {
      rooms.add(room);
      return Promise.resolve();
    }),
    leave: leaveMock,
  };
  return socket as unknown as Socket & {
    emitted: Array<{ event: string; payload: unknown }>;
    rooms: Set<string>;
    leaveMock: jest.Mock;
  };
}

describe('QuizGateway', () => {
  let gateway: QuizGateway;
  let redis: InMemoryRedisMock;
  let prisma: {
    session: { findUnique: jest.Mock; update: jest.Mock };
    participant: {
      create: jest.Mock;
      deleteMany: jest.Mock;
      updateMany: jest.Mock;
    };
    option: { findUnique: jest.Mock };
  };
  let roomEvents: Array<{ room: string; event: string; payload: unknown }>;
  let mockSocketsMap: Map<string, Socket>;

  const q1 = {
    id: 'q1',
    text: 'Question 1',
    timer: 20,
    points: 1000,
    order: 0,
    options: [
      { id: 'q1-opt1', text: 'Wrong', isCorrect: false, questionId: 'q1' },
      { id: 'q1-opt2', text: 'Right', isCorrect: true, questionId: 'q1' },
    ],
  };

  const q2 = {
    id: 'q2',
    text: 'Question 2',
    timer: 20,
    points: 1000,
    order: 1,
    options: [
      { id: 'q2-opt1', text: 'Right 2', isCorrect: true, questionId: 'q2' },
      { id: 'q2-opt2', text: 'Wrong 2', isCorrect: false, questionId: 'q2' },
    ],
  };

  let sessionRecord: {
    id: string;
    pin: string;
    status: 'LOBBY' | 'IN_PROGRESS' | 'FINISHED';
    quiz: { id: string; questions: (typeof q1)[] };
    participants: Array<{ id: string; name: string; score: number }>;
  };

  beforeEach(() => {
    redis = new InMemoryRedisMock();
    sessionRecord = {
      id: 'sess-1',
      pin: '123456',
      status: 'LOBBY',
      quiz: { id: 'quiz-1', questions: [q1, q2] },
      participants: [],
    };

    prisma = {
      session: {
        findUnique: jest.fn(({ where }: { where: { pin: string } }) => {
          if (where.pin !== sessionRecord.pin) return Promise.resolve(null);
          return Promise.resolve({
            ...sessionRecord,
            participants: [...sessionRecord.participants],
          });
        }),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { pin: string };
            data: { status: 'LOBBY' | 'IN_PROGRESS' | 'FINISHED' };
          }) => {
            if (where.pin === sessionRecord.pin) {
              sessionRecord.status = data.status;
            }
            return Promise.resolve(sessionRecord);
          },
        ),
      },
      participant: {
        create: jest.fn(
          ({ data }: { data: { sessionId: string; name: string } }) => {
            const p = {
              id: `p-${sessionRecord.participants.length + 1}`,
              name: data.name,
              score: 0,
            };
            sessionRecord.participants.push(p);
            return Promise.resolve(p);
          },
        ),
        deleteMany: jest.fn(({ where }: { where: { id: string } }) => {
          const before = sessionRecord.participants.length;
          sessionRecord.participants = sessionRecord.participants.filter(
            (p) => p.id !== where.id,
          );
          return Promise.resolve({
            count: before - sessionRecord.participants.length,
          });
        }),
        updateMany: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: string };
            data: { score: number };
          }) => {
            const target = sessionRecord.participants.find(
              (p) => p.id === where.id,
            );
            if (target) target.score = data.score;
            return Promise.resolve({ count: target ? 1 : 0 });
          },
        ),
      },
      option: {
        findUnique: jest.fn(({ where }: { where: { id: string } }) => {
          const allOpts = [...q1.options, ...q2.options];
          return Promise.resolve(
            allOpts.find((o) => o.id === where.id) ?? null,
          );
        }),
      },
    };

    gateway = new QuizGateway(
      redis as unknown as RedisService,
      prisma as unknown as PrismaService,
    );
    gateway.resultDisplayMs = 20;
    gateway.leaderboardDisplayMs = 20;

    roomEvents = [];
    mockSocketsMap = new Map();
    gateway.server = {
      to: (room: string) => ({
        emit: (event: string, payload: unknown) => {
          roomEvents.push({ room, event, payload });
        },
      }),
      sockets: {
        sockets: mockSocketsMap,
      },
    } as unknown as Server;
  });

  afterEach(() => {
    gateway.onModuleDestroy();
  });

  it('rejects invalid PIN, in-progress, finished, and duplicate names in joinRoom', async () => {
    const s1 = createMockSocket('sock-1');
    mockSocketsMap.set('sock-1', s1);

    const invalid = await gateway.handleJoinRoom(
      { pin: '999999', name: 'Alice' },
      s1,
    );
    expect(invalid).toEqual({ status: 'error', error: 'Invalid game PIN' });
    expect(s1.emitted.some((e) => e.event === 'error')).toBe(true);

    const ok = await gateway.handleJoinRoom(
      { pin: '123456', name: 'Alice' },
      s1,
    );
    expect(ok.status).toBe('ok');

    const s2 = createMockSocket('sock-2');
    mockSocketsMap.set('sock-2', s2);
    const dup = await gateway.handleJoinRoom(
      { pin: '123456', name: 'alice' },
      s2,
    );
    expect(dup).toEqual({
      status: 'error',
      error: 'That name is already taken in this session',
    });

    sessionRecord.status = 'IN_PROGRESS';
    const inProg = await gateway.handleJoinRoom(
      { pin: '123456', name: 'Bob' },
      s2,
    );
    expect(inProg).toEqual({
      status: 'error',
      error: 'Game is already in progress',
    });

    sessionRecord.status = 'FINISHED';
    const finished = await gateway.handleJoinRoom(
      { pin: '123456', name: 'Bob' },
      s2,
    );
    expect(finished).toEqual({
      status: 'error',
      error: 'Game has already finished',
    });
  });

  it('enforces single answer per question, validates option ownership, ignores client timeTaken, and progresses through finishGame', async () => {
    const s1 = createMockSocket('sock-1');
    const s2 = createMockSocket('sock-2');
    mockSocketsMap.set('sock-1', s1);
    mockSocketsMap.set('sock-2', s2);

    await gateway.handleJoinRoom({ pin: '123456', name: 'Alice' }, s1);
    await gateway.handleJoinRoom({ pin: '123456', name: 'Bob' }, s2);

    const startAck = await gateway.handleStartQuiz({ pin: '123456' }, s1);
    expect(startAck).toEqual({ status: 'ok' });
    expect(sessionRecord.status).toBe('IN_PROGRESS');

    const q1Event = roomEvents.find((e) => e.event === 'nextQuestion');
    expect(q1Event).toBeDefined();
    expect((q1Event!.payload as { deadline: number }).deadline).toBeGreaterThan(
      Date.now() - 1000,
    );
    expect(await redis.hget('game:123456', 'startedAt')).not.toBeNull();

    // Reject option belonging to Q2 while Q1 is active
    const wrongQuestionOpt = await gateway.handleSubmitAnswer(
      { pin: '123456', optionId: 'q2-opt1', timeTaken: 0 },
      s1,
    );
    expect(wrongQuestionOpt).toEqual({
      status: 'error',
      error: 'Option does not belong to current question',
    });

    // Valid Q1 answer from Alice (even if client passes fake negative timeTaken, server uses startedAt)
    const aliceAns = await gateway.handleSubmitAnswer(
      { pin: '123456', optionId: 'q1-opt2', timeTaken: -9999 },
      s1,
    );
    expect(aliceAns).toEqual({ status: 'ok' });

    // Duplicate answer from Alice rejected
    const aliceDup = await gateway.handleSubmitAnswer(
      { pin: '123456', optionId: 'q1-opt1' },
      s1,
    );
    expect(aliceDup).toEqual({
      status: 'error',
      error: 'Answer already submitted for this question',
    });

    // Bob submits wrong answer -> triggers auto endQuestionPhase because 2/2 answered
    const bobAns = await gateway.handleSubmitAnswer(
      { pin: '123456', optionId: 'q1-opt1' },
      s2,
    );
    expect(bobAns).toEqual({ status: 'ok' });

    expect(s1.emitted.some((e) => e.event === 'questionResult')).toBe(true);
    const aliceQ1Result = s1.emitted.find((e) => e.event === 'questionResult')!
      .payload as {
      correct: boolean;
      pointsEarned: number;
      correctOptionId: string;
    };
    expect(aliceQ1Result.correct).toBe(true);
    expect(aliceQ1Result.pointsEarned).toBeGreaterThan(0);
    expect(aliceQ1Result.pointsEarned).toBeLessThanOrEqual(1000);
    expect(aliceQ1Result.correctOptionId).toBe('q1-opt2');

    // Advance to Q2 and verify per-question answer counter resets
    await gateway.advanceToNextQuestion('123456');
    expect(await redis.hget('game:123456', 'answers')).toBe('0');
    expect(await redis.hget('game:123456', 'currentQuestion')).toBe('1');

    // Answer Q2
    await gateway.handleSubmitAnswer(
      { pin: '123456', optionId: 'q2-opt1' },
      s1,
    );
    await gateway.handleSubmitAnswer(
      { pin: '123456', optionId: 'q2-opt1' },
      s2,
    );

    // Finish after Q2
    await gateway.advanceToNextQuestion('123456');
    expect(sessionRecord.status).toBe('FINISHED');
    expect(roomEvents.some((e) => e.event === 'gameFinished')).toBe(true);

    // Scores persisted to Postgres participants
    const aliceRow = sessionRecord.participants.find((p) => p.name === 'Alice');
    const bobRow = sessionRecord.participants.find((p) => p.name === 'Bob');
    expect(aliceRow!.score).toBeGreaterThan(bobRow!.score);
    expect(bobRow!.score).toBeGreaterThan(0);

    // Redis room keys cleaned up
    expect(await redis.hgetall('game:123456')).toEqual({});
    expect(await redis.hgetall('game:123456:players')).toEqual({});
  });

  it('kicks a player from DB, Redis, and room and cleans up on lobby disconnect', async () => {
    const s1 = createMockSocket('sock-1');
    const s2 = createMockSocket('sock-2');
    mockSocketsMap.set('sock-1', s1);
    mockSocketsMap.set('sock-2', s2);

    const join1 = await gateway.handleJoinRoom(
      { pin: '123456', name: 'Alice' },
      s1,
    );
    const join2 = await gateway.handleJoinRoom(
      { pin: '123456', name: 'Bob' },
      s2,
    );
    const aliceId = (join1 as { participantId: string }).participantId;
    const bobId = (join2 as { participantId: string }).participantId;

    // Kick Alice
    const kickAck = await gateway.handleKickPlayer({
      pin: '123456',
      playerId: aliceId,
    });
    expect(kickAck).toEqual({ status: 'ok' });
    expect(s1.leaveMock).toHaveBeenCalledWith('123456');
    expect(s1.emitted.some((e) => e.event === 'playerKicked')).toBe(true);
    expect(roomEvents.some((e) => e.event === 'playerKicked')).toBe(true);
    expect(sessionRecord.participants.some((p) => p.id === aliceId)).toBe(
      false,
    );
    expect(await redis.hexists('game:123456:players', aliceId)).toBe(false);

    // Bob disconnects while in LOBBY -> removed from Redis and DB
    await gateway.handleDisconnect(s2);
    expect(await redis.hexists('game:123456:players', bobId)).toBe(false);
    expect(await redis.hexists('game:123456:sockets', 'sock-2')).toBe(false);
    expect(sessionRecord.participants.some((p) => p.id === bobId)).toBe(false);
  });
});
