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
export interface Past {
  gameId: number;
  teamId: number;
  at: number;
  queueId: number;
  championId: number;
  win: boolean;
  k: number;
  d: number;
  a: number;
}

const pastOf = (g: Game): Past | null => {
  const x = g.participants[0];
  return x ? { gameId: g.gameId, teamId: x.teamId, at: g.gameCreation, queueId: g.queueId, championId: x.championId, win: x.stats.win === true, k: Number(x.stats.kills ?? 0), d: Number(x.stats.deaths ?? 0), a: Number(x.stats.assists ?? 0) } : null;
};

interface Info {
  riotId: string;
  /** Ausente enquanto o histórico (a parte lenta) não chegou. */
  history?: Past[];
}

// Cache por partida: os pedidos saem quando a partida começa a carregar, não quando a tela abre.
const masteries = new Map<string, Promise<Mastery>>();
function masteryOf(puuid: string): Promise<Mastery> {
  let hit = masteries.get(puuid);
  if (!hit) {
    hit = getJson<Array<{ championId: number; championLevel: number; championPoints: number }>>(`/lol-champion-mastery/v1/${encodeURIComponent(puuid)}/champion-mastery`).then((l) => new Map((Array.isArray(l) ? l : []).map((m) => [m.championId, { level: m.championLevel, points: m.championPoints }])));
    masteries.set(puuid, hit);
  }
  return hit;
}
const cache = new Map<string, { name: Promise<Info | null>; full: Promise<Info | null> }>();
export const clearLive = () => (cache.clear(), masteries.clear());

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

type Mastery = Map<number, { level: number; points: number }>;

/** Grupos prováveis: do mesmo time agora e juntos no mesmo time em pelo menos duas partidas recentes. Puuid → número do grupo. */
export function premades(teams: string[][], history: (puuid: string) => Past[]): Map<string, { group: number; size: number }> {
  const out = new Map<string, { group: number; size: number }>();
  let group = 0;
  for (const team of teams) {
    const games = new Map(team.map((p) => [p, new Set(history(p).map((x) => `${x.gameId}:${x.teamId}`))]));
    const together = (a: string, b: string) => [...games.get(a)!].filter((g) => games.get(b)!.has(g)).length >= 2;
    const left = [...team];
    while (left.length) {
      const members = [left.shift()!];
      for (let i = 0; i < members.length; i++)
        for (const other of [...left])
          if (together(members[i]!, other)) members.push(...left.splice(left.indexOf(other), 1));
      if (members.length < 2) continue;
      group++;
      for (const m of members) out.set(m, { group, size: members.length });
    }
  }
  return out;
}

/** A partida recente mais nova em comum comigo: se foi do meu lado e se eu ganhei. */
export function seenBefore(mine: Past[], theirs: Past[]): { ally: boolean; win: boolean } | null {
  const by = new Map(theirs.map((x) => [x.gameId, x.teamId]));
  const last = mine.filter((x) => by.has(x.gameId)).sort((a, b) => b.at - a.at)[0];
  return last ? { ally: by.get(last.gameId) === last.teamId, win: last.win } : null;
}

