import {
  WebSocketGateway,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { OnModuleDestroy } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { RedisService } from './redis.service';
import { PrismaService } from './prisma.service';
import { calculateQuestionScore } from './quiz.scoring';

interface RedisPlayerRecord {
  id: string;
  name: string;
  socketId: string;
}

interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
}

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class QuizGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  @WebSocketServer()
  server: Server;

  // Authoritative countdown timers for active question phases, indexed by pin
  private roomTimers: Map<string, NodeJS.Timeout> = new Map();
  // Auto-advance timers for result/leaderboard phases, indexed by pin
  private phaseTimers: Map<string, NodeJS.Timeout> = new Map();
  // Map socket.id -> room pin for clean disconnect handling
  private socketToRoom: Map<string, string> = new Map();
  // Re-entrancy guard preventing concurrent endQuestionPhase calls per room
  private endingRooms: Set<string> = new Set();

  // Configurable phase transition delays (ms)
  public resultDisplayMs = 3000;
  public leaderboardDisplayMs = 5000;

  constructor(
    private redisService: RedisService,
    private prismaService: PrismaService,
  ) {}

  onModuleDestroy() {
    for (const timer of this.roomTimers.values()) {
      clearInterval(timer);
    }
    this.roomTimers.clear();

    for (const timer of this.phaseTimers.values()) {
      clearTimeout(timer);
    }
    this.phaseTimers.clear();
  }

  handleConnection(client: Socket) {
    console.log(`Client connected: ${client.id}`);
  }

  async handleDisconnect(client: Socket) {
    console.log(`Client disconnected: ${client.id}`);
    const pin = this.socketToRoom.get(client.id);
    if (!pin) return;
    this.socketToRoom.delete(client.id);

    try {
      const participantId = await this.redisService.hget(
        `game:${pin}:sockets`,
        client.id,
      );
      if (!participantId) {
        // Host socket or already evicted
        return;
      }

      // Always remove player's active Redis socket & player hash entry
      await this.redisService.hdel(`game:${pin}:sockets`, client.id);
      await this.redisService.hdel(`game:${pin}:players`, participantId);

      const session = await this.prismaService.session.findUnique({
        where: { pin },
      });

      if (session && session.status === 'LOBBY') {
        await this.prismaService.participant.deleteMany({
          where: { id: participantId },
        });
        await this.redisService.hdel(`game:${pin}:scores`, participantId);
        await this.redisService.zrem(`game:${pin}:leaderboard`, participantId);
      }

      this.server?.to(pin).emit('playerLeft', { playerId: participantId });
    } catch (err) {
      console.error('Error handling disconnect cleanup:', err);
    }
  }

  @SubscribeMessage('joinRoom')
  async handleJoinRoom(
    @MessageBody() data: { pin: string; name: string },
    @ConnectedSocket() client: Socket,
  ) {
    const pin = data?.pin?.trim();
    const name = data?.name?.trim();

    if (!pin || !name) {
      const error = 'PIN and player name are required';
      client.emit('error', { message: error });
      return { status: 'error', error };
    }

    const session = await this.prismaService.session.findUnique({
      where: { pin },
      include: { quiz: true, participants: true },
    });

    if (!session) {
      const error = 'Invalid game PIN';
      client.emit('error', { message: error });
      return { status: 'error', error };
    }

    if (session.status === 'IN_PROGRESS') {
      const error = 'Game is already in progress';
      client.emit('error', { message: error });
      return { status: 'error', error };
    }

    if (session.status === 'FINISHED') {
      const error = 'Game has already finished';
      client.emit('error', { message: error });
      return { status: 'error', error };
    }

    // Check duplicate names consistently (case-insensitive)
    const playersMap = await this.redisService.hgetall(`game:${pin}:players`);
    const activePlayers: RedisPlayerRecord[] = Object.values(playersMap).map(
      (raw) => JSON.parse(raw) as RedisPlayerRecord,
    );

    const normalizedName = name.toLowerCase();
    const isDuplicate =
      activePlayers.some(
        (p) => p.name.trim().toLowerCase() === normalizedName,
      ) ||
      session.participants.some(
        (p) => p.name.trim().toLowerCase() === normalizedName,
      );

    if (isDuplicate) {
      const error = 'That name is already taken in this session';
      client.emit('error', { message: error });
      return { status: 'error', error };
    }

    await client.join(pin);
    this.socketToRoom.set(client.id, pin);

    const participant = await this.prismaService.participant.create({
      data: {
        sessionId: session.id,
        name,
      },
    });

    const playerRecord: RedisPlayerRecord = {
      id: participant.id,
      name,
      socketId: client.id,
    };

    await this.redisService.hset(
      `game:${pin}:players`,
      participant.id,
      JSON.stringify(playerRecord),
    );
    await this.redisService.hset(
      `game:${pin}:sockets`,
      client.id,
      participant.id,
    );
    await this.redisService.hset(`game:${pin}:scores`, participant.id, '0');
    await this.redisService.zadd(`game:${pin}:leaderboard`, 0, participant.id);

    const updatedPlayers = [
      ...activePlayers.map((p) => ({ id: p.id, name: p.name })),
      { id: participant.id, name },
    ];

    this.server.to(pin).emit('playerJoined', { id: participant.id, name });

    return {
      status: 'ok',
      participantId: participant.id,
      players: updatedPlayers,
    };
  }

  @SubscribeMessage('hostJoin')
  async handleHostJoin(
    @MessageBody() data: { pin: string },
    @ConnectedSocket() client: Socket,
  ) {
    const pin = data?.pin?.trim();
    if (!pin) {
      const error = 'Session PIN is required';
      client.emit('error', { message: error });
      return { status: 'error', error };
    }

    const session = await this.prismaService.session.findUnique({
      where: { pin },
      include: { participants: true },
    });

    if (!session) {
      const error = 'Invalid session PIN';
      client.emit('error', { message: error });
      return { status: 'error', error };
    }

    await client.join(pin);
    this.socketToRoom.set(client.id, pin);

    const playersMap = await this.redisService.hgetall(`game:${pin}:players`);
    let players = Object.values(playersMap).map((raw) => {
      const parsed = JSON.parse(raw) as RedisPlayerRecord;
      return { id: parsed.id, name: parsed.name };
    });

    if (players.length === 0 && session.status === 'LOBBY') {
      players = session.participants.map((p) => ({ id: p.id, name: p.name }));
    }

    return {
      status: 'ok',
      players,
      sessionStatus: session.status,
    };
  }

  @SubscribeMessage('kickPlayer')
  async handleKickPlayer(
    @MessageBody() data: { pin: string; playerId: string },
  ) {
    const { pin, playerId } = data || {};
    if (!pin || !playerId) {
      return { status: 'error', error: 'PIN and playerId are required' };
    }

    try {
      const playerRaw = await this.redisService.hget(
        `game:${pin}:players`,
        playerId,
      );
      const playerRecord = playerRaw
        ? (JSON.parse(playerRaw) as RedisPlayerRecord)
        : null;

      await this.prismaService.participant.deleteMany({
        where: { id: playerId },
      });

      if (playerRecord?.socketId) {
        await this.redisService.hdel(
          `game:${pin}:sockets`,
          playerRecord.socketId,
        );
        this.socketToRoom.delete(playerRecord.socketId);
      }

      await this.redisService.hdel(`game:${pin}:players`, playerId);
      await this.redisService.hdel(`game:${pin}:scores`, playerId);
      await this.redisService.zrem(`game:${pin}:leaderboard`, playerId);
      await this.redisService.hdel(`game:${pin}:question_answers`, playerId);

      // Emit to room BEFORE removing target socket so both target client and room receive playerKicked
      this.server.to(pin).emit('playerKicked', { playerId });
      this.server.to(pin).emit('playerLeft', { playerId });

      if (playerRecord?.socketId) {
        const targetSocket = this.server.sockets.sockets.get(
          playerRecord.socketId,
        );
        if (targetSocket) {
          targetSocket.emit('playerKicked', { playerId });
          targetSocket.emit('kicked', { playerId });
          await targetSocket.leave(pin);
        }
      }

      return { status: 'ok' };
    } catch (err) {
      console.error('Error evicting player:', err);
      return { status: 'error', error: 'Eviction failed' };
    }
  }

  @SubscribeMessage('startQuiz')
  async handleStartQuiz(
    @MessageBody() data: { pin: string },
    @ConnectedSocket() client: Socket,
  ) {
    const pin = data?.pin?.trim();
    if (!pin) {
      client.emit('error', { message: 'Session PIN is required' });
      return { status: 'error', error: 'Session PIN is required' };
    }

    const session = await this.prismaService.session.findUnique({
      where: { pin },
      include: {
        quiz: {
          include: {
            questions: {
              orderBy: { order: 'asc' },
              include: { options: true },
            },
          },
        },
      },
    });

    if (!session || session.quiz.questions.length === 0) {
      const error = 'Quiz session not found or has no questions';
      client.emit('error', { message: error });
      return { status: 'error', error };
    }

    if (session.status !== 'LOBBY') {
      const error = 'Quiz has already started or finished';
      return { status: 'error', error };
    }

    await this.prismaService.session.update({
      where: { pin },
      data: { status: 'IN_PROGRESS' },
    });

    await this.redisService.hset(`game:${pin}`, 'status', 'IN_PROGRESS');
    await this.startQuestion(pin, session.quiz.questions, 0);

    return { status: 'ok' };
  }

  @SubscribeMessage('submitAnswer')
  async handleSubmitAnswer(
    @MessageBody()
    data: {
      pin: string;
      participantId?: string;
      optionId: string;
      timeTaken?: number;
    },
    @ConnectedSocket() client: Socket,
  ) {
    const { pin, optionId } = data || {};
    if (!pin || !optionId) {
      client.emit('answerProcessed', { error: 'Invalid submission payload' });
      return { status: 'error', error: 'Invalid submission payload' };
    }

    const isActive = await this.redisService.hget(
      `game:${pin}`,
      'question_active',
    );
    if (isActive !== 'true') {
      client.emit('answerProcessed', { error: 'Question closed or inactive' });
      return { status: 'error', error: 'Question closed or inactive' };
    }

    const deadlineStr = await this.redisService.hget(`game:${pin}`, 'deadline');
    const now = Date.now();
    if (deadlineStr && now > parseInt(deadlineStr, 10)) {
      client.emit('answerProcessed', { error: 'Question deadline expired' });
      return { status: 'error', error: 'Question deadline expired' };
    }

    // Resolve participant safely from socket mapping or active player registry
    const mappedParticipantId = await this.redisService.hget(
      `game:${pin}:sockets`,
      client.id,
    );
    const effectiveParticipantId = mappedParticipantId || data.participantId;

    if (
      !effectiveParticipantId ||
      (mappedParticipantId &&
        data.participantId &&
        mappedParticipantId !== data.participantId)
    ) {
      client.emit('answerProcessed', { error: 'Unauthorized participant' });
      return { status: 'error', error: 'Unauthorized participant' };
    }

    const playerExists = await this.redisService.hexists(
      `game:${pin}:players`,
      effectiveParticipantId,
    );
    if (!playerExists) {
      client.emit('answerProcessed', { error: 'Participant not in session' });
      return { status: 'error', error: 'Participant not in session' };
    }

    // Enforce single answer per participant per question
    const alreadyAnswered = await this.redisService.hexists(
      `game:${pin}:question_answers`,
      effectiveParticipantId,
    );
    if (alreadyAnswered) {
      client.emit('answerProcessed', {
        error: 'Answer already submitted for this question',
      });
      return {
        status: 'error',
        error: 'Answer already submitted for this question',
      };
    }

    // Verify option belongs to the active question
    const currentQuestionId = await this.redisService.hget(
      `game:${pin}`,
      'questionId',
    );
    const option = await this.prismaService.option.findUnique({
      where: { id: optionId },
    });
    if (
      !option ||
      (currentQuestionId && option.questionId !== currentQuestionId)
    ) {
      client.emit('answerProcessed', {
        error: 'Option does not belong to current question',
      });
      return {
        status: 'error',
        error: 'Option does not belong to current question',
      };
    }

    // Compute authoritative elapsed time server-side (never trust client timeTaken)
    const startedAtStr = await this.redisService.hget(
      `game:${pin}`,
      'startedAt',
    );
    const startedAt = startedAtStr ? parseInt(startedAtStr, 10) : now;
    const elapsedMs = Math.max(0, now - startedAt);

    await this.redisService.hset(
      `game:${pin}:question_answers`,
      effectiveParticipantId,
      JSON.stringify({ optionId, elapsedMs }),
    );

    const answerCount = await this.redisService.hincrby(
      `game:${pin}`,
      'answers',
      1,
    );
    this.server.to(pin).emit('answerReceived', { count: answerCount });
    client.emit('answerProcessed', { status: 'submitted' });

    const totalPlayers = await this.redisService.hlen(`game:${pin}:players`);
    if (totalPlayers > 0 && answerCount >= totalPlayers) {
      await this.endQuestionPhase(pin);
    }

    return { status: 'ok' };
  }

  @SubscribeMessage('endQuestion')
  async handleEndQuestion(@MessageBody() data: { pin: string }) {
    if (!data?.pin) {
      return { status: 'error', error: 'PIN is required' };
    }
    await this.endQuestionPhase(data.pin);
    return { status: 'ok' };
  }

  // Backward-compatible alias
  @SubscribeMessage('endQuestionEarly')
  async handleEndQuestionEarly(@MessageBody() data: { pin: string }) {
    return this.handleEndQuestion(data);
  }

  @SubscribeMessage('requestLeaderboard')
  async handleRequestLeaderboard(@MessageBody() data: { pin: string }) {
    if (!data?.pin) {
      return { status: 'error', error: 'PIN is required' };
    }
    await this.showLeaderboardPhase(data.pin);
    return { status: 'ok' };
  }

  @SubscribeMessage('nextQuestionRequest')
  async handleNextQuestionRequest(@MessageBody() data: { pin: string }) {
    if (!data?.pin) {
      return { status: 'error', error: 'PIN is required' };
    }
    await this.advanceToNextQuestion(data.pin);
    return { status: 'ok' };
  }

  @SubscribeMessage('finishGameRequest')
  async handleFinishGameRequest(@MessageBody() data: { pin: string }) {
    if (!data?.pin) {
      return { status: 'error', error: 'PIN is required' };
    }
    await this.finishGame(data.pin);
    return { status: 'ok' };
  }

  private clearTimersForRoom(pin: string) {
    const activeTimer = this.roomTimers.get(pin);
    if (activeTimer) {
      clearInterval(activeTimer);
      this.roomTimers.delete(pin);
    }
    const pendingPhaseTimer = this.phaseTimers.get(pin);
    if (pendingPhaseTimer) {
      clearTimeout(pendingPhaseTimer);
      this.phaseTimers.delete(pin);
    }
  }

  private async startQuestion(
    pin: string,
    questions: Array<{
      id: string;
      text: string;
      timer: number;
      points: number;
      options: Array<{ id: string; text: string; isCorrect: boolean }>;
    }>,
    index: number,
  ) {
    this.clearTimersForRoom(pin);

    const question = questions[index];
    const startedAt = Date.now();
    const deadline = startedAt + question.timer * 1000;

    await this.redisService.hset(
      `game:${pin}`,
      'currentQuestion',
      index.toString(),
    );
    await this.redisService.hset(`game:${pin}`, 'questionId', question.id);
    await this.redisService.hset(`game:${pin}`, 'question_active', 'true');
    await this.redisService.hset(`game:${pin}`, 'phase', 'QUESTION');
    await this.redisService.hset(
      `game:${pin}`,
      'startedAt',
      startedAt.toString(),
    );
    await this.redisService.hset(
      `game:${pin}`,
      'deadline',
      deadline.toString(),
    );
    await this.redisService.hset(`game:${pin}`, 'answers', '0');
    await this.redisService.del(`game:${pin}:question_answers`);

    this.server.to(pin).emit('nextQuestion', {
      question: {
        id: question.id,
        text: question.text,
        timer: question.timer,
        points: question.points,
        options: question.options.map((o) => ({ id: o.id, text: o.text })),
      },
      index,
      total: questions.length,
      startedAt,
      deadline,
    });

    this.startQuestionTimer(pin, question.timer, deadline);
  }

  private startQuestionTimer(
    pin: string,
    timerSeconds: number,
    deadline: number,
  ) {
    const activeTimer = this.roomTimers.get(pin);
    if (activeTimer) {
      clearInterval(activeTimer);
    }

    this.server.to(pin).emit('timerTick', {
      timeLeft: timerSeconds,
      deadline,
    });

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      if (Date.now() >= deadline || remaining <= 0) {
        clearInterval(interval);
        this.roomTimers.delete(pin);
        void this.endQuestionPhase(pin);
      } else {
        this.server.to(pin).emit('timerTick', {
          timeLeft: remaining,
          deadline,
        });
      }
    }, 1000);

    this.roomTimers.set(pin, interval);
  }

  private async getTopLeaderboard(
    pin: string,
    limit = 5,
    participantsFallback: Array<{ id: string; name: string }> = [],
  ): Promise<LeaderboardEntry[]> {
    const raw = await this.redisService.zrevrange(
      `game:${pin}:leaderboard`,
      0,
      limit - 1,
      true,
    );
    const playersMap = await this.redisService.hgetall(`game:${pin}:players`);
    const fallbackNames = new Map(
      participantsFallback.map((p) => [p.id, p.name]),
    );

    const standings: LeaderboardEntry[] = [];
    for (let i = 0; i < raw.length; i += 2) {
      const pId = raw[i];
      const score = parseInt(raw[i + 1], 10);
      let name: string | undefined;

      if (playersMap[pId]) {
        name = (JSON.parse(playersMap[pId]) as RedisPlayerRecord).name;
      } else {
        name = fallbackNames.get(pId);
      }

      if (name) {
        standings.push({ id: pId, name, score });
      }
    }
    return standings;
  }

  public async endQuestionPhase(pin: string) {
    if (this.endingRooms.has(pin)) return;
    this.endingRooms.add(pin);

    try {
      const isActive = await this.redisService.hget(
        `game:${pin}`,
        'question_active',
      );
      if (isActive !== 'true') {
        return;
      }

      this.clearTimersForRoom(pin);
      await this.redisService.hset(`game:${pin}`, 'question_active', 'false');
      await this.redisService.hset(`game:${pin}`, 'phase', 'RESULT');

      const session = await this.prismaService.session.findUnique({
        where: { pin },
        include: {
          participants: true,
          quiz: {
            include: {
              questions: {
                orderBy: { order: 'asc' },
                include: { options: true },
              },
            },
          },
        },
      });
      if (!session) return;

      const currentQuestionIdxStr = await this.redisService.hget(
        `game:${pin}`,
        'currentQuestion',
      );
      const currentQuestionIdx = currentQuestionIdxStr
        ? parseInt(currentQuestionIdxStr, 10)
        : 0;
      const question = session.quiz.questions[currentQuestionIdx];
      if (!question) return;

      const correctOption = question.options.find((o) => o.isCorrect);
      const correctOptionId = correctOption?.id ?? null;

      const answers = await this.redisService.hgetall(
        `game:${pin}:question_answers`,
      );
      const playersMap = await this.redisService.hgetall(`game:${pin}:players`);

      const optionCounts: Record<string, number> = {};
      for (const opt of question.options) {
        optionCounts[opt.id] = 0;
      }

      const gradedResults: Record<
        string,
        { correct: boolean; pointsEarned: number; totalScore: number }
      > = {};

      for (const [pId, answerStr] of Object.entries(answers)) {
        try {
          const { optionId, elapsedMs } = JSON.parse(answerStr) as {
            optionId: string;
            elapsedMs: number;
          };
          if (optionId && optionCounts[optionId] !== undefined) {
            optionCounts[optionId]++;
          }

          const isCorr = Boolean(
            correctOptionId && optionId === correctOptionId,
          );
          const points = calculateQuestionScore({
            isCorrect: isCorr,
            maxPoints: question.points,
            timerSeconds: question.timer,
            elapsedMs:
              typeof elapsedMs === 'number' ? elapsedMs : question.timer * 1000,
          });

          const currentScoreStr = await this.redisService.hget(
            `game:${pin}:scores`,
            pId,
          );
          const currentScore = currentScoreStr
            ? parseInt(currentScoreStr, 10)
            : 0;
          const newScore = currentScore + points;

          await this.redisService.hset(
            `game:${pin}:scores`,
            pId,
            newScore.toString(),
          );
          await this.redisService.zadd(
            `game:${pin}:leaderboard`,
            newScore,
            pId,
          );

          gradedResults[pId] = {
            correct: isCorr,
            pointsEarned: points,
            totalScore: newScore,
          };
        } catch (err) {
          console.error('Error grading answer:', pId, err);
        }
      }

      // Ensure all connected players are initialized on the scoreboard
      for (const pStr of Object.values(playersMap)) {
        const p = JSON.parse(pStr) as RedisPlayerRecord;
        const scoreExists = await this.redisService.hget(
          `game:${pin}:scores`,
          p.id,
        );
        if (scoreExists === null) {
          await this.redisService.hset(`game:${pin}:scores`, p.id, '0');
          await this.redisService.zadd(`game:${pin}:leaderboard`, 0, p.id);
        }
      }

      const topScorers = await this.getTopLeaderboard(
        pin,
        5,
        session.participants,
      );

      this.server.to(pin).emit('questionEnded', {
        correctOptionId,
        stats: optionCounts,
        leaderboard: topScorers,
        questionIndex: currentQuestionIdx,
        totalQuestions: session.quiz.questions.length,
      });

      for (const pStr of Object.values(playersMap)) {
        try {
          const pData = JSON.parse(pStr) as RedisPlayerRecord;
          const currentScoreStr = await this.redisService.hget(
            `game:${pin}:scores`,
            pData.id,
          );
          const fallbackScore = currentScoreStr
            ? parseInt(currentScoreStr, 10)
            : 0;
          const pResult = gradedResults[pData.id] || {
            correct: false,
            pointsEarned: 0,
            totalScore: fallbackScore,
          };

          const rank = await this.redisService.zrevrank(
            `game:${pin}:leaderboard`,
            pData.id,
          );
          const playerRank = rank !== null ? rank + 1 : undefined;

          const targetSocket = this.server.sockets.sockets.get(pData.socketId);
          if (targetSocket) {
            targetSocket.emit('questionResult', {
              correct: pResult.correct,
              pointsEarned: pResult.pointsEarned,
              totalScore: pResult.totalScore,
              rank: playerRank,
              correctOptionId,
              leaderboard: topScorers,
              stats: optionCounts,
            });
          }
        } catch (err) {
          console.error('Error sending individual questionResult:', err);
        }
      }

      // Schedule automatic progression to leaderboard so the game loop advances reliably
      const timer = setTimeout(() => {
        void this.showLeaderboardPhase(pin);
      }, this.resultDisplayMs);
      this.phaseTimers.set(pin, timer);
    } finally {
      this.endingRooms.delete(pin);
    }
  }

  public async showLeaderboardPhase(pin: string) {
    const pendingTimer = this.phaseTimers.get(pin);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.phaseTimers.delete(pin);
    }

    const session = await this.prismaService.session.findUnique({
      where: { pin },
      include: {
        participants: true,
        quiz: {
          include: {
            questions: { orderBy: { order: 'asc' } },
          },
        },
      },
    });
    if (!session || session.status === 'FINISHED') return;

    const currentQuestionIdxStr = await this.redisService.hget(
      `game:${pin}`,
      'currentQuestion',
    );
    const currentQuestionIdx = currentQuestionIdxStr
      ? parseInt(currentQuestionIdxStr, 10)
      : 0;
    const isLastQuestion =
      currentQuestionIdx >= session.quiz.questions.length - 1;

    await this.redisService.hset(`game:${pin}`, 'phase', 'LEADERBOARD');
    const topScorers = await this.getTopLeaderboard(
      pin,
      5,
      session.participants,
    );

    const autoAdvanceSeconds = Math.ceil(this.leaderboardDisplayMs / 1000);
    const nextQuestionAt = Date.now() + this.leaderboardDisplayMs;

    this.server.to(pin).emit('showLeaderboard', {
      leaderboard: topScorers,
      autoAdvanceSeconds,
      nextQuestionAt,
      isLastQuestion,
    });

    const nextTimer = setTimeout(() => {
      void this.advanceToNextQuestion(pin);
    }, this.leaderboardDisplayMs);
    this.phaseTimers.set(pin, nextTimer);
  }

  public async advanceToNextQuestion(pin: string) {
    const pendingTimer = this.phaseTimers.get(pin);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.phaseTimers.delete(pin);
    }

    const session = await this.prismaService.session.findUnique({
      where: { pin },
      include: {
        quiz: {
          include: {
            questions: {
              orderBy: { order: 'asc' },
              include: { options: true },
            },
          },
        },
      },
    });
    if (!session || session.status === 'FINISHED') return;

    const currentQuestionIdxStr = await this.redisService.hget(
      `game:${pin}`,
      'currentQuestion',
    );
    const nextIdx = currentQuestionIdxStr
      ? parseInt(currentQuestionIdxStr, 10) + 1
      : 1;

    if (nextIdx >= session.quiz.questions.length) {
      await this.finishGame(pin);
      return;
    }

    await this.startQuestion(pin, session.quiz.questions, nextIdx);
  }

  public async finishGame(pin: string) {
    this.clearTimersForRoom(pin);

    const session = await this.prismaService.session.findUnique({
      where: { pin },
      include: { participants: true },
    });
    if (!session) return;

    const scoresMap = await this.redisService.hgetall(`game:${pin}:scores`);
    const playersMap = await this.redisService.hgetall(`game:${pin}:players`);
    const leaderboardData = await this.redisService.zrevrange(
      `game:${pin}:leaderboard`,
      0,
      -1,
      true,
    );

    const standingsMap = new Map<string, LeaderboardEntry>();
    for (const p of session.participants) {
      const scoreStr = scoresMap[p.id];
      standingsMap.set(p.id, {
        id: p.id,
        name: p.name,
        score: scoreStr ? parseInt(scoreStr, 10) : p.score,
      });
    }

    for (let i = 0; i < leaderboardData.length; i += 2) {
      const pId = leaderboardData[i];
      const score = parseInt(leaderboardData[i + 1], 10);
      const existing = standingsMap.get(pId);
      if (existing) {
        existing.score = score;
      } else if (playersMap[pId]) {
        const parsed = JSON.parse(playersMap[pId]) as RedisPlayerRecord;
        standingsMap.set(pId, { id: pId, name: parsed.name, score });
      }
    }

    const finalStandings = Array.from(standingsMap.values()).sort(
      (a, b) => b.score - a.score,
    );

    // Persist final scores into Postgres Participant rows
    for (const participant of finalStandings) {
      try {
        await this.prismaService.participant.updateMany({
          where: { id: participant.id },
          data: { score: participant.score },
        });
      } catch (err) {
        console.error(
          'Error saving final score in database:',
          participant.id,
          err,
        );
      }
    }

    await this.prismaService.session.update({
      where: { pin },
      data: { status: 'FINISHED' },
    });

    this.server.to(pin).emit('gameFinished', {
      podium: finalStandings.slice(0, 3),
      standings: finalStandings,
    });

    await this.redisService.del(
      `game:${pin}`,
      `game:${pin}:players`,
      `game:${pin}:sockets`,
      `game:${pin}:scores`,
      `game:${pin}:leaderboard`,
      `game:${pin}:question_answers`,
    );
  }
}
