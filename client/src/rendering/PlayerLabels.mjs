import names from '../../../shared/PlayerNames.cjs';
import { t } from '../i18n/LanguageManager.mjs';
export const { MAX_NAME_LENGTH, normalizeName } = names;
export function displayName(name, slot) {
    return name === names.defaultName(slot) ? t('player.default', { slot }) : name;
}
export function playerName(room, slot) { return displayName(names.playerName(room, slot), slot); }

// Conservar el texto completo y adaptar solo su tamaño cuando sea largo.
// Se usa la métrica del mismo Canvas y tipografía que dibujan las escenas.
export function fitLabel(renderer, text, baseSize, maxWidth) {
    const ctx = renderer?.ctx;
    let width = text.length * baseSize * .95;
    if (ctx?.measureText) {
        ctx.save();
        ctx.font = 'bold ' + baseSize + 'px Arial';
        width = ctx.measureText(text).width;
        ctx.restore();
    }
    return Math.min(baseSize, Math.max(1, Math.floor(baseSize * maxWidth / Math.max(1, width))));
}

export function localPlayerName(nombres, slot, count) {
    return slot === 2 && count === 1 ? t('result.ai') :
        normalizeName(nombres?.[slot-1]) || t('player.default', { slot });
}
