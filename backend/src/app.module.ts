import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';
import { QuizGateway } from './quiz.gateway';
import { QuizController } from './quiz.controller';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { JwtAuthGuard } from './auth/jwt-auth.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
  ],
  controllers: [AppController, QuizController, AuthController],
  providers: [
    AppService,
    PrismaService,
    RedisService,
    QuizGateway,
    AuthService,
    JwtAuthGuard,
  ],
})
export class AppModule {}
