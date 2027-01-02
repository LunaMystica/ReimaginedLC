import { useMemo } from 'preact/hooks';
import type { Lcu } from '../../lcu';
import { useConversation } from '../social/Chat';
import type { Session } from './logic';
import { ownSona, sonaNotice, type SonaRow } from './sonaStats';

export interface SonaRows {
  games: number;
  rows: Map<number, SonaRow>;
}

/** Números do Sona por vaga e o último aviso dele, lidos da sala da seleção (o chat pode estar recolhido). */
export function useSona(lcu: Lcu, session: Session | null | undefined): { stats: SonaRows | undefined; notice: string | null } {
  const room = (session?.chatDetails as { multiUserChatId?: string } | undefined)?.multiUserChatId;
  const id = room ? (lcu.conversations.value.data?.find((c) => c.id.startsWith(room))?.id ?? null) : null;
  const messages = useConversation(lcu, id);
  const me = lcu.chatMe.value.data?.puuid;
  const last = [...messages].reverse().find((m) => ownSona(m, me));
  const noted = [...messages].reverse().find((m) => sonaNotice(m, me));
  // O andar vale a ordem do time na hora da mensagem: trocas de ordem depois não embaralham os cartões.
  const table = useMemo(() => {
    const stats = last && ownSona(last, me);
    if (!stats || !session) return undefined;
    const rows = new Map<number, SonaRow>();
    session.myTeam.forEach((c, i) => {
      const row = stats.rows.get(i + 1);
      if (row) rows.set(c.cellId, row);
    });
    return { games: stats.games, rows };
  }, [last?.id]);
  return { stats: table, notice: noted ? sonaNotice(noted, me) : null };
}
