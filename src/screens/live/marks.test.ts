import { expect, test } from 'vitest';
import { premades, seenBefore, type Past } from './LiveGame';

const g = (gameId: number, teamId: number, win = true) => ({ gameId, teamId, win, at: gameId, queueId: 450, championId: 1, k: 0, d: 0, a: 0 }) as Past;

test('dupla: duas partidas no mesmo time; uma só, ou em times opostos, não conta', () => {
  const h: Record<string, Past[]> = { a: [g(1, 100), g(2, 100)], b: [g(1, 100), g(2, 100)], c: [g(1, 100), g(2, 200)] };
  const marks = premades([['a', 'b', 'c']], (p) => h[p] ?? []);
  expect([...marks.keys()]).toEqual(['a', 'b']);
  expect(marks.get('a')).toEqual({ group: 1, size: 2 });
});

test('já visto: vale a partida em comum mais nova, do meu ponto de vista', () => {
  expect(seenBefore([g(1, 100, true), g(2, 100, false)], [g(1, 100), g(2, 200)])).toEqual({ ally: false, win: false });
  expect(seenBefore([g(1, 100)], [g(9, 100)])).toBeNull();
});
