// Estatísticas do time que o plugin Sona escreve no chat da seleção: aqui elas são lidas da mensagem para
// aparecerem nos cartões dos aliados, e a mensagem some do chat (só na minha tela).

export interface SonaRow {
  title: string;
  winRate: string;
  kda: string;
  score: string;
  /** Pontuação do ARAM Caos ("Hex"); nos outros modos é a nota geral. */
  hex: boolean;
}
export interface SonaStats {
  games: number;
  /** Por andar (F1 = primeiro da lista do meu time). */
  rows: Map<number, SonaRow>;
}

export function parseSona(body: string): SonaStats | null {
  const [head = '', ...lines] = body.split('\n');
  if (!/^Sona(助手)? ♫/.test(head)) return null;
  const rows = new Map<number, SonaRow>();
  let floors = 0;
  for (const line of lines) {
    const m = /^(?:F(\d+)|(\d+)楼): (.+)$/.exec(line.trim());
    if (!m) continue;
    floors++;
    const [title = '', wr = '', kda = '', score = ''] = m[3]!.split('|');
    const winRate = /[\d.]+%/.exec(wr)?.[0];
    // Sem partidas recentes a linha vem com "--": o cartão fica com os números dele.
    if (!winRate) continue;
    rows.set(Number(m[1] ?? m[2]), { title, winRate, kda: /Perfect|[\d.]+/.exec(kda.replace('KDA', ''))?.[0] ?? '', score: /[\d.]+$/.exec(score)?.[0] ?? '', hex: /Hex|海斗/.test(score) });
  }
  return floors ? { games: Number(/\d+/.exec(head)?.[0] ?? 0), rows } : null;
}

type Msg = { body: string; type: string; fromPuuid?: string };
/** Só eu vejo (tipo local) ou fui eu que mandei para a sala. */
const isMine = (m: Msg, me: string | undefined) => (m.type !== 'chat' && m.type !== 'groupchat') || (!!me && m.fromPuuid === me);

/** Estatísticas do time na mensagem do meu Sona. A dos outros fica no chat. */
export const ownSona = (m: Msg, me: string | undefined): SonaStats | null => (isMine(m, me) ? parseSona(m.body) : null);

/** Aviso curto do meu Sona (build pronta, runas aplicadas, lado do mapa), sem a assinatura. */
export function sonaNotice(m: Msg, me: string | undefined): string | null {
  if (!isMine(m, me) || parseSona(m.body)) return null;
  const text = /^Sona(?:助手)? ♫\s*([\s\S]+)$/.exec(m.body)?.[1] ?? / - Sona$/.exec(m.body)?.input?.replace(/ - Sona$/, '');
  return text?.trim() || null;
}

/** Mensagem do meu Sona que a seleção mostra fora do chat. */
export const fromMySona = (m: Msg, me: string | undefined) => !!(ownSona(m, me) ?? sonaNotice(m, me));
