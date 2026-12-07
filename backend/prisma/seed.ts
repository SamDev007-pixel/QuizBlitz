import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as bcrypt from 'bcryptjs';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const hashedPassword = await bcrypt.hash('password123', 10);

  const user = await prisma.user.upsert({
    where: { email: 'admin@quizblitz.com' },
    update: {
      password: hashedPassword,
      username: 'QuizMaster',
    },
    create: {
      email: 'admin@quizblitz.com',
      password: hashedPassword,
      username: 'QuizMaster',
    },
  });

  const existingQuiz = await prisma.quiz.findFirst({
    where: {
      title: 'JavaScript Mastery',
      hostId: user.id,
    },
  });

  const quiz =
    existingQuiz ??
    (await prisma.quiz.create({
      data: {
        title: 'JavaScript Mastery',
        description: 'Test your knowledge on modern JavaScript (ES6+)',
        hostId: user.id,
        questions: {
          create: [
            {
              text: 'What is the correct way to declare a variable that cannot be reassigned?',
              timer: 20,
              points: 1000,
              order: 0,
              options: {
                create: [
                  { text: 'let', isCorrect: false },
                  { text: 'var', isCorrect: false },
                  { text: 'const', isCorrect: true },
                  { text: 'static', isCorrect: false },
                ],
              },
            },
            {
              text: 'Which operator is used to check both value and type?',
              timer: 20,
              points: 1000,
              order: 1,
              options: {
                create: [
                  { text: '==', isCorrect: false },
                  { text: '===', isCorrect: true },
                  { text: '!=', isCorrect: false },
                  { text: '=', isCorrect: false },
                ],
              },
            },
          ],
        },
      },
    }));

  await prisma.session.upsert({
    where: { pin: '123456' },
    update: {},
    create: {
      quizId: quiz.id,
      pin: '123456',
      status: 'LOBBY',
    },
  });

  console.log('Seed data created successfully');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
