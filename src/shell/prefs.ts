import type { LolLobbyQuickPlayPresetSlotDto } from '../lcu/types';
import { signal } from '@preact/signals';
import { readSetting, writeSetting } from './storage';

/** Estilo do aviso de partida encontrada. */
export type ReadyStyle = 'iris' | 'curtain' | 'wave' | 'band' | 'card' | 'cinema';

export interface QpPreset {
  name: string;
  slots: LolLobbyQuickPlayPresetSlotDto[];
}
/** Máximo de montagens salvas do Jogo Rápido. */
export const MAX_PRESETS = 8;

export interface Prefs {
  /** Transições: completa, reduzida (só esmaecer) ou desligada. */
  motion: 'full' | 'reduced' | 'off';
  /** Vídeo de fundo toca (desligado, fica parado no primeiro quadro). */
  video: boolean;
  /** Idioma da camada; `auto` segue o client. */
  locale: 'auto' | 'pt' | 'en';
  /** Camada ao abrir o client: ligada, desligada ou como ficou da última vez (null). */
  openOnStart: boolean | null;
  /** Som de clique em botões e abas, e volume de 0 a 1. */
  clicks: boolean;
  clickVolume: number;
  /** Animação de partida encontrada e de entrada no lobby. */
  readyCheckAnim: boolean;
  /** Estilo do aviso de partida encontrada (a íris é o padrão). */
  readyCheckStyle: ReadyStyle;
  lobbyAnim: boolean;
  /** Jogo Rápido: campeões e skins na mesma tela, em vez de abas. */
  qpOnePage: boolean;
  /** Runas recomendadas (OP.GG) na seleção; usar a matchup; aplicar sozinho ao confirmar o campeão. */
  runesAuto: boolean;
  runesMatchup: boolean;
  runesApplyOnLock: boolean;
  /** Fundo do perfil pode ser a splash de qualquer skin, mesmo não possuída. */
  allSplashes: boolean;
  /** Aceitar a partida sozinho, depois de `acceptDelay` segundos (0 a 10). */
  autoAccept: boolean;
  acceptDelay: number;
  /** Manter o status do chat em offline, inclusive em partida. */
  appearOffline: boolean;
  /** Gaveta de amigos fixa aberta (recolhe só na seleção de campeões); as telas encolhem para caber ao lado. */
  socialPinned: boolean;
  /** Modo leve para PCs fracos (sem desfoque de vidro, sem vídeo de fundo, transições reduzidas); `auto` decide pelo hardware e pelos quadros. */
  lite: 'auto' | 'on' | 'off';
  /** Som de mensagem nova no chat (de outra pessoa), com o volume dos cliques. */
  chatSound: boolean;
  /** Integração com o ROSE (skins não possuídas e mods pelo app ROSE, que precisa estar rodando). */
  rose: boolean;
  /** Spotify do computador (widget tocando agora) e a música como recado do chat. */
  spotify: boolean;
  spotifyStatus: boolean;
  /** Botão de dodge na seleção de campeões, sem fechar o client (a penalidade vale igual). */
  dodge: boolean;
  /** Revelar os nomes reais dos aliados na seleção (consulta a sala de chat e o histórico deles). */
  nameReveal: boolean;
  /** Início sem nada por cima (destaques, Jogar, patch): só o plano de fundo, para contemplar. */
  homeBare: boolean;
  /** Barras laterais (trilho e amigos) bem transparentes, deixando o plano de fundo aparecer. */
  sidebarGlass: boolean;
  /** Cor de destaque (#rrggbb); vazio é o dourado. */
  accent: string;
  /** Abrir a partida ao vivo sozinha quando o jogo começa. */
  autoLive: boolean;
  /** Som quando um campeão favorito aparece no banco. */
  favSound: boolean;
  /** Visual do lobby: o anterior, cartas, ou a mistura dos dois. */
  lobbyStyle: 'classic' | 'cards' | 'mixed';
  /** Chat da sala começa recolhido em cada sala nova. */
  chatCollapsed: boolean;
  /** Largura mínima (px) dos cartões de skins e campeões na Coleção. */
  skinSize: number;
  /** Itens do trilho escondidos pelo usuário. */
  hiddenTabs: string[];
  /** Campeões favoritos, realçados no banco do ARAM. */
  favChamps: number[];
  /** Skins favoritas (id da skin mãe): vêm na frente nos seletores e têm prioridade no sorteio. */
  favSkins: number[];
  /** Sortear uma skin ao escolher o campeão (seleção e Jogo Rápido). */
  randomSkin: boolean;
  /** Montagens salvas do Jogo Rápido (as duas vagas). */
  qpPresets: QpPreset[];
  /** Mapa 3D animado do Summoner's Rift na seleção de campeões; desligado, a arte do client (o mapa de antes). */
  riftMap: boolean;
  /** Plugin de papéis de parede (Wallpaper Engine e pasta do usuário, pelo auxiliar de fundos). Desligado, nada consulta o auxiliar. */
  wallpapers: boolean;
  /** Botão (e F11) de tela cheia de verdade, que cobre a barra de tarefas. Opcional, desligado por padrão. */
  fullscreen: boolean;
  /** Estava em tela cheia: volta a ela ao abrir o client ou ao voltar da interface da Riot (no primeiro clique/tecla). */
  fullscreenOn: boolean;
  /** Janela maximizada como num navegador (pelo auxiliar): volta assim ao abrir o client. */
  maximized: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  motion: 'full',
  video: true,
  locale: 'auto',
  openOnStart: null,
  clicks: true,
  clickVolume: 0.6,
  readyCheckAnim: true,
  readyCheckStyle: 'iris',
  lobbyAnim: true,
  qpOnePage: false,
  runesAuto: true,
  runesMatchup: true,
  runesApplyOnLock: false,
  allSplashes: false,
  autoAccept: false,
  acceptDelay: 3,
  appearOffline: false,
  socialPinned: false,
  lite: 'auto',
  chatSound: true,
  rose: false,
  spotify: false,
  spotifyStatus: false,
  dodge: false,
  nameReveal: true,
  homeBare: false,
  sidebarGlass: false,
  accent: '',
  autoLive: true,
  favSound: true,
  lobbyStyle: 'mixed',
  chatCollapsed: true,
  skinSize: 160,
  hiddenTabs: [],
  favChamps: [],
  favSkins: [],
  randomSkin: false,
  qpPresets: [],
  riftMap: true,
  wallpapers: false,
  fullscreen: false,
  fullscreenOn: false,
  maximized: false,
};
const KEY = 'rlc.prefs';
const oneOf = <T extends string>(v: unknown, options: readonly T[], def: T): T => (options.includes(v as T) ? (v as T) : def);
const bool = (v: unknown, def: boolean): boolean => (typeof v === 'boolean' ? v : def);
const unit = (v: unknown, def: number): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : def);

