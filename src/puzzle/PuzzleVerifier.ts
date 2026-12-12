import { PuzzleManager } from './PuzzleManager';
import { PUZZLE_LEVELS } from './PuzzleLevels';
import type { PuzzleLevel, Quotas } from './PuzzleTypes';
export interface PuzzleResult {
  id: number;
  title: string;
  pass: boolean;
  ticks: number;
  remaining: Quotas;
  reason?: string;
}
export function verifyPuzzle(level: PuzzleLevel): PuzzleResult {
  const p = new PuzzleManager();
  let reason: string | undefined;
  try {
    p.loadLevel(level);
    p.start();
    const actions = [...level.solutionSteps].sort((a, b) => a.tick - b.tick);
    let cursor = 0;
    while (p.status === 'running' && p.elapsed < 2000) {
      while (cursor < actions.length && actions[cursor].tick === p.elapsed) {
        const a = actions[cursor++];
        if (!p.toolLine(a.tool, a.x1, a.y1, a.x2, a.y2, a.radius)) {
          reason = 'Rejected ' + a.tool + ' at tick ' + a.tick;
          break;
        }
      }
      if (reason) break;
      p.step();
    }
    if (!reason && p.status === 'won' && cursor !== actions.length)
      reason = 'Objectives activated before all reference actions were applied';
    if (!reason && p.status !== 'won')
      reason = 'Objectives not satisfied within ' + p.elapsed + ' ticks';
  } catch (e) {
    reason = String(e);
  } finally {
    p.dispose();
  }
  return {
    id: level.id,
    title: level.title,
    pass: !reason,
    ticks: p.elapsed,
    remaining: { ...p.remaining },
    ...(reason ? { reason } : {}),
  };
}
export async function verifyAllPuzzles() {
  const results: PuzzleResult[] = [];
  for (const level of PUZZLE_LEVELS) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    results.push(verifyPuzzle(level));
  }
  return { passed: results.every((r) => r.pass), results };
}
