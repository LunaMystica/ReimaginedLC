import { useEffect, useState } from 'preact/hooks';
import { t } from '../../i18n';
import type { Lcu } from '../../lcu';
import { request } from '../../lcu/request';
import type { LolLobbyQuickPlayPresetSlotDto } from '../../lcu/types';
import type { Champion, Spell } from '../../data/gamedata';
import { RoleIcon } from '../../ui/RoleIcon';
import { SkinPreview } from '../../ui/SkinPreview';
import { RandomSkinControls } from '../../ui/RandomSkinControls';
import { favouritesFirst, MAX_PRESETS, prefs, randomSkinId, setPrefs, toggleFavSkin } from '../../shell/prefs';
import { useAction } from '../../ui/useAction';
import { useEscape } from '../../ui/useEscape';
import { lazyView } from '../../shell/lazy';
import { getJson, perks as perksById } from '../profile/data';
import type { Perk } from '../profile/data';
import { POSITIONS, positionKey, type Position } from './format';

export type Slot = LolLobbyQuickPlayPresetSlotDto;

const SLOTS = '/lol-lobby/v1/lobby/members/localMember/player-slots';
const FLASH = 4;
const SMITE = 11;
/** Feitiço que o client põe ao sair da selva, por rota (o resto fica com Curar). */
const ROUTE_SPELL: Record<string, number> = { TOP: 12, MIDDLE: 14, BOTTOM: 7, UTILITY: 3 };
const HEAL = 7;

const emptySlot = (): Slot => ({ championId: 0, skinId: 0, positionPreference: 'UNSELECTED', perks: '', spell1: FLASH, spell2: 14 });

/** Duas vagas sempre (a secundária some no Preencher): a LCU pode mandar menos. */
export function normalizeSlots(slots: Slot[] | undefined): [Slot, Slot] {
  return [slots?.[0] ?? emptySlot(), slots?.[1] ?? emptySlot()];
}

/** A secundária não conta quando a principal é Preencher, como no client. */
export const secondaryHidden = (primary: string) => primary === 'FILL';

/**
 * Feitiços ao trocar de rota, como o client (`getSpellIdsWithSmiteAssignedIfAppropriate`): selva põe Golpear (no lugar
 * do que não é Flash); sair da selva troca Golpear pelo feitiço da rota.
 */
export function spellsFor(position: string, spell1: number, spell2: number): [number, number] {
  if (position === 'JUNGLE') {
    if (spell1 === SMITE || spell2 === SMITE) return [spell1, spell2];
    return spell1 === FLASH ? [spell1, SMITE] : [SMITE, spell2];
  }
  const swap = ROUTE_SPELL[position] ?? HEAL;
  const pick = (s: number, other: number) => (s === SMITE ? (other === swap ? HEAL : swap) : s);
  return [pick(spell1, spell2), pick(spell2, spell1)];
}

/** Rota nova na vaga `i`: repetir a rota da outra vaga troca as duas. Feitiços seguem a rota. */
export function withPosition(slots: [Slot, Slot], i: 0 | 1, p: Position): [Slot, Slot] {
  const next: [Slot, Slot] = [{ ...slots[0] }, { ...slots[1] }];
  const other = next[1 - i]!;
  if (other.positionPreference === p) other.positionPreference = next[i]!.positionPreference;
  next[i]!.positionPreference = p;
  for (const s of next) [s.spell1, s.spell2] = spellsFor(s.positionPreference, s.spell1, s.spell2);
  return next;
}