const isPreset = (p: unknown): p is QpPreset => {
  const x = p as QpPreset | null;
  return !!x && typeof x.name === 'string' && Array.isArray(x.slots) && x.slots.length > 0 && x.slots.every((s) => !!s && typeof s.championId === 'number' && typeof s.positionPreference === 'string');
};

export function sanitizePrefs(v: unknown): Prefs {
  const o = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  return {
    motion: oneOf(o.motion, ['full', 'reduced', 'off'], 'full'),
    video: o.video !== false,
    locale: oneOf(o.locale, ['auto', 'pt', 'en'], 'auto'),
    openOnStart: typeof o.openOnStart === 'boolean' ? o.openOnStart : null,
    clicks: bool(o.clicks, DEFAULT_PREFS.clicks),
    clickVolume: unit(o.clickVolume, DEFAULT_PREFS.clickVolume),
    readyCheckAnim: bool(o.readyCheckAnim, DEFAULT_PREFS.readyCheckAnim),
    readyCheckStyle: oneOf(o.readyCheckStyle, ['iris', 'curtain', 'wave', 'band', 'card', 'cinema'], DEFAULT_PREFS.readyCheckStyle),
    lobbyAnim: bool(o.lobbyAnim, DEFAULT_PREFS.lobbyAnim),
    qpOnePage: bool(o.qpOnePage, DEFAULT_PREFS.qpOnePage),
    chatCollapsed: bool(o.chatCollapsed, DEFAULT_PREFS.chatCollapsed),
    skinSize: typeof o.skinSize === 'number' && Number.isFinite(o.skinSize) ? Math.min(260, Math.max(110, Math.round(o.skinSize))) : DEFAULT_PREFS.skinSize,
    runesAuto: bool(o.runesAuto, DEFAULT_PREFS.runesAuto),
    runesMatchup: bool(o.runesMatchup, DEFAULT_PREFS.runesMatchup),
    runesApplyOnLock: bool(o.runesApplyOnLock, DEFAULT_PREFS.runesApplyOnLock),
    allSplashes: bool(o.allSplashes, DEFAULT_PREFS.allSplashes),
    autoAccept: bool(o.autoAccept, DEFAULT_PREFS.autoAccept),
    acceptDelay: typeof o.acceptDelay === 'number' && Number.isFinite(o.acceptDelay) ? Math.min(10, Math.max(0, Math.round(o.acceptDelay))) : DEFAULT_PREFS.acceptDelay,
    appearOffline: bool(o.appearOffline, DEFAULT_PREFS.appearOffline),
    socialPinned: bool(o.socialPinned, DEFAULT_PREFS.socialPinned),
    lite: oneOf(o.lite, ['auto', 'on', 'off'], 'auto'),
    chatSound: bool(o.chatSound, DEFAULT_PREFS.chatSound),
    rose: bool(o.rose, DEFAULT_PREFS.rose),
    spotify: bool(o.spotify, DEFAULT_PREFS.spotify),
    spotifyStatus: bool(o.spotifyStatus, DEFAULT_PREFS.spotifyStatus),
    dodge: bool(o.dodge, DEFAULT_PREFS.dodge),
    nameReveal: bool(o.nameReveal, DEFAULT_PREFS.nameReveal),
    homeBare: bool(o.homeBare, DEFAULT_PREFS.homeBare),
    accent: typeof o.accent === 'string' && /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent.toLowerCase() : '',
    autoLive: bool(o.autoLive, DEFAULT_PREFS.autoLive),
    favSound: bool(o.favSound, DEFAULT_PREFS.favSound),
    lobbyStyle: o.lobbyStyle === 'classic' || o.lobbyStyle === 'cards' ? o.lobbyStyle : 'mixed',
    hiddenTabs: Array.isArray(o.hiddenTabs) ? o.hiddenTabs.filter((x): x is string => typeof x === 'string') : [],
    favChamps: Array.isArray(o.favChamps) ? o.favChamps.filter((x): x is number => typeof x === 'number') : [],
    favSkins: Array.isArray(o.favSkins) ? o.favSkins.filter((x): x is number => typeof x === 'number') : [],
    randomSkin: bool(o.randomSkin, DEFAULT_PREFS.randomSkin),
    qpPresets: Array.isArray(o.qpPresets) ? o.qpPresets.filter(isPreset).slice(0, MAX_PRESETS) : [],
    sidebarGlass: bool(o.sidebarGlass, DEFAULT_PREFS.sidebarGlass),
    riftMap: bool(o.riftMap, DEFAULT_PREFS.riftMap),
    wallpapers: bool(o.wallpapers, DEFAULT_PREFS.wallpapers),
    fullscreen: bool(o.fullscreen, DEFAULT_PREFS.fullscreen),
    fullscreenOn: bool(o.fullscreenOn, DEFAULT_PREFS.fullscreenOn),
    maximized: bool(o.maximized, DEFAULT_PREFS.maximized),
  };
}

