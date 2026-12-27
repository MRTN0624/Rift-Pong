// Reproduce estados confirmados sobre el reloj de simulación (60 ticks/s),
// no sobre los intervalos irregulares de llegada de WebSocket.
const TICK_MS = 1000 / 60;
const BUFFER_TICKS = 4;
const MAX_LAG_TICKS = 18;
const MAX_SAMPLES = 64;
const EPSILON = 1e-6;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const lerp = (a, b, t) => a + (b - a) * t;

export class SnapshotInterpolator {
    constructor() { this.reset(); }

    reset(snapshot = null) {
        this.samples = snapshot ? [{ snapshot, effects: false }] : [];
        this.cursor = snapshot ? snapshot.tick : null;
        this.presented = this.cursor;
        this.primed = false;
    }

    push(snapshot, effects = true) {
        const last = this.samples.at(-1);
        if (!last) { this.reset(snapshot); return; }
        // Una recuperación o control puede repetir el mismo tick. Nunca
        // reproducimos dos veces los efectos de un estado ya presentado.
        if (snapshot.tick < last.snapshot.tick) return;
        if (snapshot.tick === last.snapshot.tick) {
            last.snapshot = snapshot;
            return;
        }
        this.samples.push({ snapshot, effects });
        if (this.samples.length > MAX_SAMPLES)
            this.samples.splice(0, this.samples.length - MAX_SAMPLES);
    }

    advance(delta) {
        if (!this.samples.length) return null;
        const oldest = this.samples[0].snapshot.tick;
        const newest = this.samples.at(-1).snapshot.tick;
        const elapsed = clamp(Number.isFinite(delta) ? delta : 0, 0, 50) / TICK_MS;
        let skip = false;

        // Una pestaña suspendida no debe reproducir varios segundos de
        // estados viejos al volver. Se vuelve a la ventana reciente.
        if (this.cursor < oldest || newest - this.cursor > MAX_LAG_TICKS) {
            this.cursor = Math.max(oldest, newest - BUFFER_TICKS);
            this.presented = this.cursor;
            this.primed = true;
            skip = true;
        }

        // Al comenzar o tras vaciar el búfer, acumular nuevamente unos
        // ticks evita alternar constantemente entre avanzar y detenerse.
        if (!this.primed && newest - this.cursor >= BUFFER_TICKS - EPSILON)
            this.primed = true;
        if (this.primed && !skip) {
            const depth = newest - this.cursor;
            // Corrige pequeñas diferencias entre el reloj de renderizado
            // y el del servidor sin saltar de posición al recibir paquetes.
            const rate = 1 + clamp((depth - BUFFER_TICKS) * 0.035, -0.10, 0.10);
            this.cursor = Math.min(newest, this.cursor + elapsed * rate);
            if (newest - this.cursor <= EPSILON) {
                this.cursor = newest;
                this.primed = false;
            }
        }

        let i = 0;
        while (i + 1 < this.samples.length &&
            this.samples[i + 1].snapshot.tick <= this.cursor + EPSILON) i++;
        const from = this.samples[i].snapshot;
        const to = this.samples[i + 1]?.snapshot || from;
        const alpha = from === to ? 0 : clamp(
            (this.cursor - from.tick) / (to.tick - from.tick), 0, 1
        );
        const crossed = this.samples.filter(item =>
            item.snapshot.tick > this.presented + EPSILON &&
            item.snapshot.tick <= this.cursor + EPSILON);
        this.presented = Math.max(this.presented, this.cursor);

        // Basta conservar el estado anterior al cursor y los posteriores.
        if (i > 0) this.samples.splice(0, i);
        return { from, to, alpha, crossed, skipped: skip };
    }
}

// Los saques y teletransportes son discontinuidades auténticas: nunca
// dibujar una trayectoria intermedia que la pelota no haya recorrido.
export function interpolateBall(from, to, alpha) {
    if (from.ball.version !== to.ball.version)
        return alpha >= 1 ? to.ball : from.ball;
    return {
        x: lerp(from.ball.x, to.ball.x, alpha),
        y: lerp(from.ball.y, to.ball.y, alpha),
        version: from.ball.version
    };
}
