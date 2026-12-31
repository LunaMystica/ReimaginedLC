import { render } from 'preact';
import { expect, test, vi } from 'vitest';
import { lobby, member, ready } from '../test/fixtures';
import type { Lcu } from '../lcu';
import { LobbyPill } from './LobbyPill';

test('só aparece com lobby aberto e fora da fila, e leva de volta', () => {
  const root = document.createElement('div');
  const onOpen = vi.fn();
  const draw = (data: unknown, searching = false) =>
    render(<LobbyPill lcu={{ lobby: { value: ready(data) }, search: { value: ready({ isCurrentlyInQueue: searching }) }, queues: { value: ready([]) } } as unknown as Lcu} onOpen={onOpen} />, root);
  draw(null);
  expect(root.querySelector('button')).toBeNull();
  draw(lobby([member()]), true);
  expect(root.querySelector('button')).toBeNull();
  draw(lobby([member()]));
  root.querySelector('button')!.click();
  expect(onOpen).toHaveBeenCalled();
});
