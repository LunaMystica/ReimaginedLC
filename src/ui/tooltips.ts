/**
 * Dicas nossas no lugar das do navegador (a caixinha do `title` é minúscula e não aceita estilo).
 * O `title` é guardado enquanto o mouse está em cima e devolvido na saída.
 */
const DELAY_MS = 250;
const GAP = 8;

export function watchTooltips(root: HTMLElement): () => void {
  let target: Element | null = null;
  let text = '';
  let tip: HTMLDivElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const hide = () => {
    clearTimeout(timer);
    tip?.remove();
    if (target && !target.hasAttribute('title')) target.setAttribute('title', text);
    target = null;
  };

  const show = () => {
    // A tela pode ter trocado durante a espera.
    if (!target?.isConnected) return hide();
    tip ??= Object.assign(document.createElement('div'), { className: 'rlc-tip' });
    tip.setAttribute('role', 'tooltip');
    tip.textContent = text;
    root.append(tip);
    const at = target.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const left = at.left + at.width / 2 - box.width / 2;
    const above = at.top - box.height - GAP;
    tip.style.left = `${Math.max(GAP, Math.min(left, window.innerWidth - box.width - GAP))}px`;
    tip.style.top = `${above >= GAP ? above : at.bottom + GAP}px`;
  };

  const over = (e: Event) => {
    const from = e.target as Element;
    if (target?.contains(from) && !from.closest('[title]')) return;
    const next = from.closest?.('[title]');
    if (!next || next === target) {
      if (target && !target.contains(from)) hide();
      return;
    }
    hide();
    const value = next.getAttribute('title');
    if (!value) return;
    target = next;
    text = value;
    next.removeAttribute('title');
    timer = setTimeout(show, DELAY_MS);
  };
  const out = (e: Event) => {
    const to = (e as MouseEvent).relatedTarget as Node | null;
    if (target && !(to && target.contains(to))) hide();
  };

  root.addEventListener('pointerover', over);
  root.addEventListener('pointerout', out);
  root.addEventListener('pointerdown', hide, true);
  root.addEventListener('scroll', hide, true);
  return () => {
    hide();
    root.removeEventListener('pointerover', over);
    root.removeEventListener('pointerout', out);
    root.removeEventListener('pointerdown', hide, true);
    root.removeEventListener('scroll', hide, true);
  };
}