/** Campeão novo na vaga `i` (skin padrão); escolher o da outra vaga troca os campeões. */
export function withChampion(slots: [Slot, Slot], i: 0 | 1, championId: number, perks: string): [Slot, Slot] {
  const next: [Slot, Slot] = [{ ...slots[0] }, { ...slots[1] }];
  const other = next[1 - i]!;
  if (other.championId === championId) [other.championId, other.skinId, other.perks] = [next[i]!.championId, next[i]!.skinId, next[i]!.perks];
  Object.assign(next[i]!, { championId, skinId: championId * 1000, perks });
  // Vaga nova chega com feitiços 0: Flash e o da rota.
  for (const s of next) if (!s.spell1 || !s.spell2) [s.spell1, s.spell2] = spellsFor(s.positionPreference, FLASH, ROUTE_SPELL[s.positionPreference] ?? HEAL);
  return next;
}

/** Página de runas recomendada que o próprio client usa no Jogo Rápido (já vem como texto JSON). */
const perksFor = (championId: number, position: string) =>
  getJson<string>(`/lol-perks/v1/quick-play-selections/champion/${championId}/position/${position === 'UNSELECTED' || position === 'FILL' ? 'MIDDLE' : position}`).then((p) => (typeof p === 'string' ? p : ''));

const save = (slots: Slot[]) => request('PUT', SLOTS, slots);

// O editor de runas é o da seleção de campeões (outro pedaço do código): só baixa quando o lápis abre.
const RuneEditor = lazyView(() => import('../champselect/RuneEditor').then((m) => m.RuneEditor));

interface RunePage {
  id: number;
  name: string;
  isValid: boolean;
  lastModified?: number;
  selectedPerkIds: number[];
  primaryStyleId: number;
  subStyleId: number;
}
/**
 * Depois do editor: a página criada ou alterada lá (a mais recente entre as que mudaram), para a vaga passar a usá-la.
 * Nada mudou: null (a vaga fica como estava).
 */
export function editedPage(before: RunePage[], after: RunePage[]): RunePage | null {
  const old = new Map(before.map((p) => [p.id, p.lastModified ?? 0]));
  const changed = after.filter((p) => p.isValid && p.selectedPerkIds?.length && old.get(p.id) !== (p.lastModified ?? 0));
  return changed.sort((a, b) => (b.lastModified ?? 0) - (a.lastModified ?? 0))[0] ?? null;
}

/** Página de runas no formato que a vaga guarda (o mesmo texto JSON que o client monta). */
export const pagePerks = (p: Pick<RunePage, 'selectedPerkIds' | 'primaryStyleId' | 'subStyleId'>) =>
  JSON.stringify({ perkIds: p.selectedPerkIds, perkStyle: p.primaryStyleId, perkSubStyle: p.subStyleId });

interface SkinEntry {
  id: number;
  name: string;
  tilePath?: string;
  ownership?: { owned?: boolean };
  chromas?: Array<{ id: number; name: string; colors?: string[]; chromaPath?: string; ownership?: { owned?: boolean } }>;
}

const skinsUrl = (summonerId: number, championId: number) => `/lol-champions/v1/inventories/${summonerId}/champions/${championId}/skins`;
/** Só as possuídas (a padrão sempre entra), cada uma com as cromas possuídas. */
const ownedOnly = (list: SkinEntry[] | null, championId: number) =>
  (list ?? []).filter((s) => s.ownership?.owned || s.id === championId * 1000).map((s) => ({ ...s, chromas: (s.chromas ?? []).filter((c) => c.ownership?.owned) }));

/** Skins possuídas do campeão da vaga (a padrão sempre entra). */
function useOwnedSkins(summonerId: number, championId: number): SkinEntry[] {
  const [skins, setSkins] = useState<SkinEntry[]>([]);
  useEffect(() => {
    setSkins([]);
    if (!championId) return;
    let live = true;
    void getJson<SkinEntry[]>(skinsUrl(summonerId, championId)).then((l) => live && setSkins(ownedOnly(l, championId)));
    return () => void (live = false);
  }, [summonerId, championId]);
  return skins;
}

/** As vagas que contam têm campeão e rota (a secundária não conta no Preencher). */
export function slotsFilled(slots: Slot[] | undefined): boolean {
  const [a, b] = normalizeSlots(slots);
  return (secondaryHidden(a.positionPreference) ? [a] : [a, b]).every((s) => s.championId > 0 && s.positionPreference !== 'UNSELECTED');
}

