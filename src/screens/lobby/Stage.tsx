import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { shownBackground } from '../../shell/useBackground';
import type { Lcu } from '../../lcu';
import type { LolLobbyLobbyInvitationDto, LolLobbyLobbyParticipantDto } from '../../lcu/types';
import { Rank } from '../../ui/Rank';
import { useDecoded } from '../../ui/useDecoded';
import { useInviteName } from './Invites';
import { PositionIcons } from './Positions';
import { getJson } from '../profile/data';
import { profileIcon } from '../social/FriendCard';

export type Participant = LolLobbyLobbyParticipantDto;

/** Faixa de colunas do Palco. Uma no lobby comum; duas (azul e vermelha) na sala personalizada. */
export function Stage({ band, children }: { band?: 'blue' | 'red'; children: ComponentChildren }) {
  return (
    <div class="rlc-stage" data-band={band}>
      {children}
    </div>
  );
}

interface ColumnProps {
  member: Participant | null;
  profile: Lcu['profile'];
  name: Lcu['name'];
  splash: Lcu['game']['splash'];
  isLocal?: boolean;
  showPositions?: boolean;
  /** Rotas em alta da fila e se a fila obriga a escolher uma delas (ranqueadas). */
  scarce?: readonly string[];
  forceScarce?: boolean;
  /** Grupo de 5: só a posição principal, como no client. */
  primaryOnly?: boolean;
  /** Nome no lugar do nome do invocador (bots). */
  label?: string;
  /** Própria coluna: os ícones de posição abrem o seletor. */
  editPositions?: boolean;
  /** Fila ranqueada (chave do `queueMap`) cujo elo a coluna mostra; null sem elo. */
  rankQueue?: string | null;
  /** Menu ⋯ do líder. */
  menu?: ComponentChildren;
  /** Conteúdo da vaga vazia (convidar, trocar de time, bot). */
  empty?: ComponentChildren;
  /** Jogo Rápido: as vagas (campeão e rota) do membro, abaixo do elo. */
  slots?: ComponentChildren;
  /** Jogo Rápido: skin da escolha principal, que vira o fundo da coluna. */
  splashSkin?: number;
  /** Jogo Rápido: cada um fica pronto na sala, então a coluna mostra o visto em vez de apagar quem falta. */
  readyMarks?: boolean;
  /** Faixa no topo da coluna (runas da escolha principal). */
  top?: ComponentChildren;
  /** Grupo na fila: a LCU marca todos como não prontos enquanto busca, e isso não é espera. */
  searching?: boolean;
}

export function Column({ member, profile, name, splash: splashOf, isLocal = false, showPositions = false, scarce, forceScarce, primaryOnly, label, editPositions = false, rankQueue = null, menu, empty, slots, searching = false, splashSkin, readyMarks = false, top }: ColumnProps) {
  const splash = useDecoded(useSplash(member, profile, splashOf, splashSkin));
  const resolved = useName(member, name);
  const title = useTitle(member);
  if (!member) {
    return (
      <div class="rlc-col" data-empty="true">
        <div class="rlc-col-empty">{empty}</div>
      </div>
    );
  }
  const body = (
    <>
      {!member.isBot && member.summonerIconId ? (
        <span class="rlc-col-icon">
          <img src={profileIcon(member.summonerIconId)} alt="" />
          {member.summonerLevel ? <small>{member.summonerLevel}</small> : null}
        </span>
      ) : null}
      <span class="rlc-col-name">
        <span class="rlc-col-nick">{label ?? resolved}</span>
        {member.isLeader ? <span class="rlc-col-leader" title={t('leaderMark')} aria-label={t('leaderMark')}> ★</span> : null}
      </span>
      {title ? <span class="rlc-col-title">{title}</span> : null}
      {showPositions ? <PositionIcons first={member.firstPositionPreference} second={member.secondPositionPreference} editable={editPositions} scarce={scarce} force={forceScarce} primaryOnly={primaryOnly} /> : null}
      {member.isBot ? null : <Rank puuid={member.puuid} queue={rankQueue} />}
      {slots}
    </>
  );
  // Quem ainda não pode entrar na fila (atualizando, com o client ocupado) fica apagado com reticências no meio.
  const waiting = !readyMarks && member.ready === false && !member.isBot && !searching;
  return (
    <div class="rlc-col" data-same-bg={splash && splash === shownBackground.value ? 'true' : undefined} data-local={isLocal ? 'true' : undefined} data-unready={waiting ? 'true' : undefined}>
      {waiting ? (
        <span class="rlc-col-wait" role="status" aria-label={t('socNotReady')} title={t('socNotReady')}>
          <i />
          <i />
          <i />
        </span>
      ) : null}
      {splash ? <div class="rlc-col-splash" style={{ backgroundImage: `url("${splash}")` }} /> : null}
      {top}
      <div class="rlc-col-info">
        {readyMarks && !member.isBot && !searching ? (
          <span class="rlc-col-ready" data-ready={member.ready ? 'true' : undefined} role="status" aria-label={t(member.ready ? 'socReady' : 'socNotReady')} title={t(member.ready ? 'socReady' : 'socNotReady')}>
            {member.ready ? '✓' : '…'}
          </span>
        ) : null}
        {body}
      </div>
      {menu}
    </div>
  );
}

