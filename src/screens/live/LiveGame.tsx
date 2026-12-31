import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { locale, t } from '../../i18n';
import type { Lcu } from '../../lcu';
import { Rank, statsOf } from '../../ui/Rank';
import type { Champion } from '../../data/gamedata';
import { queueLabel } from '../modes/queues';
import { getJson, type Game } from '../profile/data';

interface Player {
  puuid?: string;
  championId?: number;
}

/** op.gg usa a região em minúsculas (euw, na, br...). */
export const opggUrl = (region: string, riotIds: string[]) => {
  const r = region.toLowerCase();
  if (riotIds.length === 1) return `https://op.gg/lol/summoners/${r}/${encodeURIComponent(riotIds[0]!.replace('#', '-'))}`;
  return `https://op.gg/lol/multisearch/${r}?summoners=${encodeURIComponent(riotIds.join(','))}`;
};

/** Abre no navegador e deixa o link copiado, caso o client bloqueie a janela. */
function openLink(url: string): void {
  window.open(url, '_blank');
  void navigator.clipboard?.writeText(url).then(() => window.Toast?.success(t('lvCopied'))).catch(() => {});
}

/** Uma partida recente do jogador, só o que a tela usa. */
interface Past {
  queueId: number;
  championId: number;
  win: boolean;
  k: number;
  d: number;
  a: number;
}

const pastOf = (g: Game): Past | null => {
  const x = g.participants[0];
  return x ? { queueId: g.queueId, championId: x.championId, win: x.stats.win === true, k: Number(x.stats.kills ?? 0), d: Number(x.stats.deaths ?? 0), a: Number(x.stats.assists ?? 0) } : null;
};

interface Info {
  riotId: string;
  /** Ausente enquanto o histórico (a parte lenta) não chegou. */
  history?: Past[];
}

// Cache por partida: os pedidos saem quando a partida começa a carregar, não quando a tela abre.
const cache = new Map<string, { name: Promise<Info | null>; full: Promise<Info | null> }>();
export const clearLive = () => cache.clear();

function load(puuid: string) {
  let hit = cache.get(puuid);
  if (hit) return hit;
  const who = getJson<{ gameName?: string; tagLine?: string; privacy?: string }>(`/lol-summoner/v2/summoners/puuid/${puuid}`);
  const name = who.then((w) => (w?.gameName ? { riotId: `${w.gameName}#${w.tagLine ?? ''}` } : null));
  const history = getJson<{ games?: { games?: Game[] } }>(`/lol-match-history/v1/products/lol/${puuid}/matches?begIndex=0&endIndex=19`);
  const full = Promise.all([who, name, history]).then(([w, info, h]) => {
    if (!info) return null;
    // Perfil privado: nome e op.gg, sem histórico. Neste endpoint cada partida traz só o jogador consultado.
    const games = w?.privacy === 'PRIVATE' ? [] : (h?.games?.games ?? []);
    return { ...info, history: games.map(pastOf).filter((x): x is Past => !!x) };
  });
  hit = { name, full };
  cache.set(puuid, hit);
  // Falha não fica guardada: a próxima abertura pede de novo.
  void name.then((n) => n || cache.delete(puuid));
  return hit;
}

/** Jogadores dos dois times; vazio fora de partida. */
function teamsOf(lcu: Lcu): Player[][] {
  const phase = lcu.gameflowPhase.value.data ?? '';
  if (phase !== 'InProgress' && phase !== 'GameStart' && phase !== 'Reconnect') return [];
  const data = lcu.gameflowSession.value.data?.gameData as { teamOne?: Player[]; teamTwo?: Player[]; playerChampionSelections?: Player[] } | undefined;
  const picks = new Map((data?.playerChampionSelections ?? []).map((p) => [p.puuid, p.championId]));
  return [data?.teamOne ?? [], data?.teamTwo ?? []].map((list) => list.map((p) => ({ puuid: p.puuid, championId: p.championId || picks.get(p.puuid) })));
}

/** Adianta os pedidos da partida em andamento (chamado pelo App, com a tela ao vivo fechada). */
export function usePrefetchLive(lcu: Lcu): void {
  const players = teamsOf(lcu).flat();
  const key = players.map((p) => p.puuid).join(',');
  useEffect(() => {
    if (!key) return clearLive();
    for (const p of players)
      if (p.puuid) {
        void load(p.puuid);
        void statsOf(p.puuid);
      }
  }, [key]);
}

