import { Controller, Post, Body, Get, Param, Delete } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Controller('quizzes')
export class QuizController {
  constructor(private prismaService: PrismaService) {}

  @Get()
  async getAllQuizzes() {
    return this.prismaService.quiz.findMany({
      include: {
        _count: {
          select: { questions: true }
        }
      }
    });
  }
  @Post()
  async createQuiz(@Body() data: { title: string, description: string, hostId: string, questions: any[] }) {
    let effectiveHostId = data.hostId;

    // Development Fallback: If hostId is a placeholder or missing, assign to the first available user
    if (effectiveHostId === 'admin-id' || !effectiveHostId) {
      const firstUser = await this.prismaService.user.findFirst();
      if (firstUser) {
        effectiveHostId = firstUser.id;
      } else {
        // If absolutely no users exist, create a dummy one to avoid failure
        const adminUser = await this.prismaService.user.upsert({
          where: { email: 'admin@quizblitz.com' },
          update: {},
          create: {
            email: 'admin@quizblitz.com',
            password: 'password123',
            username: 'Admin',
          },
        });
        effectiveHostId = adminUser.id;
      }
    }

    return this.prismaService.quiz.create({
      data: {
        title: data.title,
        description: data.description,
        hostId: effectiveHostId,
        questions: {
          create: data.questions.map((q, index) => ({
            text: q.text,
            timer: q.timer || 20,
            points: q.points || 1000,
            order: index,
            options: {
              create: q.options.map((o: any) => ({
                text: o.text,
                isCorrect: o.isCorrect,
              })),
            },
          })),
        },
      },
    });
  }

  @Get(':id')
  async getQuiz(@Param('id') id: string) {
    return this.prismaService.quiz.findUnique({
      where: { id },
      include: { questions: { include: { options: true } } },
    });
  }

  @Post(':id/session')
  async createSession(@Param('id') id: string) {
    const pin = Math.floor(100000 + Math.random() * 900000).toString();
    return this.prismaService.session.create({
      data: {
        quizId: id,
        pin,
        status: 'LOBBY',
      },
    });
  }

  @Delete(':id')
  async deleteQuiz(@Param('id') id: string) {
    return this.prismaService.$transaction(async (tx) => {
      // 1. Purge Sessions and their Participants
      const sessions = await tx.session.findMany({ where: { quizId: id } });
      const sessionIds = sessions.map(s => s.id);
      
      await tx.participant.deleteMany({
        where: { sessionId: { in: sessionIds } }
      });
      
      await tx.session.deleteMany({
        where: { quizId: id }
      });

      // 2. Purge Questions and their Options
      const questions = await tx.question.findMany({ where: { quizId: id } });
      const questionIds = questions.map(q => q.id);
      
      await tx.option.deleteMany({
        where: { questionId: { in: questionIds } }
      });
      
      await tx.question.deleteMany({
        where: { quizId: id }
      });

      // 3. Purge the focal Quiz entity
      return tx.quiz.delete({
        where: { id },
      });
    });
  }

  @Get('stats/overview')
  async getStats() {
    const totalQuizzes = await this.prismaService.quiz.count();
    const totalQuestions = await this.prismaService.question.count();
    const activeSessions = await this.prismaService.session.count({
      where: { status: 'IN_PROGRESS' }
    });
    return { totalQuizzes, totalQuestions, activeSessions };
  }
}
