import { Voice } from './Voice';
import { ModeEmblem } from '../modes/Emblems';
import { queueGroup, queueLabel, type ModeGroupId } from '../modes/queues';
import type { ComponentChildren } from 'preact';
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { prefs } from '../../shell/prefs';
import { t } from '../../i18n';
import type { Lcu } from '../../lcu';
import { request } from '../../lcu/request';
import { Confirm } from '../../shell/overlays/Confirm';
import { rankedQueueOf } from '../../ui/Rank';
import { useAction } from '../../ui/useAction';
import { BotPicker, useBots } from './BotPicker';
import { formatClock, useClock } from './format';
import { FRIEND_DRAG, InviteFriends } from './InviteFriends';
import { Invites } from './Invites';
import { MemberMenu } from './MemberMenu';
import { Penalties, penaltiesOf } from './Penalties';
import { arenaTeams, Column, Invited, Stage, type Participant } from './Stage';
import { getJson } from '../profile/data';
import { arenaTeamSize } from '../champselect/logic';
import { QuickPlayEditor, slotsFilled, quickPlayProblem, SlotRunes, SlotStrip } from './QuickPlay';
import type { Champion } from '../../data/gamedata';
import { roseFindMatchHover } from '../../plugins/rose';

const MEMBERS = '/lol-lobby/v2/lobby/members';

/**
 * Quem apertou Pronto no grupo, por puuid. O `ready` dos membros em `/lol-lobby/v2/lobby` vem sempre ligado; o Pronto
 * do Jogo Rápido fica no grupo (parties), consultado a cada segundo enquanto há com quem esperar.
 */
function usePartyReady(active: boolean): Set<string> {
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    setIds(new Set());
    if (!active) return;
    let live = true;
    const read = async () => {
      const player = await getJson<{ currentParty?: { players?: Array<{ puuid: string; ready?: boolean }> } }>('/lol-lobby/v1/parties/player');
      const next = (player?.currentParty?.players ?? []).filter((p) => p.ready === true).map((p) => p.puuid);
      // Sem mudança, o mesmo conjunto: não redesenha a sala a cada segundo.
      if (live) setIds((old) => (old.size === next.length && next.every((id) => old.has(id)) ? old : new Set(next)));
    };
    void read();
    const timer = setInterval(() => void read(), 1000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [active]);
  return ids;
}

/**
 * Gaveta do lobby aberta (Jogo Rápido, convidar, bot). A gaveta fica dentro da tela e o chat da sala
 * fora, por cima: com ela aberta o App esconde o chat para não cobrir a gaveta.
 */
export const lobbyPanelOpen = signal(false);

