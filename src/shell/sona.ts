// Plugin Sona: o item no trilho abre o painel dele do mesmo jeito que o atalho (F1 por padrão).
import { readSetting } from './storage';

export function hasSona(): boolean {
  return !!(window as Window & { __SONA_RUNTIME__?: unknown }).__SONA_RUNTIME__;
}

export function openSona(): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: readSetting<string>('sona:hotkey', 'F1'), bubbles: true }));
}
