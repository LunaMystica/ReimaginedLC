import { expect, test } from 'vitest';
import { favouritesFirst, randomSkinId, sanitizePrefs } from './prefs';

test('sorteio: favoritas primeiro, depois as não padrão, sem repetir a atual', () => {
  const ids = [103000, 103001, 103002];
  expect(randomSkinId(ids, [103002], 0, () => 0)).toBe(103002);
  expect(randomSkinId(ids, [], 0, () => 0)).toBe(103001);
  expect(randomSkinId(ids, [], 103001, () => 0)).toBe(103002);
  expect(randomSkinId([103000], [], 103000)).toBe(103000);
  expect(randomSkinId([], [])).toBeNull();
});

test('favoritas vêm na frente e montagens inválidas são descartadas', () => {
  expect(favouritesFirst([{ id: 1 }, { id: 2 }, { id: 3 }], [3]).map((s) => s.id)).toEqual([3, 1, 2]);
  const p = sanitizePrefs({ qpPresets: [{ name: 'ok', slots: [{ championId: 1, positionPreference: 'TOP' }] }, { name: 'x', slots: [] }, 5] });
  expect(p.qpPresets.map((x) => x.name)).toEqual(['ok']);
});
