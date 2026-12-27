// Tiempo de presentación común a los avisos temporales de las escenas online.
const HOLD_MS = 4000;
const FADE_MS = 750;

export function advanceNoticeFade(elapsed, delta, reduceMotion = false) {
    // Una pestaña oculta no debe consumir todo el tiempo de lectura.
    const next = elapsed + Math.max(0, Math.min(Number.isFinite(delta) ? delta : 0, 50));
    const progress = Math.max(0, Math.min(1, (next - HOLD_MS) / FADE_MS));
    return {
        elapsed: next,
        opacity: reduceMotion ? (progress === 1 ? 0 : 1) : 1 - progress,
        done: progress === 1
    };
}