const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/** Jogadores dos dois times; vazio fora de partida. */
function teamsOf(lcu: Lcu): Player[][] {
  const phase = lcu.gameflowPhase.value.data ?? '';
  if (phase !== 'InProgress' && phase !== 'GameStart' && phase !== 'Reconnect') return [];
  const data = lcu.gameflowSession.value.data?.gameData as { teamOne?: Player[]; teamTwo?: Player[]; playerChampionSelections?: Player[] } | undefined;
  const picks = new Map((data?.playerChampionSelections ?? []).map((p) => [p.puuid, p.championId]));
  // Na Arena o mesmo jogador pode vir duas vezes (com campeões diferentes): fica a entrada do campeão que ele escolheu.
  // Na Arena todos vêm em `teamOne` e `teamTwo` sobra da partida anterior: mais de 5 no primeiro, o segundo não vale.
  const one = data?.teamOne ?? [];
  const raw = [one, one.length > 5 ? [] : (data?.teamTwo ?? [])];
  const all = raw.flat();
  const right = (p: Player) => !!p.puuid && picks.get(p.puuid) === p.championId;
  const mine = (id: string) => all.find((p) => p.puuid === id && right(p)) ?? all.find((p) => p.puuid === id);
  const keep = new Set(all.filter((p) => !p.puuid || mine(p.puuid) === p));
  return raw.map((list) => list.filter((p) => keep.has(p)).map((p) => ({ puuid: p.puuid, championId: p.championId || picks.get(p.puuid) })));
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

function Row({ player, info, champion, queueId, region, open, duo, seen }: { duo?: { group: number; size: number }; seen?: { ally: boolean; win: boolean } | null; player: Player; info: Info | null | undefined; champion?: string; queueId?: number; region: string; open: (url: string) => unknown }) {
  const all = info?.history ?? [];
  // Partidas do mesmo modo, quando há; senão todas.
  const mode = all.filter((x) => x.queueId === queueId);
  const list = mode.length ? mode : all;
  const wins = list.filter((x) => x.win).length;
  const form = [...list].sort((a, b) => a.at - b.at).slice(-10);
  const [mastery, setMastery] = useState<Mastery | null>(null);
  const puuid = player.puuid;
  // Só depois do histórico: perfil privado vem sem ele, e a maestria também não é pedida.
  const known = all.length > 0;
  useEffect(() => {
    setMastery(null);
    if (!puuid || !known) return;
    let live = true;
    void masteryOf(puuid).then((m) => live && setMastery(m));
    return () => void (live = false);
  }, [puuid, known]);
  const champMastery = mastery?.get(player.championId ?? 0);
  return (
    <div class="rlc-live-row">
      <img src={`/lol-game-data/assets/v1/champion-icons/${player.championId || -1}.png`} alt="" />
      <div class="rlc-live-who">
        <strong>{info ? info.riotId : info === null ? t('lvHidden') : '…'}</strong>
        <span class="rlc-muted">
          {champion}
          {champMastery ? <b class="rlc-live-mastery">{` · M${champMastery.level} ${short(champMastery.points)}`}</b> : null}
        </span>
        {info ? <Rank puuid={player.puuid} queue="RANKED_SOLO_5x5" empty={t('unranked')} /> : null}
      </div>
      <div class="rlc-live-form">
        {list.length ? (
          <>
            <span>{`${t(mode.length ? 'lvInMode' : 'lvRecent').replace('{n}', String(list.length))}: ${wins}W ${list.length - wins}L · ${kdaOf(list)} KDA`}</span>
            <span>{t('lvOnChamp').replace('{n}', String(all.filter((x) => x.championId === player.championId).length))}</span>
            <span class="rlc-live-foot">
              {duo || seen ? (
          <span class="rlc-live-tags">
            {duo ? <em data-group={duo.group % 3}>{`${t(duo.size > 2 ? 'lvPremade' : 'lvDuo')} ${duo.group}`}</em> : null}
            {seen ? <em>{`${t(seen.ally ? 'lvWithYou' : 'lvAgainstYou')} · ${t(seen.win ? 'lvYouWon' : 'lvYouLost')}`}</em> : null}
          </span>
        ) : null}
              <span class="rlc-live-dots" title={t('lvForm')} aria-label={`${t('lvForm')}: ${form.map((x) => t(x.win ? 'lvWin' : 'lvLoss')).join(', ')}`}>
                {form.map((x) => <i key={x.gameId} data-win={x.win ? 'true' : undefined} />)}
              </span>
            </span>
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
  const [mode, setMode] = useState('');
  const [champ, setChamp] = useState('');
  useEffect(() => {
    if (!me) return;
    let live = true;
    void getJson<{ games?: { games?: Game[] } }>(`/lol-match-history/v1/products/lol/${me}/matches?begIndex=0&endIndex=49`).then((r) => live && setGames(r?.games?.games ?? []));
    return () => void (live = false);
  }, [me]);
  if (!games) return <p class="rlc-muted">…</p>;
  if (!games.length) return <p class="rlc-muted">{t('lvNoHistory')}</p>;
  const queueOf = (id: number) => lcu.queues.value.data?.find((q) => q.id === id);
  const modeName = (g: Game) => {
    const q = queueOf(g.queueId);
    return q ? queueLabel(q) : (g.gameMode ?? '');
  };
  const champName = (g: Game) => champions.get(g.participants[0]?.championId ?? 0)?.name ?? '';
  const names = (of: (g: Game) => string) => [...new Set(games.map(of).filter(Boolean))].sort();
  const shown = games.filter((g) => (!mode || modeName(g) === mode) && (!champ || champName(g) === champ)).sort((a, b) => b.gameCreation - a.gameCreation);
  return (
    <div class="rlc-hist">
      <div class="rlc-hist-filters">
        {([[mode, setMode, names(modeName), 'lvAllModes'], [champ, setChamp, names(champName), 'lvAllChamps']] as const).map(([value, set, options, all]) => (
          <select key={all} class="rlc-vt-select" aria-label={t(all)} value={value} onChange={(e) => set(e.currentTarget.value)}>
            <option value="">{t(all)}</option>
            {options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        ))}
      </div>
      {shown.map((g) => {
        const x = pastOf(g);
        if (!x) return null;
        return (
          <Fragment key={g.gameId}>
            <button type="button" class="rlc-hist-row" data-win={x.win ? 'true' : undefined} aria-expanded={expanded === g.gameId} title={`${t('lvPlayers')} · op.gg`} onClick={() => setExpanded(expanded === g.gameId ? null : g.gameId)}>
              <img src={`/lol-game-data/assets/v1/champion-icons/${x.championId}.png`} alt="" />
              <strong>{t(x.win ? 'lvWin' : 'lvLoss')}</strong>
              <span>
                {champions.get(x.championId)?.name ?? ''} <small>{modeName(g)}</small>
              </span>
              <span>{`${x.k} / ${x.d} / ${x.a}`}</span>
              <small>{`${Math.round(g.gameDuration / 60)} min · ${new Date(g.gameCreation).toLocaleDateString(locale(), { day: '2-digit', month: 'short' })}`}</small>
              <span class="rlc-hist-caret" aria-hidden="true">▾</span>
            </button>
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
  const many = teams.flat().length > 10;
  const mine = lcu.chatMe.value.data;
  const myId = mine?.gameName ? `${mine.gameName}#${mine.gameTag}` : '';
  const region = (lcu.regionLocale.value.data as { region?: unknown } | undefined)?.region;
  const reg = typeof region === 'string' ? region : 'euw';
  const ids = teams.flat().flatMap((p) => (p.puuid && infos[p.puuid] ? [infos[p.puuid]!.riotId] : []));
  const past = (puuid: string) => infos[puuid]?.history ?? [];
  const groups = premades(teams.map((l) => l.flatMap((p) => (p.puuid ? [p.puuid] : []))), past);
  const me = mine?.puuid ?? '';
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
      {/* Mais de 10 jogadores (Arena): a LCU não diz os trios, então é uma grade compacta só, sem lados azul e vermelho. */}
      <div class="rlc-live-teams" data-many={many ? 'true' : undefined}>
        {(many ? [teams.flat()] : teams).map((list, i) =>
          list.length ? (
            <div key={i} class="rlc-live-team">
              <h3>{t(many ? 'lvPlayers' : i === 0 ? 'lvTeamBlue' : 'lvTeamRed')}</h3>
              {list.map((p, n) => <Row key={p.puuid || n} duo={groups.get(p.puuid ?? '')} seen={p.puuid && p.puuid !== me ? seenBefore(past(me), past(p.puuid)) : null} player={p} info={p.puuid ? infos[p.puuid] : null} champion={champions.get(p.championId ?? 0)?.name} queueId={queueId} region={reg} open={open} />)}
            </div>
          ) : null,
        )}
      </div>
    </section>
  );
}
