import { t } from '../i18n';
import type { Lcu } from '../lcu';
import { queueLabel } from '../screens/modes/queues';

/** Atalho de volta ao lobby aberto, em qualquer tela livre (na fila, a QueuePill faz esse papel). */
export function LobbyPill({ lcu, onOpen }: { lcu: Lcu; onOpen: () => void }) {
  const lobby = lcu.lobby.value.data;
  if (!lobby || lcu.search.value.data?.isCurrentlyInQueue) return null;
  const queue = lcu.queues.value.data?.find((q) => q.id === lobby.gameConfig.queueId);
  return (
    <button type="button" class="rlc-lobbypill" onClick={onOpen}>
      <strong>{t('lbBack')}</strong>
      <small>{`${queue ? queueLabel(queue) : ''} · ${lobby.members.length}/${lobby.gameConfig.maxLobbySize}`}</small>
    </button>
  );
}
