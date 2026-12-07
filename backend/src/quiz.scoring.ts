export interface ScoreCalculationInput {
  isCorrect: boolean;
  maxPoints: number;
  timerSeconds: number;
  elapsedMs: number;
}

/**
 * Computes time-weighted points for a single question answer.
 * Clamps elapsed time >= 0 and resulting points >= 0.
 */
export function calculateQuestionScore(input: ScoreCalculationInput): number {
  const { isCorrect, maxPoints, timerSeconds, elapsedMs } = input;
  if (!isCorrect || maxPoints <= 0 || timerSeconds <= 0) {
    return 0;
  }

  const safeElapsedMs = Math.max(0, elapsedMs);
  const totalDurationMs = timerSeconds * 1000;
  const rawScore = Math.floor(
    maxPoints * (1 - safeElapsedMs / totalDurationMs),
  );
  return Math.max(0, rawScore);
}
