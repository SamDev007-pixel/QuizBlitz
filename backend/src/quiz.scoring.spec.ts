import { calculateQuestionScore } from './quiz.scoring';

describe('calculateQuestionScore', () => {
  it('returns 0 for incorrect answers regardless of speed', () => {
    expect(
      calculateQuestionScore({
        isCorrect: false,
        maxPoints: 1000,
        timerSeconds: 20,
        elapsedMs: 100,
      }),
    ).toBe(0);
  });

  it('returns full maxPoints when answered instantaneously (elapsedMs = 0)', () => {
    expect(
      calculateQuestionScore({
        isCorrect: true,
        maxPoints: 1000,
        timerSeconds: 20,
        elapsedMs: 0,
      }),
    ).toBe(1000);
  });

  it('scales linearly with server-computed elapsed time', () => {
    expect(
      calculateQuestionScore({
        isCorrect: true,
        maxPoints: 1000,
        timerSeconds: 20,
        elapsedMs: 10000,
      }),
    ).toBe(500);
  });

  it('clamps negative elapsedMs to 0 so score cannot exceed maxPoints', () => {
    expect(
      calculateQuestionScore({
        isCorrect: true,
        maxPoints: 1000,
        timerSeconds: 20,
        elapsedMs: -5000,
      }),
    ).toBe(1000);
  });

  it('clamps score >= 0 when elapsedMs exceeds timer duration', () => {
    expect(
      calculateQuestionScore({
        isCorrect: true,
        maxPoints: 1000,
        timerSeconds: 20,
        elapsedMs: 25000,
      }),
    ).toBe(0);
  });
});
