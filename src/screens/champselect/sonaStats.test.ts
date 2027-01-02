import { expect, test } from 'vitest';
import { fromMySona, ownSona, sonaNotice } from './sonaStats';

const body = 'Sona ♫ Team pool, last 50 games in this mode:\nF1: 🐴 Low|WR48.0%|KDA2.92|Score5.1';

test('só a minha mensagem do Sona é lida; conversa comum e a dos outros ficam no chat', () => {
  expect(ownSona({ body, type: 'celebration' }, 'eu')!.rows.get(1)).toEqual({ title: '🐴 Low', winRate: '48.0%', kda: '2.92', score: '5.1', hex: false });
  expect(ownSona({ body, type: 'chat', fromPuuid: 'eu' }, 'eu')).not.toBeNull();
  expect(ownSona({ body, type: 'chat', fromPuuid: 'outro' }, 'eu')).toBeNull();
  expect(ownSona({ body: 'Sona ♫ oi', type: 'celebration' }, 'eu')).toBeNull();
});

test('avisos do Sona saem sem a assinatura; conversa dos outros não conta', () => {
  expect(sonaNotice({ body: 'Senna build ready - Sona', type: 'celebration' }, 'eu')).toBe('Senna build ready');
  expect(sonaNotice({ body: 'Sona ♫   This game: Blue', type: 'celebration' }, 'eu')).toBe('This game: Blue');
  expect(sonaNotice({ body: 'oi - Sona', type: 'chat', fromPuuid: 'outro' }, 'eu')).toBeNull();
  expect(fromMySona({ body, type: 'celebration' }, 'eu')).toBe(true);
  expect(fromMySona({ body: 'gl hf', type: 'chat', fromPuuid: 'eu' }, 'eu')).toBe(false);
});
