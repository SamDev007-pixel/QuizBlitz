import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';
import { QuizGateway } from './quiz.gateway';
import { QuizController } from './quiz.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
  ],
  controllers: [AppController, QuizController],
  providers: [AppService, PrismaService, RedisService, QuizGateway],
})
export class AppModule {}
