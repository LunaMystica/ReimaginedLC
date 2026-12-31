import { useEffect, useState } from 'preact/hooks';
import { t, type TextKey } from '../../i18n';
import type { LolLobbyEligibilityRestriction, LolMatchmakingMatchmakingLowPriorityData } from '../../lcu/types';

/** Restrições da sala que são punições (as outras, como tamanho do grupo, não têm o que contar). */
const KINDS: Partial<Record<string, TextKey>> = {
  PlayerDodgeRestriction: 'penDodge',
  PlayerReadyCheckFailRestriction: 'penReadyCheck',
  PlayerLeaverBustedRestriction: 'penLeaver',
  PlayerLeaverQueueLockoutRestriction: 'penLeaver',
  PlayerLeaverTaintedWarningRestriction: 'penWarning',
  PlayerDisruptiveVoiceTeamMuteWarning: 'penWarning',
  PlayerDisruptiveGameplayLockoutRestriction: 'penSuspended',
  PlayerQueueSuspendedRestriction: 'penSuspended',
  PlayerRankedSuspensionRestriction: 'penRanked',
  PlayerBannedRestriction: 'penBanned',
  PlayerBingeRestriction: 'penTime',
  PlayerTimedRestriction: 'penTime',
  PlayerTimePlayedRestriction: 'penTime',
};

/** Tempo que falta: m:ss, ou horas e minutos quando passa de uma hora. */
export function formatLeft(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

interface Props {
  restrictions: LolLobbyEligibilityRestriction[];
  lowPriority?: LolMatchmakingMatchmakingLowPriorityData;
  localPuuid: string;
}

/** Punições ativas listadas pelo client, com o tempo que falta. */
export function penaltiesOf({ restrictions, lowPriority, localPuuid }: Props, now: number) {
  const list: Array<{ key: string; label: TextKey; left: number | null; other: boolean }> = [];
  for (const r of restrictions) {
    const label = KINDS[r.restrictionCode];
    if (!label) continue;
    // O client manda em milissegundos; valores pequenos são segundos.
    const until = r.expiredTimestamp > 0 ? (r.expiredTimestamp < 1e12 ? r.expiredTimestamp * 1000 : r.expiredTimestamp) : 0;
    if (until && until <= now) continue;
    const other = !!r.puuids?.length && !r.puuids.includes(localPuuid);
    list.push({ key: `${r.restrictionCode}:${other}`, label, left: until ? (until - now) / 1000 : null, other });
  }
  const low = lowPriority?.penaltyTimeRemaining ?? 0;
  if (low > 0) list.push({ key: 'low', label: 'penLowPrio', left: low, other: false });
  return list;
}

export function Penalties(props: Props) {
  const [now, setNow] = useState(Date.now());
  const list = penaltiesOf(props, now);
  const ticking = list.length > 0;
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [ticking]);
  return (
    <>
      {list.map((p) => (
        <div class="rlc-bar-error" role="status" key={p.key}>
          {t(p.label)}
          {p.other ? ` (${t('penMember')})` : ''}
          {p.left !== null ? <strong> {formatLeft(p.left)}</strong> : null}
        </div>
      ))}
    </>
  );
}
