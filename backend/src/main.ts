import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors(); // Already fixed typo before
  const port = process.env.PORT || 8080;
  await app.listen(port, '0.0.0.0');
  console.log(`NESTJS BACKEND IS ACTIVE ON PORT: ${port}`);
}
bootstrap();