/** Lobby no layout Palco: uma coluna por vaga e a barra flutuante com fila e busca. */
export function Lobby({ lcu, onModes }: { lcu: Lcu; onModes: () => void }) {
  const [panel, setPanel] = useState<null | 'invite' | { botTeam: number } | { qp: 0 | 1 }>(null);
  const [dropping, setDropping] = useState(false);
  const [champions, setChampions] = useState<Map<number, Champion>>(new Map());
  const quickPlay = lcu.lobby.value.data?.gameConfig.showQuickPlaySlotSelection === true;
  useEffect(() => {
    lobbyPanelOpen.value = panel !== null;
    return () => void (lobbyPanelOpen.value = false);
  }, [panel !== null]);
  useEffect(() => {
    if (!quickPlay) return;
    let live = true;
    void lcu.game.champions().then((m) => live && setChampions(m));
    return () => void (live = false);
  }, [quickPlay]);
  const [kicking, setKicking] = useState<Participant | null>(null);
  const bots = useBots(lcu.lobby.value.data?.gameConfig.isCustom === true, lcu.game);
  const switchTeam = useAction((team: number) => request('POST', `/lol-lobby/v2/lobby/team/TEAM${team === 100 ? 1 : 2}`));
  const moveTo = useAction((subteamIndex: number, intraSubteamPosition: number) => request('PUT', '/lol-lobby/v2/lobby/subteamData', { subteamIndex, intraSubteamPosition }));
  const raw = lcu.lobby.value.data;
  const partyReady = usePartyReady(quickPlay && (raw?.members.filter((m) => !m.isBot).length ?? 0) > 1);
  const withReady = <T extends { puuid: string; ready: boolean }>(m: T): T => ({ ...m, ready: partyReady.has(m.puuid) });
  const data = raw && quickPlay ? { ...raw, members: raw.members.map(withReady), localMember: withReady(raw.localMember) } : raw;
  // Lobby some antes da fase mudar (expulso, saiu): mostra vazio até a rota trocar.
  if (!data) return <section class="rlc-lobby" />;

  const local = data.localMember;
  const config = data.gameConfig;
  const leader = local.isLeader;
  const canInvite = leader || local.allowedInviteOthers;
  const isLocal = (m: Participant) => m.summonerId === local.summonerId;

  const memberMenu = (m: Participant, team: number = m.teamId) =>
    leader && m.isBot ? (
      <MemberMenu
        items={[{ label: t('removeBot'), run: () => void request('DELETE', `/lol-lobby/v1/lobby/custom/bots/${encodeURIComponent(m.summonerInternalName || 'bot')}/${encodeURIComponent(m.botUuid)}/${team}`).catch(() => {}) }]}
      />
    ) : leader && !isLocal(m) ? (
      <MemberMenu
        items={[
          { label: t('promote'), run: () => void request('POST', `${MEMBERS}/${m.summonerId}/promote`).catch(() => {}) },
          m.allowedInviteOthers
            ? { label: t('revokeInvite'), run: () => void request('POST', `${MEMBERS}/${m.summonerId}/revoke-invite`).catch(() => {}) }
            : { label: t('grantInvite'), run: () => void request('POST', `${MEMBERS}/${m.summonerId}/grant-invite`).catch(() => {}) },
          { label: t('kick'), run: () => setKicking(m) },
        ]}
      />
    ) : null;

  const inviteSlot =
    leader || local.allowedInviteOthers ? (
      <button type="button" class="rlc-col-invite" onClick={() => setPanel('invite')}>
        + {t('invite')}
      </button>
    ) : null;

  const queue = lcu.queues.value.data?.find((q) => q.id === config.queueId);
  const queueName = queue ? queueLabel(queue) : '';
  const column = (m: Participant | null, key: string, empty: ComponentChildren, team?: number) => (
    <Column
      key={m ? m.puuid || m.botUuid : key}
      member={m}
      profile={lcu.profile}
      name={lcu.name}
      splash={lcu.game.splash}
      isLocal={m ? isLocal(m) : false}
      showPositions={!config.isCustom && config.showPositionSelector}
      scarce={data.scarcePositions ?? []}
      forceScarce={config.shouldForceScarcePositionSelection === true}
      primaryOnly={data.members.length >= 5}
      label={m?.isBot ? (bots.find((b) => b.id === m.botChampionId)?.name ?? t('bot')) : undefined}
      editPositions={m ? isLocal(m) : false}
      rankQueue={rankedQueueOf(config.queueId)}
      menu={m ? memberMenu(m, team) : null}
      empty={empty}
      searching={lcu.search.value.data?.isCurrentlyInQueue === true}
      readyMarks={quickPlay}
      splashSkin={quickPlay && m && !m.isBot ? m.playerSlots?.[0]?.skinId || (m.playerSlots?.[0]?.championId ?? 0) * 1000 || undefined : undefined}
      top={quickPlay && m && !m.isBot && m.playerSlots?.[0]?.championId ? <SlotRunes perks={m.playerSlots[0].perks} /> : undefined}
      slots={quickPlay && m && !m.isBot ? <SlotStrip slots={m.playerSlots} champions={champions} onEdit={isLocal(m) ? (i) => setPanel({ qp: i }) : undefined} /> : undefined}
    />
  );

  let stage: ComponentChildren;
  let bar: ComponentChildren;
  if (config.isCustom) {
    // Sala personalizada: um Palco por time. Vaga do outro time troca de time; o líder também põe bot.
    const size = Math.max(1, config.numPlayersPerTeam);
    // A LCU manda teamId 0 nos membros da sala: o time é a lista em que o membro está.
    const same = (a: Participant, b: Participant) => (a.puuid !== '' && a.puuid === b.puuid) || a.summonerId === b.summonerId;
    const localTeam = config.customTeam100.some((m) => same(m, local)) ? 100 : config.customTeam200.some((m) => same(m, local)) ? 200 : 0;
    const band = (team: 100 | 200, members: Participant[]) => (
      <Stage band={team === 100 ? 'blue' : 'red'}>
        {Array.from({ length: Math.max(size, members.length) }, (_, i) =>
          column(
            members[i] ?? null,
            `${team}-${i}`,
            <>
              {localTeam !== team ? (
                <button type="button" disabled={switchTeam.pending} onClick={() => switchTeam.run(team)}>
                  {t('switchTeam')}
                </button>
              ) : null}
              {leader ? (
                <button type="button" onClick={() => setPanel({ botTeam: team })}>
                  {t('addBot')}
                </button>
              ) : null}
            </>,
            team,
          ),
        )}
      </Stage>
    );
    const spectators = config.customSpectators.length;
    stage = (
      <>
        {band(100, config.customTeam100)}
        {band(200, config.customTeam200)}
      </>
    );
    bar = (
      <LobbyBar
        lcu={lcu}
        title={config.customLobbyName}
        subtitle={[queueName, spectators === 1 ? t('spectatorOne') : spectators > 1 ? `${spectators} ${t('spectatorMany')}` : ''].filter(Boolean).join(' · ')}
        leader={leader}
        start={leader ? { label: t('start'), path: '/lol-lobby/v1/lobby/custom/start-champ-select', enabled: true } : null}
      >
        {inviteSlot}
      </LobbyBar>
    );
  } else {
    const arena = config.gameMode === 'CHERRY';
    if (arena) {
      // Arena: até 18 vagas não cabem em colunas; vira uma grade de times (trios ou duplas). Vaga livre leva o
      // jogador para lá; o convite sai das vagas e vai para a barra.
      const size = arenaTeamSize(config.queueId);
      stage = (
        <div class="rlc-arena" data-size={size}>
          {arenaTeams(data.members, config.maxLobbySize, size).map((row, ti) => {
            const label = `${t('arenaTeam')} ${ti + 1}`;
            return (
              <section key={ti} class="rlc-arena-team" aria-label={label} data-mine={row.some((m) => m && isLocal(m)) ? 'true' : undefined}>
                <header class="rlc-arena-head">
                  <span>{label}</span>
                  <small>
                    {row.filter(Boolean).length}/{size}
                  </small>
                </header>
                <div class="rlc-arena-slots">
                  {row.map((m, pi) =>
                    column(
                      m,
                      `arena-${ti}-${pi}`,
                      <button type="button" disabled={moveTo.pending} onClick={() => moveTo.run(ti + 1, pi + 1)}>
                        {t('arenaMoveHere')}
                      </button>,
                    ),
                  )}
                </div>
              </section>
            );
          })}
        </div>
      );
    } else {
      const size = Math.max(config.maxLobbySize, data.members.length);
      // A minha vaga fica sempre no meio; os outros se espalham para os lados, e as vagas livres completam.
      const order = centreOut(size);
      const slots: Array<(typeof data.members)[number] | null> = Array(size).fill(null);
      [...data.members].sort((x, y) => Number(isLocal(y)) - Number(isLocal(x))).forEach((m, i) => (slots[order[i]!] = m));
      // Convidados que ainda não responderam aparecem nas primeiras vagas livres, como no client da Riot; o Convidar
      // continua na vaga (pode haver mais convites que vagas).
      const pending = (data.invitations ?? []).filter((v) => v.state === 'Pending' && !data.members.some((m) => m.puuid === v.toPuuid));
      stage = (
        <Stage>
          {slots.map((m, i) => {
            const invite = pending[order.indexOf(i) - data.members.length];
            return column(
              m,
              `empty-${i}`,
              invite ? (
                <>
                  <Invited invite={invite} name={lcu.name} />
                  {inviteSlot}
                </>
              ) : (
                inviteSlot
              ),
            );
          })}
        </Stage>
      );
    }
    const waiting = quickPlay ? readyState(local, data.members, leader) : null;
    bar = (
      <LobbyBar
        lcu={lcu}
        title={queueName}
        subtitle={quickPlay ? (quickPlayProblem(data.restrictions, data.scarcePositions) ?? undefined) : undefined}
        onTitle={leader ? onModes : undefined}
        leader={leader}
        partyType={data.partyType}
        readied={waiting?.readied}
        // Jogo Rápido: a LCU deixa `canStartActivity` ligado mesmo com vaga inválida; a restrição QP é quem diz.
        start={waiting ? waiting.start : leader ? { label: t('findMatch'), path: '/lol-lobby/v2/lobby/matchmaking/search', enabled: data.canStartActivity && !(quickPlay && quickPlayProblem(data.restrictions, data.scarcePositions)) } : null}
      >
        {arena && (leader || local.allowedInviteOthers) ? (
          <button type="button" class="rlc-button" data-variant="pill" onClick={() => setPanel('invite')}>
            + {t('invite')}
          </button>
        ) : null}
      </LobbyBar>
    );
  }

  return (
    // Entrada: colunas sobem uma a uma saindo do desfoque, a barra por último (só ao montar a tela).
    <section
      class="rlc-lobby"
      data-style={prefs.value.lobbyStyle}
      data-custom={config.isCustom ? 'true' : undefined}
      data-enter={prefs.value.lobbyAnim && prefs.value.motion !== 'off' ? 'true' : undefined}
      data-drop={dropping ? 'true' : undefined}
      // Amigo arrastado da gaveta: soltar em qualquer ponto do lobby convida (quem já está aqui é ignorado).
      onDragOver={(e) => {
        if (!canInvite || !e.dataTransfer?.types.includes(FRIEND_DRAG)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (!dropping) setDropping(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        const id = Number(e.dataTransfer?.getData(FRIEND_DRAG));
        if (!canInvite || !id) return;
        e.preventDefault();
        if (!data.members.some((m) => m.summonerId === id)) void request('POST', '/lol-lobby/v2/lobby/invitations', [{ toSummonerId: id }]).catch(() => {});
      }}
    >
      {prefs.value.lobbyStyle === 'classic' ? null : (
        <header class="rlc-lobby-head">
          <ModeEmblem id={lobbyEmblem(lcu)} />
          <div>
            <h2>{config.isCustom ? config.customLobbyName : queueName}</h2>
            <small>{`${data.members.length}/${config.maxLobbySize} · ${t(data.partyType === 'open' ? 'openLobby' : 'closedLobby')}`}</small>
          </div>
          {leader && !config.isCustom ? (
            <button type="button" class="rlc-button" onClick={onModes}>
              {t('changeMode')}
            </button>
          ) : null}
        </header>
      )}
      {stage}
      {bar}
      {panel === 'invite' ? <InviteFriends friends={lcu.friends.value.data ?? []} exclude={new Set(data.members.map((m) => m.puuid))} onClose={() => setPanel(null)} /> : null}
      {panel && typeof panel === 'object' && 'qp' in panel ? <QuickPlayEditor lcu={lcu} slots={local.playerSlots} queueId={config.queueId} summonerId={local.summonerId} initial={panel.qp} scarce={data.scarcePositions} onClose={() => setPanel(null)} /> : null}
      {panel && typeof panel === 'object' && 'botTeam' in panel ? <BotPicker bots={bots} teamId={panel.botTeam} onClose={() => setPanel(null)} /> : null}
      {kicking ? (
        <Confirm
          message={`${t('kickConfirm')} ${kicking.summonerName}`}
          confirmLabel={t('kick')}
          onConfirm={() => {
            void request('POST', `${MEMBERS}/${kicking.summonerId}/kick`).catch(() => {});
            setKicking(null);
          }}
          onCancel={() => setKicking(null)}
        />
      ) : null}
    </section>
  );
}

const READY = '/lol-lobby/v1/parties/ready';

/**
 * Pronto do Jogo Rápido em grupo: o botão conta quem já está pronto ("Pronto 1/2"), para todos. O líder passa a ter o
 * Encontrar partida quando os outros já estão prontos (ele fica pronto ao buscar). Sozinho, nada muda (null).
 */
function readyState(me: Participant, members: Participant[], leader: boolean) {
  const humans = members.filter((m) => !m.isBot);
  if (humans.length < 2) return null;
  const others = humans.filter((m) => m.puuid !== me.puuid);
  if (leader && others.every((m) => m.ready)) return null;
  const count = others.filter((m) => m.ready).length + (me.ready ? 1 : 0);
  return {
    readied: me.ready,
    start: { label: `${t('qpReady')} ${count}/${humans.length}`, path: READY, put: 1, enabled: !me.ready && slotsFilled(me.playerSlots) },
  };
}

/** Posições de um palco de `size` vagas, do meio para os lados: 5 → 2, 1, 3, 0, 4. */
export function centreOut(size: number): number[] {
  const mid = Math.floor(size / 2);
  return Array.from({ length: size }, (_, i) => mid + (i % 2 ? -1 : 1) * Math.ceil(i / 2));
}

/** Emblema do modo do lobby: pelo grupo da fila; sem a fila na lista (ainda carregando), pelo `gameMode`. */
export function lobbyEmblem(lcu: Lcu): ModeGroupId {
  const config = lcu.lobby.value.data?.gameConfig;
  const q = lcu.queues.value.data?.find((x) => x.id === config?.queueId);
  if (q) return queueGroup(q);
  const mode = config?.gameMode ?? '';
  return mode === 'ARAM' || mode.startsWith('KIWI') ? 'aram' : mode === 'CLASSIC' || mode === 'SWIFTPLAY' ? 'sr' : 'other';
}

interface BarProps {
  lcu: Lcu;
  title: string;
  subtitle?: string;
  onTitle?: () => void;
  leader: boolean;
  /** Ausente na sala personalizada, que não tem lobby aberto ou fechado. */
  partyType?: string;
  /** Ação principal: a do líder (Encontrar partida ou Iniciar) ou o Pronto de quem não é líder no Jogo Rápido. */
  start: { label: string; path: string; enabled: boolean; put?: number } | null;
  /** Já deu Pronto no Jogo Rápido: o Sair vira "cancelar o pronto", como o X do client. */
  readied?: boolean;
  children?: ComponentChildren;
}

/** Barra flutuante do Palco. Em busca, vira cronômetro com estimativa e Cancelar. */
export function LobbyBar({ lcu, title, subtitle, onTitle, leader, partyType, start, readied, children }: BarProps) {
  const unready = useAction(() => request('PUT', READY, 0));
  const leave = useAction(() => request('DELETE', '/lol-lobby/v2/lobby'));
  const begin = useAction((path: string, put?: number) => (put === undefined ? request('POST', path) : request('PUT', path, put)));
  const cancel = useAction(() => request('DELETE', '/lol-lobby/v2/lobby/matchmaking/search'));
  const party = useAction((type: string) => request('PUT', '/lol-lobby/v2/lobby/partyType', type));
  const search = lcu.search.value.data;
  // A fila normal fica na fase Lobby enquanto procura; só a busca diz se está na fila.
  const searching = search?.isCurrentlyInQueue === true;
  const clock = useClock(search?.timeInQueue ?? 0, searching);
  const lobby = lcu.lobby.value.data;
  const penalties = { restrictions: [...(lobby?.restrictions ?? []), ...(lobby?.warnings ?? [])], lowPriority: search?.lowPriorityData, localPuuid: lobby?.localMember.puuid ?? '' };
  const first = search?.errors?.[0];
  // Com a mesma punição já listada pela sala, o erro da busca não repete o tempo.
  const error = first && !(first.penaltyTimeRemaining > 0 && penaltiesOf(penalties, Date.now()).length) ? first : undefined;

  return (
    <div class="rlc-bar-wrap">
      <Penalties {...penalties} />
      {error ? (
        <div class="rlc-bar-error" role="status">
          {error.message}
          {error.penaltyTimeRemaining > 0 ? <strong> {formatClock(error.penaltyTimeRemaining)}</strong> : null}
        </div>
      ) : null}
      <div
        class="rlc-bar"
        data-searching={searching ? 'true' : undefined}
        // Quanto da espera estimada já passou (0 a 1): a linha de progresso no fundo da pílula.
        style={searching && search?.estimatedQueueTime ? { '--queue-p': Math.min(1, clock / search.estimatedQueueTime).toFixed(3) } : undefined}
      >
        {/* Seletor de modo só com o emblema (o nome fica no balão): não encolhe até sumir com a barra cheia. */}
        {onTitle && !searching ? (
          <button type="button" class="rlc-bar-mode" aria-label={`${t('changeMode')}: ${title}`} title={title} onClick={onTitle}>
            <ModeEmblem id={lobbyEmblem(lcu)} />
            <span class="rlc-bar-caret" aria-hidden="true">▾</span>
          </button>
        ) : (
          // Sem trocar (não líder, sala personalizada, na fila): o nome fica escrito ao lado.
          <span class="rlc-bar-mode" aria-hidden="true">
            <ModeEmblem id={lobbyEmblem(lcu)} />
          </span>
        )}
        {subtitle || !onTitle || searching ? (
          <div class="rlc-bar-title">
            {!onTitle || searching ? <span class="rlc-bar-queue">{title}</span> : null}
            {subtitle ? <small>{subtitle}</small> : null}
          </div>
        ) : null}
        {leader && partyType && !searching ? (
          <button type="button" class="rlc-button" data-variant="pill" disabled={party.pending} onClick={() => party.run(partyType === 'open' ? 'closed' : 'open')}>
            {partyType === 'open' ? t('openLobby') : t('closedLobby')}
          </button>
        ) : null}
        {children}
        {searching ? null : readied ? (
          <button type="button" class="rlc-button" data-variant="danger" disabled={unready.pending} onClick={() => unready.run()}>
            ✕ {t('qpCancelReady')}
          </button>
        ) : (
          <button type="button" class="rlc-button" data-variant="danger" disabled={leave.pending} onClick={() => leave.run()}>
            {t('leave')}
          </button>
        )}
        {/* A LCU lista o próprio jogador (quem criou a sala) como convite aceito: fica de fora. */}
        <Invites
          invitations={(lcu.lobby.value.data?.invitations ?? []).filter((v) => v.toPuuid !== lcu.lobby.value.data?.localMember.puuid)}
          name={lcu.name}
          canInvite={leader || lcu.lobby.value.data?.localMember.allowedInviteOthers === true}
        />
        <Voice lcu={lcu} />
        <div class="rlc-bar-end">
          {searching ? (
            <>
              <span class="rlc-bar-clock">{formatClock(clock)}</span>
              <small>
                {formatClock(search?.estimatedQueueTime ?? 0)} {t('estimated')}
              </small>
              {leader ? (
                <button type="button" class="rlc-button" disabled={cancel.pending} onClick={() => cancel.run()}>
                  {t('cancel')}
                </button>
              ) : null}
            </>
          ) : start ? (
            <button type="button" class="rlc-button" data-variant="primary" disabled={!start.enabled || begin.pending} onMouseEnter={roseFindMatchHover} onClick={() => begin.run(start.path, start.put)}>
              {start.label}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

