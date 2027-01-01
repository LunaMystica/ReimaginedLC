import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { fakeLcu } from '../../test/fixtures';
import { editedPage, QuickPlayEditor, type Slot } from './QuickPlay';
import { setPrefs } from '../../shell/prefs';

const page = (id: number, lastModified: number, o: object = {}) => ({ id, name: `P${id}`, isValid: true, lastModified, selectedPerkIds: [8005, 9111], primaryStyleId: 8000, subStyleId: 8100, ...o });

afterEach(() => vi.unstubAllGlobals());

test('página criada ou alterada no editor é a que a vaga passa a usar; nada mudou, nada muda', () => {
  const before = [page(1, 10), page(2, 20)];
  expect(editedPage(before, before)).toBeNull();
  expect(editedPage(before, [page(1, 10), page(2, 25)])!.id).toBe(2);
  expect(editedPage(before, [...before, page(3, 30)])!.id).toBe(3);
  // Página nova ainda incompleta (inválida): não vai para a vaga.
  expect(editedPage(before, [...before, page(4, 40, { isValid: false })])).toBeNull();
});

test('lápis abre o editor de runas; ao fechar, a vaga recebe a página que mudou', async () => {
  setLocale('pt_BR');
  let pages = [page(1, 10)];
  const puts: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/lol-perks/v1/pages') return new Response(JSON.stringify(pages));
    if (url === '/lol-lobby/v1/lobby/members/localMember/player-slots' && init?.method === 'PUT') {
      puts.push(JSON.parse(String(init.body)));
      return new Response('');
    }
    return new Response('null');
  });
  const slots: Slot[] = [{ championId: 103, skinId: 103000, positionPreference: 'MIDDLE', perks: '', spell1: 4, spell2: 14 }];
  const root = document.body.appendChild(document.createElement('div'));
  await act(async () => render(<QuickPlayEditor lcu={fakeLcu()} slots={slots} queueId={480} summonerId={1} initial={0} onClose={() => {}} />, root));
  const pencil = () => root.querySelector<HTMLButtonElement>('button[aria-label="Editar ou criar runas"]');
  await vi.waitFor(() => expect(pencil()).not.toBeNull());
  await act(async () => pencil()!.click());
  // O editor vem por import() sob demanda: com a suíte inteira rodando, a primeira carga passa de 1 s.
  await vi.waitFor(() => expect(root.querySelector('.rlc-re')).not.toBeNull(), { timeout: 10000 });
  // Criou uma página no editor e fechou. O Escape do editor é ligado num efeito que roda depois da pintura (até 100 ms
  // sob carga): repete a tecla até ele fechar, em vez de esperar um tempo fixo.
  pages = [page(1, 10), page(7, 50, { selectedPerkIds: [8112, 8139], primaryStyleId: 8100, subStyleId: 8300 })];
  await vi.waitFor(
    async () => {
      if (root.querySelector('.rlc-re')) await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
      expect(root.querySelector('.rlc-re')).toBeNull();
    },
    { timeout: 5000 },
  );
  await vi.waitFor(() => expect(puts).toHaveLength(1), { timeout: 5000 });
  expect((puts[0] as Slot[])[0]!.perks).toBe(JSON.stringify({ perkIds: [8112, 8139], perkStyle: 8100, perkSubStyle: 8300 }));
  render(null, root);
  root.remove();
  // Limite do teste acima das esperas de dentro (10 s + 5 s): a primeira carga do editor sob a suíte inteira passava dos 5 s padrão.
}, 20000);

test('a aba Skin mostra as skins possuídas no painel grande e grava a escolhida na vaga', async () => {
  setLocale('pt_BR');
  const puts: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/lol-champions/v1/inventories/1/champions/103/skins')
      return new Response(JSON.stringify([{ id: 103000, name: 'Padrão' }, { id: 103001, name: 'Outra', ownership: { owned: true } }, { id: 103002, name: 'Sem posse', ownership: { owned: false } }]));
    if (init?.method === 'PUT') puts.push(JSON.parse(String(init.body)));
    return new Response('null');
  });
  const slots: Slot[] = [{ championId: 103, skinId: 103000, positionPreference: 'MIDDLE', perks: '', spell1: 4, spell2: 14 }];
  const root = document.body.appendChild(document.createElement('div'));
  await act(async () => render(<QuickPlayEditor lcu={fakeLcu()} slots={slots} queueId={480} summonerId={1} initial={0} onClose={() => {}} />, root));
  await act(async () => [...root.querySelectorAll<HTMLButtonElement>('.rlc-qp-view button')][1]!.click());
  await vi.waitFor(() => expect(root.querySelectorAll('.rlc-qp-skin-pick')).toHaveLength(2));
  await act(async () => root.querySelectorAll<HTMLButtonElement>('.rlc-qp-skin-pick')[1]!.click());
  await vi.waitFor(() => expect(puts).toHaveLength(1));
  expect((puts[0] as Slot[])[0]!.skinId).toBe(103001);
  render(null, root);
  root.remove();
});

