import { useLayoutEffect, useRef } from 'preact/hooks';
import { openSona } from './sona';

const OPEN = 'body > .sona-modal-overlay:not(.sona-modal-closing)';
let leaving: ReturnType<typeof setTimeout> | undefined;

/**
 * O painel do Sona dentro do client: abre o modal dele e o CSS (normal.css) o encaixa na área desta tela.
 * Fechar pelo próprio Sona (Esc, atalho) sai da tela; sair da tela fecha o Sona.
 */
export function SonaView({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const body = document.body;
    const place = () => {
      const r = box.current!.getBoundingClientRect();
      for (const [k, v] of Object.entries({ top: r.top, left: r.left, width: r.width, height: r.height })) body.style.setProperty(`--rlc-sona-${k}`, `${v}px`);
    };
    clearTimeout(leaving);
    place();
    window.addEventListener('resize', place);
    body.dataset.rlcSona = 'open';
    let seen = !!document.querySelector(OPEN);
    const watch = new MutationObserver(() => {
      if (document.querySelector(OPEN)) seen = true;
      else if (seen) {
        seen = false;
        onClose();
      }
    });
    watch.observe(body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    if (!seen) openSona();
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', place);
      body.dataset.rlcSona = 'closing';
      if (document.querySelector(OPEN)) openSona();
      // Espera o Sona desmontar antes de soltar o CSS, senão o modal pisca no meio da tela.
      leaving = setTimeout(() => delete body.dataset.rlcSona, 500);
    };
  }, []);
  return <section class="rlc-sona" ref={box} />;
}
