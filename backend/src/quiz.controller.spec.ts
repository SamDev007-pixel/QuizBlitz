import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { QuizController } from './quiz.controller';
import { AuthService } from './auth/auth.service';
import { AuthController } from './auth/auth.controller';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { PrismaService } from './prisma.service';
import type { AuthenticatedRequest } from './auth/jwt-auth.guard';
import type { ExecutionContext } from '@nestjs/common';

describe('QuizController & Auth', () => {
  describe('AuthService & AuthController', () => {
    it('authenticates hashed admin password and verifies JWT via guard', async () => {
      const hashedPassword = await bcrypt.hash('password123', 6);
      const mockPrisma = {
        user: {
          findUnique: jest.fn(
            ({ where }: { where: { email?: string; id?: string } }) => {
              if (
                where.email === 'admin@quizblitz.com' ||
                where.id === 'user-1'
              ) {
                return Promise.resolve({
                  id: 'user-1',
                  email: 'admin@quizblitz.com',
                  password: hashedPassword,
                  username: 'QuizMaster',
                  createdAt: new Date(),
                });
              }
              return Promise.resolve(null);
            },
          ),
        },
      };

      const authService = new AuthService(
        mockPrisma as unknown as PrismaService,
      );
      const authController = new AuthController(authService);

      const loginResult = await authController.login({
        email: 'admin@quizblitz.com',
        password: 'password123',
      });
      expect(loginResult.accessToken).toBeTruthy();
      expect(loginResult.user).toEqual({
        id: 'user-1',
        email: 'admin@quizblitz.com',
        username: 'QuizMaster',
      });

      await expect(
        authController.login({
          email: 'admin@quizblitz.com',
          password: 'wrong-password',
        }),
      ).rejects.toThrow(UnauthorizedException);

      // Guard accepts valid Bearer token
      const guard = new JwtAuthGuard();
      const mockReq: { headers: Record<string, string>; user?: unknown } = {
        headers: { authorization: `Bearer ${loginResult.accessToken}` },
      };
      const ctx = {
        switchToHttp: () => ({ getRequest: () => mockReq }),
      } as unknown as ExecutionContext;
      expect(guard.canActivate(ctx)).toBe(true);

      const me = await authController.me(
        mockReq as unknown as AuthenticatedRequest,
      );
      expect(me.email).toBe('admin@quizblitz.com');

      // Guard rejects missing token
      const badCtx = {
        switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }),
      } as unknown as ExecutionContext;
      expect(() => guard.canActivate(badCtx)).toThrow(UnauthorizedException);
    });
  });

  describe('QuizController', () => {
    it('creates a quiz with authenticated hostId and launches a LOBBY session', async () => {
      const quizzes: Array<{ id: string; title: string; hostId: string }> = [];
      const sessions: Array<{
        id: string;
        quizId: string;
        pin: string;
        status: string;
      }> = [];

      const mockPrisma = {
        quiz: {
          findMany: jest.fn(() => Promise.resolve(quizzes)),
          findUnique: jest.fn(({ where }: { where: { id: string } }) =>
            Promise.resolve(quizzes.find((q) => q.id === where.id) ?? null),
          ),
          create: jest.fn(
            ({ data }: { data: { title: string; hostId: string } }) => {
              const q = {
                id: `quiz-${quizzes.length + 1}`,
                title: data.title,
                hostId: data.hostId,
              };
              quizzes.push(q);
              return Promise.resolve(q);
            },
          ),
        },
        session: {
          findUnique: jest.fn(({ where }: { where: { pin: string } }) =>
            Promise.resolve(sessions.find((s) => s.pin === where.pin) ?? null),
          ),
          create: jest.fn(
            ({
              data,
            }: {
              data: { quizId: string; pin: string; status: string };
            }) => {
              const s = { id: 'sess-1', ...data };
              sessions.push(s);
              return Promise.resolve(s);
            },
          ),
        },
      };

      const controller = new QuizController(
        mockPrisma as unknown as PrismaService,
      );
      const req = {
        user: {
          sub: 'user-1',
          email: 'admin@quizblitz.com',
          username: 'QuizMaster',
        },
      } as AuthenticatedRequest;

      const created = await controller.createQuiz(
        {
          title: 'Security Quiz',
          description: 'Auth test',
          questions: [
            {
              text: 'Is JWT signed?',
              timer: 20,
              points: 1000,
              options: [
                { text: 'Yes', isCorrect: true },
                { text: 'No', isCorrect: false },
              ],
            },
          ],
        },
        req,
      );
      expect(created.hostId).toBe('user-1');

      const session = await controller.createSession(created.id);
      expect(session.status).toBe('LOBBY');
      expect(session.pin).toMatch(/^\d{6}$/);

      await expect(controller.createSession('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
