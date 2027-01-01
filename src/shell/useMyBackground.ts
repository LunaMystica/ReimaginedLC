import { useEffect, useState } from 'preact/hooks';
import type { Lcu } from '../lcu';
import { getJson } from '../screens/profile/data';

const MY_PROFILE = '/lol-summoner/v1/current-summoner/summoner-profile';

/**
 * Skin do fundo do meu perfil, ao vivo: lê a cada vez que `open` liga e segue o evento do perfil, porque `lcu.profile`
 * guarda o perfil da sessão e não vê a troca de fundo. null = ainda não sei.
 */
export function useMyBackgroundSkin(lcu: Lcu, open = true): number | null {
  const [skin, setSkin] = useState<number | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void getJson<{ backgroundSkinId?: number }>(MY_PROFILE).then((p) => live && p && setSkin(p.backgroundSkinId ?? 0));
    const off = lcu.events.onPrefix(MY_PROFILE, (_u, _t, data) => {
      const id = (data as { backgroundSkinId?: unknown } | null)?.backgroundSkinId;
      if (typeof id === 'number') setSkin(id);
    });
    return () => {
      live = false;
      off();
    };
  }, [lcu, open]);
  return skin;
}