test('croma possuída é escolhida na vaga; salvar e aplicar uma montagem grava as duas vagas', async () => {
  setLocale('pt_BR');
  const puts: Slot[][] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/lol-champions/v1/inventories/1/champions/103/skins')
      return new Response(JSON.stringify([{ id: 103001, name: 'Outra', ownership: { owned: true }, chromas: [{ id: 103002, name: 'Croma', chromaPath: '/c/croma.png', ownership: { owned: true } }, { id: 103003, name: 'Sem posse', ownership: { owned: false } }] }]));
    if (init?.method === 'PUT') puts.push(JSON.parse(String(init.body)));
    return new Response('null');
  });
  const slot = { championId: 103, skinId: 103000, positionPreference: 'MIDDLE', perks: '', spell1: 4, spell2: 14 };
  const slots: Slot[] = [slot, { ...slot, championId: 40, positionPreference: 'TOP' }];
  const root = document.body.appendChild(document.createElement('div'));
  await act(async () => render(<QuickPlayEditor lcu={fakeLcu()} slots={slots} queueId={480} summonerId={1} initial={0} onClose={() => {}} />, root));
  await act(async () => [...root.querySelectorAll<HTMLButtonElement>('.rlc-qp-view button')][1]!.click());
  await vi.waitFor(() => expect(root.querySelectorAll('.rlc-qp-chromas button')).toHaveLength(1));
  await act(async () => root.querySelector<HTMLButtonElement>('.rlc-qp-chromas button')!.click());
  await vi.waitFor(() => expect(puts).toHaveLength(1));
  expect(puts[0]![0]!.skinId).toBe(103002);
  // Passar o mouse na croma mostra ela no cartão; Prévia abre a tela cheia.
  await act(async () => void root.querySelector('.rlc-qp-chromas button')!.dispatchEvent(new MouseEvent('mouseenter')));
  expect(root.querySelector('.rlc-qp-skin-pick img')!.getAttribute('src')).toBe('/c/croma.png');
  await act(async () => root.querySelector<HTMLButtonElement>('.rlc-qp-skin-view')!.click());
  expect(document.querySelector('.rlc-pv')).not.toBeNull();
  await act(async () => document.querySelector<HTMLButtonElement>('.rlc-pv-x')!.click());
  await act(async () => root.querySelector<HTMLButtonElement>('.rlc-qp-preset-save')!.click());
  await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>('.rlc-qp-preset button')!.disabled).toBe(false));
  await act(async () => root.querySelector<HTMLButtonElement>('.rlc-qp-preset button')!.click());
  await vi.waitFor(() => expect(puts).toHaveLength(2));
  expect(puts[1]!.map((s) => s.championId)).toEqual([103, 40]);
  render(null, root);
  root.remove();
});

test('em uma tela (opção): campeões e skins aparecem juntos, sem abas; desligada, continuam as abas', async () => {
  setLocale('pt_BR');
  vi.stubGlobal('fetch', async (url: string) =>
    new Response(url.endsWith('/champions/103/skins') ? JSON.stringify([{ id: 103000, name: 'Ahri', ownership: { owned: true } }]) : 'null'),
  );
  const slots: Slot[] = [{ championId: 103, skinId: 103000, positionPreference: 'MIDDLE', perks: '', spell1: 4, spell2: 14 }];
  const root = document.body.appendChild(document.createElement('div'));
  const draw = () => act(async () => render(<QuickPlayEditor lcu={fakeLcu()} slots={slots} queueId={480} summonerId={1} initial={0} onClose={() => {}} />, root));
  await draw();
  expect(root.querySelector('.rlc-qp-view')).not.toBeNull();
  expect(root.querySelector('.rlc-qp-skins')).toBeNull();
  setPrefs({ qpOnePage: true });
  await draw();
  await vi.waitFor(() => expect(root.querySelector('.rlc-qp-skins .rlc-qp-skin')).not.toBeNull());
  expect(root.querySelector('.rlc-qp-grid')).not.toBeNull();
  expect(root.querySelector('.rlc-qp-view')).toBeNull();
  setPrefs({ qpOnePage: false });
  render(null, root);
  root.remove();
});