/** Restrição do Jogo Rápido que impede a fila, em texto; as rotas em falta entram na mensagem. Null sem restrição QP. */
export function quickPlayProblem(restrictions: Array<{ restrictionCode: string }> | undefined, scarce: string[] | undefined): string | null {
  const r = restrictions?.find((x) => x.restrictionCode.startsWith('QP'));
  if (!r) return null;
  if (r.restrictionCode === 'QPInvalidChampionSelectionRestriction') return t('qpNeedChampion');
  if (/Scarce/.test(r.restrictionCode)) return `${t('qpNeedScarce')} ${(scarce ?? []).map((p) => t(positionKey(p) ?? 'lobbyPosNone')).join(', ')}`;
  if (/NonUnique/.test(r.restrictionCode)) return t('qpNotUnique');
  return t('qpInvalid');
}

/** O texto JSON que a vaga guarda; vazio ou quebrado vira null. */
function parsePage(json: string | undefined): { perkIds?: number[]; perkSubStyle?: number } | null {
  try {
    return json ? (JSON.parse(json) as { perkIds?: number[]; perkSubStyle?: number }) : null;
  } catch {
    return null;
  }
}

/** Runas da vaga no topo da coluna: a principal grande, as outras em fila e a árvore secundária. */
export function SlotRunes({ perks: json }: { perks: string | undefined }) {
  const [all, setAll] = useState<Map<number, Perk> | null>(null);
  useEffect(() => {
    let live = true;
    void perksById().then((m) => live && setAll(m));
    return () => void (live = false);
  }, []);
  const page = parsePage(json);
  // Os últimos três ids são os fragmentos de atributo, que não estão no catálogo de runas.
  const ids = [...(page?.perkIds?.slice(0, 6) ?? []), page?.perkSubStyle ?? 0].filter((id) => all?.has(id));
  if (!all || !ids.length) return null;
  return (
    <span class="rlc-qp-top" role="img" aria-label={ids.map((id) => all.get(id)!.name).join(', ')}>
      {ids.map((id) => (
        <img key={id} src={all.get(id)!.icon} title={all.get(id)!.name} alt="" />
      ))}
    </span>
  );
}

/** Miniaturas das vagas na coluna de qualquer membro: campeão e rota de cada uma. */
export function SlotStrip({ slots, champions, onEdit }: { slots: Slot[] | undefined; champions: Map<number, Champion>; onEdit?: (i: 0 | 1) => void }) {
  const [a, b] = normalizeSlots(slots);
  const shown: Array<[0 | 1, Slot]> = secondaryHidden(a.positionPreference) ? [[0, a]] : [[0, a], [1, b]];
  return (
    <span class="rlc-qp-strip">
      {shown.map(([i, s]) => {
        const champ = champions.get(s.championId);
        const label = `${t(i === 0 ? 'lobbyPosPrimary' : 'lobbyPosSecondary')}: ${champ?.name ?? t('qpPickChampion')} · ${t(positionKey(s.positionPreference) ?? 'lobbyPosNone')}`;
        const body = (
          <>
            {champ?.icon ? <img src={champ.icon} alt="" /> : <i aria-hidden="true">+</i>}
            <RoleIcon role={s.positionPreference} />
          </>
        );
        return onEdit ? (
          <button type="button" key={i} class="rlc-qp-slot" aria-label={label} title={label} onClick={() => onEdit(i)}>
            {body}
          </button>
        ) : (
          <span key={i} class="rlc-qp-slot" role="img" aria-label={label} title={label}>
            {body}
          </span>
        );
      })}
      {onEdit ? (
        <button type="button" class="rlc-qp-edit" onClick={() => onEdit(0)}>
          {t('qpEdit')}
        </button>
      ) : null}
    </span>
  );
}

