import { afterEach, expect, it, vi } from 'vitest';
import { watchTooltips } from './tooltips';

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

it('troca a dica do navegador pela nossa e devolve o title na saída', () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="r"><button title="Posição primária"><i></i></button></div>';
  const root = document.getElementById('r')!;
  const button = root.querySelector('button')!;
  const icon = root.querySelector('i')!;
  const stop = watchTooltips(root);

  icon.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
  expect(button.hasAttribute('title')).toBe(false);
  vi.advanceTimersByTime(300);
  expect(root.querySelector('.rlc-tip')!.textContent).toBe('Posição primária');

  // Passar do ícone para o próprio botão não fecha.
  button.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
  expect(root.querySelector('.rlc-tip')).not.toBeNull();

  button.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: root }));
  expect(root.querySelector('.rlc-tip')).toBeNull();
  expect(button.getAttribute('title')).toBe('Posição primária');
  stop();
});
