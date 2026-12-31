import { useEffect, useState } from 'preact/hooks';
import { t } from '../../i18n';
import type { Lcu } from '../../lcu';
import { Rank, statsOf } from '../../ui/Rank';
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

interface Info {
  riotId: string;
  /** Ausente enquanto o histórico (a parte lenta) não chegou. */
  history?: { games: number; wins: number; kda: string; champions: number[] };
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
    const mine = (w?.privacy === 'PRIVATE' ? [] : (h?.games?.games ?? [])).map((g) => g.participants[0]).filter((x) => !!x);
    const sum = (k: string) => mine.reduce((n, x) => n + Number(x!.stats[k] ?? 0), 0);
    return {
      ...info,
      history: {
        games: mine.length,
        wins: mine.filter((x) => x!.stats.win === true).length,
        kda: mine.length ? ((sum('kills') + sum('assists')) / Math.max(1, sum('deaths'))).toFixed(2) : '',
        champions: mine.map((x) => x!.championId),
      },
    };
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

function Row({ player, info, region, open }: { player: Player; info: Info | null | undefined; region: string; open: (url: string) => unknown }) {
  return (
    <div class="rlc-live-row">
      <img src={`/lol-game-data/assets/v1/champion-icons/${player.championId || -1}.png`} alt="" />
      <div class="rlc-live-who">
        <strong>{info ? info.riotId : info === null ? t('lvHidden') : '…'}</strong>
        {info ? <Rank puuid={player.puuid} queue="RANKED_SOLO_5x5" /> : null}
      </div>
      <div class="rlc-live-form">
        {info?.history?.games ? (
          <>
            <span>{`${t('lvRecent').replace('{n}', String(info.history.games))}: ${info.history.wins}W ${info.history.games - info.history.wins}L · ${info.history.kda} KDA`}</span>
            <span>{t('lvOnChamp').replace('{n}', String(info.history.champions.filter((c) => c === player.championId).length))}</span>
          </>
        ) : null}
      </div>
      {info ? <button type="button" class="rlc-button" onClick={() => open(opggUrl(region, [info.riotId]))}>op.gg</button> : <span />}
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
  const region = (lcu.regionLocale.value.data as { region?: unknown } | undefined)?.region;
  const reg = typeof region === 'string' ? region : 'euw';
  const ids = teams.flat().flatMap((p) => (p.puuid && infos[p.puuid] ? [infos[p.puuid]!.riotId] : []));
  const search = () => query.includes('#') && open(opggUrl(reg, [query.trim()]));
  return (
    <section class="rlc-live">
      <div class="rlc-live-head">
        <h2>{t('navLive')}</h2>
        <div class="rlc-live-search">
          <input class="rlc-input" placeholder={t('lvSearch')} aria-label={t('lvSearch')} value={query} onInput={(e) => setQuery(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
          <button type="button" class="rlc-button" onClick={search}>{t('lvOpen')}</button>
          {ids.length > 1 ? <button type="button" class="rlc-button" data-variant="primary" onClick={() => open(opggUrl(reg, ids))}>{t('lvAll')}</button> : null}
        </div>
      </div>
      {teams.flat().length === 0 ? <p class="rlc-muted">{t('lvNoGame')}</p> : null}
      <div class="rlc-live-teams">
        {teams.map((list, i) =>
          list.length ? (
            <div key={i} class="rlc-live-team">
              <h3>{t(i === 0 ? 'lvTeamBlue' : 'lvTeamRed')}</h3>
              {list.map((p, n) => <Row key={p.puuid || n} player={p} info={p.puuid ? infos[p.puuid] : null} region={reg} open={open} />)}
            </div>
          ) : null,
        )}
      </div>
    </section>
  );
}