const kdaOf = (list: Past[]) => ((list.reduce((n, x) => n + x.k + x.a, 0)) / Math.max(1, list.reduce((n, x) => n + x.d, 0))).toFixed(2);

function Row({ player, info, champion, queueId, region, open }: { player: Player; info: Info | null | undefined; champion?: string; queueId?: number; region: string; open: (url: string) => unknown }) {
  const all = info?.history ?? [];
  // Partidas do mesmo modo, quando há; senão todas.
  const mode = all.filter((x) => x.queueId === queueId);
  const list = mode.length ? mode : all;
  const wins = list.filter((x) => x.win).length;
  return (
    <div class="rlc-live-row">
      <img src={`/lol-game-data/assets/v1/champion-icons/${player.championId || -1}.png`} alt="" />
      <div class="rlc-live-who">
        <strong>{info ? info.riotId : info === null ? t('lvHidden') : '…'}</strong>
        <span class="rlc-muted">{champion}</span>
        {info ? <Rank puuid={player.puuid} queue="RANKED_SOLO_5x5" empty={t('unranked')} /> : null}
      </div>
      <div class="rlc-live-form">
        {list.length ? (
          <>
            <span>{`${t(mode.length ? 'lvInMode' : 'lvRecent').replace('{n}', String(list.length))}: ${wins}W ${list.length - wins}L · ${kdaOf(list)} KDA`}</span>
            <span>{t('lvOnChamp').replace('{n}', String(all.filter((x) => x.championId === player.championId).length))}</span>
          </>
        ) : null}
      </div>
      {info ? <button type="button" class="rlc-button" onClick={() => open(opggUrl(region, [info.riotId]))}>op.gg</button> : <span />}
    </div>
  );
}

interface Named {
  participantId: number;
  teamId: number;
  riotId: string;
}

/** Os jogadores de uma partida passada, com atalho para o op.gg de cada um e de cada time. */
function Players({ gameId, region, open }: { gameId: number; region: string; open: (url: string) => unknown }) {
  const [list, setList] = useState<Named[] | null>(null);
  useEffect(() => {
    let live = true;
    void getJson<Game>(`/lol-match-history/v1/games/${gameId}`).then((g) => {
      if (!live) return;
      const team = new Map((g?.participants ?? []).map((p) => [p.participantId, p.teamId]));
      setList((g?.participantIdentities ?? []).map(({ participantId, player }) => ({ participantId, teamId: team.get(participantId) ?? 0, riotId: player.gameName ? `${player.gameName}#${player.tagLine ?? ''}` : '' })));
    });
    return () => void (live = false);
  }, [gameId]);
  if (!list) return <p class="rlc-muted">…</p>;
  return (
    <div class="rlc-hist-players">
      {[...new Set(list.map((p) => p.teamId))].map((team) => {
        const side = list.filter((p) => p.teamId === team);
        const ids = side.filter((p) => p.riotId).map((p) => p.riotId);
        return (
          <div key={team}>
            {side.map((p) => (p.riotId ? <button type="button" key={p.participantId} class="rlc-button" onClick={() => open(opggUrl(region, [p.riotId]))}>{p.riotId}</button> : <span key={p.participantId} class="rlc-muted">{t('lvHidden')}</span>))}
            {ids.length > 1 ? <button type="button" class="rlc-button" data-variant="pill" onClick={() => open(opggUrl(region, ids))}>{t('lvAll')}</button> : null}
          </div>
        );
      })}
    </div>
  );
}