/** Montagens salvas: guardar as duas vagas de agora e voltar a elas com um clique. */
function Presets({ slots, champions, disabled, onApply }: { slots: [Slot, Slot]; champions: Map<number, Champion>; disabled: boolean; onApply: (s: Slot[]) => void }) {
  const list = prefs.value.qpPresets;
  const name = slots
    .map((s) => champions.get(s.championId)?.name)
    .filter(Boolean)
    .join(' + ');
  return (
    <div class="rlc-qp-presets">
      <span>{t('qpPresets')}</span>
      {list.map((p, i) => (
        <span class="rlc-qp-preset" key={`${i}-${p.name}`}>
          <button type="button" disabled={disabled} onClick={() => onApply(p.slots)}>
            {p.name}
          </button>
          <button type="button" aria-label={`${t('qpPresetRemove')}: ${p.name}`} title={t('qpPresetRemove')} onClick={() => setPrefs({ qpPresets: list.filter((_, x) => x !== i) })}>
            ×
          </button>
        </span>
      ))}
      <button type="button" class="rlc-qp-preset-save" disabled={!slotsFilled(slots) || list.length >= MAX_PRESETS} onClick={() => setPrefs({ qpPresets: [...list, { name: name || `${list.length + 1}`, slots: slots.map((s) => ({ ...s })) }] })}>
        + {t('qpPresetSave')}
      </button>
    </div>
  );
}

/**
 * Jogo Rápido (Swiftplay): cada jogador monta duas vagas (rota, campeão, feitiços) antes da fila; não há seleção de
 * campeões depois. As runas vêm da recomendação do client para o campeão e a rota. Cada mudança manda as duas vagas.
 */