export const prefs = signal<Prefs>(DEFAULT_PREFS);
export const loadPrefs = (): Prefs => (prefs.value = sanitizePrefs(readSetting<unknown>(KEY, null)));
export function setPrefs(patch: Partial<Prefs>): void {
  prefs.value = { ...prefs.value, ...patch };
  writeSetting(KEY, prefs.value);
}

/** Locale a aplicar: o fixado nas preferências ou o do client (null enquanto o do client não chegou). */
export function effectiveLocale(pref: Prefs['locale'], client: string | undefined): string | null {
  if (pref === 'pt') return 'pt_BR';
  if (pref === 'en') return 'en_US';
  return client ?? null;
}

export const toggleFavChamp = (id: number) =>
  setPrefs({ favChamps: prefs.value.favChamps.includes(id) ? prefs.value.favChamps.filter((x) => x !== id) : [...prefs.value.favChamps, id] });

export const toggleFavSkin = (id: number) =>
  setPrefs({ favSkins: prefs.value.favSkins.includes(id) ? prefs.value.favSkins.filter((x) => x !== id) : [...prefs.value.favSkins, id] });

/** Favoritas primeiro, o resto na ordem em que veio. */
export const favouritesFirst = <T extends { id: number }>(skins: T[], favs: number[]): T[] => [...skins].sort((a, b) => Number(favs.includes(b.id)) - Number(favs.includes(a.id)));

/**
 * Sorteio: entre as favoritas do campeão; sem favorita, entre as não padrão; só há a padrão, ela. `current` sai do
 * sorteio quando sobra outra, para "sortear de novo" sempre mudar.
 */
export function randomSkinId(ids: number[], favs: number[], current = 0, rnd: () => number = Math.random): number | null {
  const fav = ids.filter((id) => favs.includes(id));
  const other = ids.filter((id) => id % 1000 !== 0);
  const pool = fav.length ? fav : other.length ? other : ids;
  const fresh = pool.filter((id) => id !== current);
  const list = fresh.length ? fresh : pool;
  return list[Math.floor(rnd() * list.length)] ?? null;
}
