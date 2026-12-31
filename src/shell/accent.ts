// Cor de destaque escolhida pelo usuário (no lugar do dourado). O CSS lê --my-accent e --my-accent-rgb.
import { effect } from '@preact/signals';
import { prefs } from './prefs';

export function applyAccent(root: HTMLElement): void {
  effect(() => {
    const hex = prefs.value.accent;
    if (!hex) {
      root.style.removeProperty('--my-accent');
      root.style.removeProperty('--my-accent-rgb');
      return;
    }
    root.style.setProperty('--my-accent', hex);
    root.style.setProperty('--my-accent-rgb', [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', '));
  });
}