export function QuickPlayEditor({ lcu, slots: current, queueId, summonerId, initial, scarce = [], onClose }: { lcu: Lcu; slots: Slot[] | undefined; queueId: number; summonerId: number; initial: 0 | 1; scarce?: string[]; onClose: () => void }) {
  const [editing, setEditing] = useState<RunePage[] | null>(null);
  // Com o editor de runas aberto, o Escape fecha só ele.
  // Prévia em tela cheia (skin ou croma) e a croma sob o mouse, mostrada no cartão.
  const [previewing, setPreviewing] = useState<number | null>(null);
  const [peek, setPeek] = useState<number | null>(null);
  useEscape(() => !editing && !previewing && onClose());
  const [tab, setTab] = useState<0 | 1>(initial);
  const [query, setQuery] = useState('');
  // O painel grande mostra os campeões ou as skins do campeão da vaga.
  const [view, setView] = useState<'champion' | 'skin'>('champion');
  const [champions, setChampions] = useState<Map<number, Champion>>(new Map());
  const [spells, setSpells] = useState<Spell[]>([]);
  const [playable, setPlayable] = useState<number[] | null>(null);
  const [spellOpen, setSpellOpen] = useState<1 | 2 | null>(null);
  useEffect(() => {
    let live = true;
    void lcu.game.champions().then((m) => live && setChampions(m));
    void lcu.game.spells().then((m) => live && setSpells([...m.values()].filter((s) => s.gameModes.includes('SWIFTPLAY')).sort((a, b) => a.name.localeCompare(b.name))));
    void getJson<Array<{ id: number }>>(`/lol-champions/v1/inventories/${summonerId}/${queueId}/champions-minimal-per-queue`).then((l) => live && setPlayable((l ?? []).map((c) => c.id).filter((id) => id > 0)));
    return () => void (live = false);
  }, [lcu, summonerId, queueId]);
  const slots = normalizeSlots(current);
  const put = useAction((next: Slot[]) => save(next));
  const slot = slots[tab];
  const hidden = secondaryHidden(slots[0].positionPreference);
  const pickChampion = useAction(async (id: number) => {
    const next = withChampion(slots, tab, id, await perksFor(id, slot.positionPreference));
    if (prefs.value.randomSkin) {
      const owned = ownedOnly(await getJson<SkinEntry[]>(skinsUrl(summonerId, id)), id);
      next[tab].skinId = randomSkinId(owned.map((s) => s.id), prefs.value.favSkins) ?? next[tab].skinId;
    }
    return save(next);
  });
  const skins = useOwnedSkins(summonerId, slot.championId);
  // A arte da skin escolhida (ou a do campeão) vira o fundo da tela de escolha.
  const [art, setArt] = useState<string | null>(null);
  const skinShown = slot.championId ? slot.skinId || slot.championId * 1000 : 0;
  useEffect(() => {
    let live = true;
    void lcu.game.splash(skinShown).then((p) => live && setArt(p));
    return () => void (live = false);
  }, [lcu, skinShown]);
  const [pages, setPages] = useState<RunePage[]>([]);
  const [allPages, setAllPages] = useState<RunePage[]>([]);
  const loadPages = () =>
    getJson<RunePage[]>('/lol-perks/v1/pages').then((l) => {
      setAllPages(l ?? []);
      setPages((l ?? []).filter((p) => p.isValid && p.selectedPerkIds?.length));
      return l ?? [];
    });
  useEffect(() => void loadPages(), []);
  const closeRunes = async () => {
    const before = editing ?? [];
    setEditing(null);
    const page = editedPage(before, await loadPages());
    if (page) put.run(withSlot({ perks: pagePerks(page) }));
  };
  const withSlot = (patch: Partial<Slot>): [Slot, Slot] => (tab === 0 ? [{ ...slots[0], ...patch }, slots[1]] : [slots[0], { ...slots[1], ...patch }]);
  const recommended = useAction(async () => save(withSlot({ perks: await perksFor(slot.championId, slot.positionPreference) })));
  const currentPage = pages.find((p) => pagePerks(p) === slot.perks);
  const q = query.trim().toLowerCase();
  const list = (playable ?? [])
    .map((id) => champions.get(id))
    .filter((c): c is Champion => !!c && (!q || c.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const busy = put.pending || pickChampion.pending || recommended.pending;
  const onePage = prefs.value.qpOnePage;
  const showChampions = onePage || view === 'champion';
  const showSkins = (onePage || view === 'skin') && !!slot.championId;
  const spellOf = (id: number) => spells.find((s) => s.id === id);
  const setSpell = (which: 1 | 2, id: number) => {
    setSpellOpen(null);
    const s = { ...slot };
    const [mine, other] = which === 1 ? [s.spell1, s.spell2] : [s.spell2, s.spell1];
    if (id === mine) return;
    // Escolher o feitiço do outro espaço troca os dois.
    if (which === 1) [s.spell1, s.spell2] = [id, id === other ? mine : s.spell2];
    else [s.spell1, s.spell2] = [id === other ? mine : s.spell1, id];
    const next: [Slot, Slot] = tab === 0 ? [s, slots[1]] : [slots[0], s];
    put.run(next);
  };
  const searchBox = <input type="search" class="rlc-input" placeholder={t('searchChampion')} aria-label={t('searchChampion')} value={query} onInput={(e) => setQuery(e.currentTarget.value)} />;
  const randomControls = (
    <RandomSkinControls
      onRoll={() => {
        const id = randomSkinId(skins.map((s) => s.id), prefs.value.favSkins, slot.skinId);
        if (id !== null) put.run(withSlot({ skinId: id }));
      }}
      disabled={busy || skins.length < 2}
    />
  );
  const championGrid = (
    <div class="rlc-qp-grid">
      {list.map((c) => (
        <button type="button" key={c.id} class="rlc-qp-champ" aria-label={c.name} aria-pressed={slot.championId === c.id} disabled={busy} onClick={() => pickChampion.run(c.id)}>
          <img src={c.icon} alt="" loading="lazy" />
          <span>{c.name}</span>
        </button>
      ))}
    </div>
  );
  const skinList = slot.championId ? (
    <div class="rlc-qp-skins" role="radiogroup" aria-label={t('tabSkins')}>
      {favouritesFirst(skins, prefs.value.favSkins).map((s) => {
        const chosen = slot.skinId || slot.championId * 1000;
        const fav = prefs.value.favSkins.includes(s.id);
        const mine = s.chromas?.find((c) => c.id === chosen);
        const shownChroma = s.chromas?.find((c) => c.id === peek) ?? mine;
        return (
          <div class="rlc-qp-skin" key={s.id} data-on={chosen === s.id || s.chromas?.some((c) => c.id === chosen) ? 'true' : undefined}>
            <button type="button" class="rlc-qp-skin-pick" role="radio" aria-checked={chosen === s.id} disabled={busy} onClick={() => put.run(withSlot({ skinId: s.id }))}>
              {shownChroma?.chromaPath ? <img src={shownChroma.chromaPath} alt="" data-chroma="true" /> : s.tilePath ? <img src={s.tilePath} alt="" loading="lazy" /> : null}
              <span>{s.name}</span>
            </button>
            <button type="button" class="rlc-skin-star" aria-pressed={fav} aria-label={`${t('skinFav')}: ${s.name}`} title={t('skinFav')} onClick={() => toggleFavSkin(s.id)}>
              {fav ? '★' : '☆'}
            </button>
            <button type="button" class="rlc-qp-skin-view" aria-label={`${t('pvPreview')}: ${s.name}`} title={t('pvPreview')} onClick={() => setPreviewing(mine?.id ?? s.id)}>
              {t('pvPreview')}
            </button>
            {s.chromas?.length ? (
              <div class="rlc-qp-chromas">
                {s.chromas.map((c) => (
                  <button type="button" key={c.id} class="rlc-cs-chroma" role="radio" aria-checked={chosen === c.id} aria-label={c.name} title={c.name} disabled={busy} style={c.colors?.[0] ? { background: c.colors[0] } : undefined} onMouseEnter={() => setPeek(c.id)} onMouseLeave={() => setPeek(null)} onFocus={() => setPeek(c.id)} onBlur={() => setPeek(null)} onClick={() => put.run(withSlot({ skinId: c.id }))} />
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  ) : null;
  return (
    <section class="rlc-sheet-drawer rlc-qp" data-onepage={onePage ? 'true' : undefined} role="dialog" aria-label={t('qpTitle')}>
      {art ? <img class="rlc-qp-art" src={art} alt="" /> : null}
      <header class="rlc-sheet-head">
        <nav class="rlc-sheet-tabs" role="tablist">
          {([0, 1] as const).map((i) =>
            i === 1 && hidden ? null : (
              <button type="button" key={i} role="tab" aria-selected={tab === i} onClick={() => setTab(i)}>
                {champions.get(slots[i].championId)?.icon ? <img src={champions.get(slots[i].championId)!.icon} alt="" /> : <i aria-hidden="true">+</i>}
                <span>
                  <small>{t(i === 0 ? 'lobbyPosPrimary' : 'lobbyPosSecondary')}</small>
                  {champions.get(slots[i].championId)?.name ?? t('qpPickChampion')}
                </span>
              </button>
            ),
          )}
        </nav>
      </header>
      <aside class="rlc-sheet-preview">
        <div class="rlc-qp-pick">
          <h3>{champions.get(slot.championId)?.name ?? t('qpPickChampion')}</h3>
        </div>
        <div class="rlc-qp-positions" role="radiogroup" aria-label={t('qpPosition')}>
          {POSITIONS.filter((p) => tab === 0 || p !== 'FILL').map((p) => (
            <button type="button" key={p} role="radio" aria-checked={slot.positionPreference === p} data-scarce={scarce.includes(p) ? 'true' : undefined} aria-label={t(positionKey(p)!)} title={scarce.includes(p) ? `${t(positionKey(p)!)} · ${t('qpScarce')}` : t(positionKey(p)!)} disabled={busy} onClick={() => put.run(withPosition(slots, tab, p))}>
              <RoleIcon role={p} />
            </button>
          ))}
        </div>
        <div class="rlc-qp-spells">
          {([1, 2] as const).map((w) => {
            const sp = spellOf(w === 1 ? slot.spell1 : slot.spell2);
            return (
              <button type="button" key={w} class="rlc-cs-spell-slot" aria-label={`${t('spell')} ${w}: ${sp?.name ?? ''}`} title={sp?.name} aria-expanded={spellOpen === w} onClick={() => setSpellOpen(spellOpen === w ? null : w)}>
                {sp?.icon ? <img src={sp.icon} alt="" /> : null}
              </button>
            );
          })}
          {spellOpen ? (
            <div class="rlc-cs-spell-list" role="menu">
              {spells.map((s) => (
                <button type="button" role="menuitem" key={s.id} class="rlc-cs-spell-option" aria-label={s.name} title={s.name} disabled={busy} onClick={() => setSpell(spellOpen, s.id)}>
                  {s.icon ? <img src={s.icon} alt="" /> : s.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {slot.championId ? (
          <label class="rlc-qp-runes">
            <span>{t('runeOpen')}</span>
            <span class="rlc-qp-runes-row">
            <select
              class="rlc-input"
              value={currentPage ? String(currentPage.id) : 'reco'}
              disabled={busy}
              onChange={(e) => {
                const v = e.currentTarget.value;
                const page = pages.find((p) => String(p.id) === v);
                if (page) put.run(withSlot({ perks: pagePerks(page) }));
                else recommended.run();
              }}
            >
              <option value="reco">{t('qpRunesReco')}</option>
              {pages.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                </option>
              ))}
            </select>
            <button type="button" class="rlc-qp-runes-edit" aria-label={t('qpRunesEdit')} title={t('qpRunesEdit')} disabled={busy} onClick={() => setEditing(allPages)}>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
              </svg>
            </button>
            </span>
          </label>
        ) : null}
        <Presets slots={slots} champions={champions} disabled={busy} onApply={(next) => put.run(next)} />
        <p class="rlc-sheet-desc">{t('qpRunesNote')}</p>
      </aside>
      <div class="rlc-sheet-main">
        {onePage ? null : (
        <div class="rlc-sheet-tools">
          <div class="rlc-qp-view" role="tablist">
            {(['champion', 'skin'] as const).map((v) => (
              <button type="button" key={v} role="tab" aria-selected={view === v} disabled={v === 'skin' && !slot.championId} onClick={() => setView(v)}>
                {t(v === 'champion' ? 'qpViewChampion' : 'qpViewSkin')}
              </button>
            ))}
          </div>
          {view === 'skin' ? randomControls : null}
          {view === 'champion' ? searchBox : null}
        </div>
        )}
        {onePage ? <div class="rlc-sheet-tools">{searchBox}</div> : null}
        <div class="rlc-sheet-body">
          {showChampions ? championGrid : null}
          {showSkins && !onePage ? skinList : null}
        </div>
        {showSkins && onePage ? (
          <div class="rlc-qp-strip-skins">
            <div class="rlc-qp-strip-head">
              <h4>{t('qpViewSkin')}</h4>
              {randomControls}
            </div>
            {skinList}
          </div>
        ) : null}
      </div>
      <footer class="rlc-qp-foot">
        <button type="button" class="rlc-button" data-variant="primary" onClick={onClose}>
          {t('qpDone')}
        </button>
      </footer>
      {previewing ? <SkinPreview championId={slot.championId} skinId={previewing} onClose={() => setPreviewing(null)} /> : null}
      {editing ? <RuneEditor lcu={lcu} mode="full" initialPageId={currentPage?.id ?? null} onClose={() => void closeRunes()} /> : null}
    </section>
  );
}
