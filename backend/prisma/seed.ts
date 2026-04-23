import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const user = await prisma.user.upsert({
    where: { email: 'admin@quizblitz.com' },
    update: {},
    create: {
      email: 'admin@quizblitz.com',
      password: 'password123', // In real app, hash this
      username: 'QuizMaster',
    },
  });

  const quiz = await prisma.quiz.create({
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
  });

  // Create an active session
  await prisma.session.create({
    data: {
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
  });
