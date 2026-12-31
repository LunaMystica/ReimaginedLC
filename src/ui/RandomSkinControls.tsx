import { t } from '../i18n';
import { prefs, setPrefs } from '../shell/prefs';

/** Liga o sorteio de skin ao escolher o campeão e sorteia outra agora. */
export function RandomSkinControls({ onRoll, disabled }: { onRoll: () => void; disabled?: boolean }) {
  return (
    <div class="rlc-random-skin">
      <button type="button" aria-pressed={prefs.value.randomSkin} title={t('skinRandomHint')} onClick={() => setPrefs({ randomSkin: !prefs.value.randomSkin })}>
        {t('skinRandomAuto')}: {t(prefs.value.randomSkin ? 'skinOn' : 'skinOff')}
      </button>
      <button type="button" disabled={disabled} onClick={onRoll}>
        🎲 {t('skinRoll')}
      </button>
    </div>
  );
}
