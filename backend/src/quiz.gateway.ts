import {
  WebSocketGateway,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { RedisService } from './redis.service';
import { PrismaService } from './prisma.service';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class QuizGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(
    private redisService: RedisService,
    private prismaService: PrismaService,
  ) {}

  handleConnection(client: Socket) {
    console.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('joinRoom')
  async handleJoinRoom(
    @MessageBody() data: { pin: string; name: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { pin, name } = data;
    
    // Validate session in Redis or DB
    const session = await this.prismaService.session.findUnique({
      where: { pin },
      include: { quiz: true },
    });

    if (!session) {
      client.emit('error', 'Invalid PIN');
      return;
    }

    client.join(pin);
    
    // Add participant
    const participant = await this.prismaService.participant.create({
      data: {
        sessionId: session.id,
        name,
      },
    });

    // Update Redis state
    await this.redisService.hset(`game:${pin}:players`, client.id, JSON.stringify({ id: participant.id, name }));
    
    // Notify room
    this.server.to(pin).emit('playerJoined', { id: participant.id, name });
    
    return { status: 'ok', participantId: participant.id };
  }

  @SubscribeMessage('startQuiz')
  async handleStartQuiz(
    @MessageBody() data: { pin: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { pin } = data;
    
    // Fetch quiz questions
    const session = await this.prismaService.session.findUnique({
      where: { pin },
      include: { quiz: { include: { questions: { include: { options: true } } } } },
    });

    if (!session) return;

    // Change status
    await this.prismaService.session.update({
      where: { pin },
      data: { status: 'IN_PROGRESS' },
    });

    // Update Redis
    await this.redisService.hset(`game:${pin}`, 'status', 'IN_PROGRESS');
    await this.redisService.hset(`game:${pin}`, 'currentQuestion', '0');

    // Emit first question
    const firstQuestion = session.quiz.questions[0];
    this.server.to(pin).emit('nextQuestion', {
      question: {
        text: firstQuestion.text,
        timer: firstQuestion.timer,
        options: firstQuestion.options.map(o => ({ id: o.id, text: o.text })),
      },
      index: 0,
      total: session.quiz.questions.length,
    });
  }

  @SubscribeMessage('submitAnswer')
  async handleSubmitAnswer(
    @MessageBody() data: { pin: string; participantId: string; optionId: string; timeTaken: number },
    @ConnectedSocket() client: Socket,
  ) {
    const { pin, participantId, optionId, timeTaken } = data;

    // Validate answer
    const option = await this.prismaService.option.findUnique({
      where: { id: optionId },
      include: { question: true },
    });

    if (!option) return;

    if (option.isCorrect) {
      // Calculate score based on time
      const maxPoints = option.question.points;
      const score = Math.max(0, Math.floor(maxPoints * (1 - timeTaken / (option.question.timer * 1000))));
      
      // Update score in Redis
      const currentScore = await this.redisService.hget(`game:${pin}:scores`, participantId);
      const newScore = (currentScore ? parseInt(currentScore) : 0) + score;
      await this.redisService.hset(`game:${pin}:scores`, participantId, newScore.toString());
      await this.redisService.zadd(`game:${pin}:leaderboard`, newScore, participantId);
    }

    // Track total answers for this question
    const answerCount = await this.redisService.getRedisClient().incr(`game:${pin}:answers`);
    this.server.to(pin).emit('answerReceived', { count: answerCount });

    // Fetch and broadcast top 5 leaderboard
    const leaderboard = await this.redisService.zrevrange(`game:${pin}:leaderboard`, 0, 4, true);
    // Transform flat array [id1, score1, id2, score2] to objects
    const topScorers: { name: string; score: number }[] = [];
    for (let i = 0; i < leaderboard.length; i += 2) {
      const pId = leaderboard[i];
      const pData = await this.redisService.hget(`game:${pin}:players`, pId);
      if (pData) {
        topScorers.push({
          name: JSON.parse(pData).name,
          score: parseInt(leaderboard[i + 1]),
        });
      }
    }
    this.server.to(pin).emit('leaderboardUpdate', topScorers);

    client.emit('answerProcessed', { correct: option.isCorrect });
  }

  @SubscribeMessage('hostJoin')
  async handleHostJoin(
    @MessageBody() data: { pin: string },
    @ConnectedSocket() client: Socket,
  ) {
    client.join(data.pin);
    return { status: 'ok' };
  }
}
