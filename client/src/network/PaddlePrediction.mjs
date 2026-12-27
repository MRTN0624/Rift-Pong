// Predicción exclusivamente visual de la pala propia. Nunca decide
// colisiones, puntuaciones ni envía posiciones al servidor.
const SPEED = 300;
const MAX_OFFSET = 45;
const SETTLE_MS = 150;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export class PaddlePrediction {
    constructor(y = 300) { this.reset(y); }

    reset(y) {
        this.y = clamp(y, 50, 550);
        this.direction = 0;
        this.settle = 0;
    }

    advance(authoritativeY, direction, delta) {
        const ms = clamp(Number.isFinite(delta) ? delta : 0, 0, 50);
        if (direction !== this.direction) {
            this.direction = direction;
            // Al soltar, esperamos brevemente a que el servidor procese la
            // última entrada; evitamos que la pala retroceda durante el RTT.
            this.settle = direction === 0 ? SETTLE_MS : 0;
        }
        if (direction !== 0) {
            const step = SPEED * ms / 1000;
            this.y += direction * step;
            const behind = direction * (authoritativeY - this.y);
            if (behind > 0) this.y += direction * Math.min(behind, step);
        } else {
            this.settle = Math.max(0, this.settle - ms);
            if (this.settle === 0) {
                this.y += (authoritativeY - this.y) * Math.min(1, ms / 70);
                if (Math.abs(authoritativeY - this.y) < 0.25) this.y = authoritativeY;
            }
        }

        // Si hay congestión o pérdida de conexión, la representación no
        // puede alejarse indefinidamente de la última posición confirmada.
        this.y = clamp(this.y, Math.max(50, authoritativeY - MAX_OFFSET),
            Math.min(550, authoritativeY + MAX_OFFSET));
        return this.y;
    }
}
