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

test('histórico: clicar na partida abre os jogadores, e clicar de novo fecha', async () => {
  setLocale('pt_BR');
  const game = { gameId: 7, queueId: 450, gameCreation: 1, gameDuration: 900, participants: [{ participantId: 1, teamId: 100, championId: 1, stats: { win: true, kills: 1, deaths: 2, assists: 3 } }], participantIdentities: [{ participantId: 1, player: { gameName: 'Zeca', tagLine: 'EUW' } }] };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const body = String(url).includes('/games/7') ? game : { games: { games: [game] } };
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
  }));
  const root = document.createElement('div');
  const lcu = {
    gameflowPhase: { value: ready('None') },
    gameflowSession: { value: ready(null) },
    regionLocale: { value: ready({ region: 'EUW' }) },
    chatMe: { value: ready({ puuid: 'x', gameName: 'Fulano', gameTag: 'EUW' }) },
    game: { champions: () => Promise.resolve(new Map()) },
    queues: { value: ready([]) },
  } as unknown as Lcu;
  const wait = () => new Promise((r) => setTimeout(r, 20));
  render(<LiveGame lcu={lcu} open={vi.fn()} />, root);
  await wait();
  const row = () => root.querySelector<HTMLButtonElement>('button.rlc-hist-row')!;
  row().click();
  await wait();
  expect(row().getAttribute('aria-expanded')).toBe('true');
  expect(root.querySelector('.rlc-hist-players')!.textContent).toContain('Zeca#EUW');
  row().click();
  await wait();
  expect(root.querySelector('.rlc-hist-players')).toBeNull();
  render(null, root);
  vi.unstubAllGlobals();
});

test('Arena: sem jogador repetido e, com mais de 10, uma grade única', async () => {
  setLocale('pt_BR');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
  const players = Array.from({ length: 12 }, (_, i) => ({ puuid: `p${i}`, championId: i + 1 }));
  const gameData = { queue: { id: 1700 }, teamOne: [...players, { puuid: 'p0', championId: 99 }], teamTwo: [{ puuid: 'velho', championId: 50 }], playerChampionSelections: players };
  const lcu = {
    gameflowPhase: { value: ready('InProgress') },
    gameflowSession: { value: ready({ gameData }) },
    regionLocale: { value: ready({ region: 'EUW' }) },
    chatMe: { value: ready({ puuid: 'p0', gameName: 'Fulano', gameTag: 'EUW' }) },
    game: { champions: () => Promise.resolve(new Map()) },
    queues: { value: ready([]) },
  } as unknown as Lcu;
  const root = document.createElement('div');
  render(<LiveGame lcu={lcu} open={vi.fn()} />, root);
  await new Promise((r) => setTimeout(r, 20));
  expect(root.querySelectorAll('.rlc-live-team')).toHaveLength(1);
  expect(root.querySelectorAll('.rlc-live-row')).toHaveLength(12);
  expect(root.querySelector('img[src$="/99.png"]')).toBeNull();
  // O que sobrou em teamTwo da partida anterior não aparece.
  expect(root.querySelector('img[src$="/50.png"]')).toBeNull();
  render(null, root);
  vi.unstubAllGlobals();
});