/** Título de desafio do membro. */
function useTitle(member: Participant | null): string {
  const [title, setTitle] = useState('');
  const puuid = member && !member.isBot ? member.puuid : null;
  useEffect(() => {
    setTitle('');
    if (!puuid) return;
    let live = true;
    void getJson<{ title?: { name?: string } }>(`/lol-challenges/v1/summary-player-data/player/${encodeURIComponent(puuid)}`).then((s) => live && setTitle(s?.title?.name ?? ''));
    return () => void (live = false);
  }, [puuid]);
  return title;
}

/** Vaga de quem foi convidado e ainda não respondeu: o nome e "Convite enviado". */
export function Invited({ invite, name }: { invite: LolLobbyLobbyInvitationDto; name: Lcu['name'] }) {
  const who = useInviteName(invite, name);
  return (
    <div class="rlc-col-invited">
      <span class="rlc-col-nick">{who}</span>
      <small>{t('invitePending')}</small>
    </div>
  );
}

/** Nome do membro: `summonerName` quando vier, senão o Riot ID buscado pelo puuid. */
function useName(member: Participant | null, name: Lcu['name']): string {
  const [found, setFound] = useState<string | null>(null);
  const direct = member?.summonerName || null;
  const puuid = member && !direct && !member.isBot ? member.puuid : null;
  useEffect(() => {
    setFound(null);
    if (!puuid) return;
    let live = true;
    void name(puuid).then((n) => live && setFound(n));
    return () => void (live = false);
  }, [puuid, name]);
  return direct ?? found ?? '';
}

/** Splash do fundo de perfil do membro. Imagem que falha deixa só o gradiente da camada de baixo. */
function useSplash(member: Participant | null, profile: Lcu['profile'], splashOf: Lcu['game']['splash'], skin?: number): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const puuid = member && !member.isBot ? member.puuid : null;
  useEffect(() => {
    setUrl(null);
    if (!puuid) return;
    let live = true;
    void (skin ? Promise.resolve(skin) : profile(puuid).then((p) => p?.backgroundSkinId))
      .then((id) => splashOf(id))
      .then((u) => live && setUrl(u));
    return () => void (live = false);
  }, [puuid, profile, splashOf, skin]);
  return url;
}

/**
 * Arena: vagas por subtime e posição (1 em diante, como a LCU manda em `subteamIndex` e `intraSubteamPosition`).
 * Quem vier sem subtime, ou numa vaga já ocupada, fica na primeira vaga livre.
 */
export function arenaTeams(members: Participant[], slots: number, size: number): (Participant | null)[][] {
  const teams = Array.from({ length: Math.ceil(Math.max(slots, members.length) / size) }, () => Array<Participant | null>(size).fill(null));
  const loose: Participant[] = [];
  for (const m of members) {
    const row = teams[(m.subteamIndex ?? 0) - 1];
    const i = (m.intraSubteamPosition ?? 0) - 1;
    if (row && i >= 0 && i < size && !row[i]) row[i] = m;
    else loose.push(m);
  }
  for (const m of loose) {
    const row = teams.find((r) => r.includes(null))!;
    row[row.indexOf(null)] = m;
  }
  return teams;
}