/** Minhas últimas partidas, quando não há jogo em andamento. */
function History({ lcu, champions, region, open }: { lcu: Lcu; champions: Map<number, Champion>; region: string; open: (url: string) => unknown }) {
  const me = lcu.chatMe.value.data?.puuid;
  const [games, setGames] = useState<Game[] | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  useEffect(() => {
    if (!me) return;
    let live = true;
    void getJson<{ games?: { games?: Game[] } }>(`/lol-match-history/v1/products/lol/${me}/matches?begIndex=0&endIndex=19`).then((r) => live && setGames(r?.games?.games ?? []));
    return () => void (live = false);
  }, [me]);
  if (!games) return <p class="rlc-muted">…</p>;
  if (!games.length) return <p class="rlc-muted">{t('lvNoHistory')}</p>;
  return (
    <div class="rlc-hist">
      {[...games].sort((a, b) => b.gameCreation - a.gameCreation).map((g) => {
        const x = pastOf(g);
        if (!x) return null;
        const queue = lcu.queues.value.data?.find((q) => q.id === g.queueId);
        return (
          <Fragment key={g.gameId}>
            <div class="rlc-hist-row" data-win={x.win ? 'true' : undefined}>
              <img src={`/lol-game-data/assets/v1/champion-icons/${x.championId}.png`} alt="" />
              <strong>{t(x.win ? 'lvWin' : 'lvLoss')}</strong>
              <span>
                {champions.get(x.championId)?.name ?? ''} <small>{queue ? queueLabel(queue) : (g.gameMode ?? '')}</small>
              </span>
              <span>{`${x.k} / ${x.d} / ${x.a}`}</span>
              <small>{`${Math.round(g.gameDuration / 60)} min · ${new Date(g.gameCreation).toLocaleDateString(locale(), { day: '2-digit', month: 'short' })}`}</small>
              <button type="button" class="rlc-button" aria-expanded={expanded === g.gameId} onClick={() => setExpanded(expanded === g.gameId ? null : g.gameId)}>
                {`${t('lvPlayers')} · op.gg`}
              </button>
            </div>
            {expanded === g.gameId ? <Players gameId={g.gameId} region={region} open={open} /> : null}
          </Fragment>
        );
      })}
    </div>
  );
}

/** Jogadores da partida em andamento, com dados do próprio client e atalho para o op.gg. Nomes ocultos ficam ocultos. */
export function LiveGame({ lcu, open = openLink }: { lcu: Lcu; open?: (url: string) => unknown }) {
  const teams = teamsOf(lcu);
  const key = teams.flat().map((p) => p.puuid).join(',');
  const [infos, setInfos] = useState<Record<string, Info | null>>({});
  const [query, setQuery] = useState('');
  useEffect(() => {
    let live = true;
    setInfos({});
    for (const { puuid } of teams.flat()) {
      if (!puuid) continue;
      const hit = load(puuid);
      // O nome aparece assim que chega; o histórico completa a linha depois.
      void hit.name.then((i) => live && setInfos((m) => (m[puuid]?.history ? m : { ...m, [puuid]: i })));
      void hit.full.then((i) => live && setInfos((m) => ({ ...m, [puuid]: i })));
    }
    return () => void (live = false);
  }, [key]);
  const [champions, setChampions] = useState<Map<number, Champion>>(new Map());
  useEffect(() => {
    let live = true;
    void lcu.game.champions().then((m) => live && setChampions(m));
    return () => void (live = false);
  }, []);
  const queueId = lcu.gameflowSession.value.data?.gameData?.queue?.id;
  const playing = teams.flat().length > 0;
  const mine = lcu.chatMe.value.data;
  const myId = mine?.gameName ? `${mine.gameName}#${mine.gameTag}` : '';
  const region = (lcu.regionLocale.value.data as { region?: unknown } | undefined)?.region;
  const reg = typeof region === 'string' ? region : 'euw';
  const ids = teams.flat().flatMap((p) => (p.puuid && infos[p.puuid] ? [infos[p.puuid]!.riotId] : []));
  const search = () => query.includes('#') && open(opggUrl(reg, [query.trim()]));
  return (
    <section class="rlc-live">
      <div class="rlc-live-head">
        <h2>{t(playing ? 'navLive' : 'navHistory')}</h2>
        <div class="rlc-live-search">
          <input class="rlc-input" placeholder={t('lvSearch')} aria-label={t('lvSearch')} value={query} onInput={(e) => setQuery(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
          <button type="button" class="rlc-button" onClick={search}>{t('lvOpen')}</button>
          {!playing && myId ? <button type="button" class="rlc-button" data-variant="primary" onClick={() => open(opggUrl(reg, [myId]))}>op.gg</button> : null}
          {ids.length > 1 ? <button type="button" class="rlc-button" data-variant="primary" onClick={() => open(opggUrl(reg, ids))}>{t('lvAll')}</button> : null}
        </div>
      </div>
      {playing ? null : <History lcu={lcu} champions={champions} region={reg} open={open} />}
      <div class="rlc-live-teams">
        {teams.map((list, i) =>
          list.length ? (
            <div key={i} class="rlc-live-team">
              <h3>{t(i === 0 ? 'lvTeamBlue' : 'lvTeamRed')}</h3>
              {list.map((p, n) => <Row key={p.puuid || n} player={p} info={p.puuid ? infos[p.puuid] : null} champion={champions.get(p.championId ?? 0)?.name} queueId={queueId} region={reg} open={open} />)}
            </div>
          ) : null,
        )}
      </div>
    </section>
  );
}
