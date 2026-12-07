import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import type { AuthenticatedRequest } from './auth/jwt-auth.guard';
import { CreateQuizDto } from './dto/create-quiz.dto';

@Controller('quizzes')
export class QuizController {
  constructor(private prismaService: PrismaService) {}

  @Get()
  async getAllQuizzes() {
    return this.prismaService.quiz.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { questions: true },
        },
      },
    });
  }

  @Get('stats/overview')
  async getStats() {
    const totalQuizzes = await this.prismaService.quiz.count();
    const totalQuestions = await this.prismaService.question.count();
    const activeSessions = await this.prismaService.session.count({
      where: { status: 'IN_PROGRESS' },
    });
    return { totalQuizzes, totalQuestions, activeSessions };
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  async createQuiz(
    @Body() data: CreateQuizDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const effectiveHostId = req.user.sub;

    return this.prismaService.quiz.create({
      data: {
        title: data.title,
        description: data.description,
        hostId: effectiveHostId,
        questions: {
          create: data.questions.map((q, index) => ({
            text: q.text,
            timer: q.timer ?? 20,
            points: q.points ?? 1000,
            order: index,
            options: {
              create: q.options.map((o) => ({
                text: o.text,
                isCorrect: o.isCorrect,
              })),
            },
          })),
        },
      },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { options: true },
        },
      },
    });
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  async getQuiz(@Param('id') id: string) {
    const quiz = await this.prismaService.quiz.findUnique({
      where: { id },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { options: true },
        },
      },
    });
    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }
    return quiz;
  }

  @Post(':id/session')
  @UseGuards(JwtAuthGuard)
  async createSession(@Param('id') id: string) {
    const quiz = await this.prismaService.quiz.findUnique({ where: { id } });
    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    let pin = Math.floor(100000 + Math.random() * 900000).toString();
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await this.prismaService.session.findUnique({
        where: { pin },
      });
      if (!existing) break;
      pin = Math.floor(100000 + Math.random() * 900000).toString();
    }

    return this.prismaService.session.create({
      data: {
        quizId: id,
        pin,
        status: 'LOBBY',
      },
    });
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  async deleteQuiz(@Param('id') id: string) {
    const quiz = await this.prismaService.quiz.findUnique({ where: { id } });
    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    return this.prismaService.$transaction(async (tx) => {
      const sessions = await tx.session.findMany({ where: { quizId: id } });
      const sessionIds = sessions.map((s) => s.id);

      await tx.participant.deleteMany({
        where: { sessionId: { in: sessionIds } },
      });

      await tx.session.deleteMany({
        where: { quizId: id },
      });

      const questions = await tx.question.findMany({ where: { quizId: id } });
      const questionIds = questions.map((q) => q.id);

      await tx.option.deleteMany({
        where: { questionId: { in: questionIds } },
      });

      await tx.question.deleteMany({
        where: { quizId: id },
      });

      return tx.quiz.delete({
        where: { id },
      });
    });
  }
}
