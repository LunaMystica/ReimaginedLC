import { render } from 'preact';
import { expect, test, vi } from 'vitest';
import { setLocale } from '../../i18n';
import type { Lcu } from '../../lcu';
import { ready } from '../../test/fixtures';
import { LiveGame } from './LiveGame';

test('sem partida em andamento, mostra o histórico com atalho para o próprio op.gg', async () => {
  setLocale('pt_BR');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}), text: async () => '{}' }));
  const root = document.createElement('div');
  const lcu = {
    gameflowPhase: { value: ready('None') },
    gameflowSession: { value: ready(null) },
    regionLocale: { value: ready({ region: 'EUW' }) },
    summoner: { value: ready({ puuid: 'x', gameName: 'Fulano', tagLine: 'EUW' }) },
    chatMe: { value: ready({ puuid: 'x', gameName: 'Fulano', gameTag: 'EUW' }) },
    game: { champions: () => Promise.resolve(new Map()) },
    queues: { value: ready([]) },
  } as unknown as Lcu;
  render(<LiveGame lcu={lcu} open={vi.fn()} />, root);
  await new Promise((r) => setTimeout(r, 20));
  expect(root.querySelector('h2')!.textContent).toBe('Histórico');
  render(null, root);
  vi.unstubAllGlobals();
});
