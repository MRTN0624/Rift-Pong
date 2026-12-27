const { randomUUID } = require('node:crypto');
const { advanceBall } = require('../../shared/PongPhysics.cjs');
const { createPortalState, openPortals, closePortals, advancePortals } = require('../../shared/PortalPhysics.cjs');

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const STEP_MS = 1000 / 60;
const COUNTDOWN_MS = 3000;
const INPUT_TTL_MS = 350;
const GOAL = 10;

class RiftMatch {
    constructor(code, { random = Math.random, countdownMs = COUNTDOWN_MS } = {}) {
        this.code = code;
        this.id = randomUUID();
        this.random = random;
        this.countdownMs = countdownMs;
        this.countdown = countdownMs;
        this.phase = 'countdown';
        this.pausedBy = null;
        this.pauseRevision = 0;
        this.pala = { x: 40, y: 300, width: 20, height: 100 };
        this.pala2 = { x: 760, y: 300, width: 20, height: 100 };
        this.pelota = { x: 400, y: 300, radius: 10 };
        this.velocidadX = 250 * (this.random() < 0.5 ? -1 : 1);
        this.velocidadY = 180;
        this.ultimoJugador = null;
        this.scores = [0, 0];
        this.winner = null;
        // Consentimientos de revancha, uno por plaza y solo para esta partida.
        this.rematchReady = [false, false];
        Object.assign(this, createPortalState());
        this.ballVersion = 0;
        this.tick = 0;
        this.sequence = 0;
        this.events = [];
        this.inputs = [{ direction: 0, at: -Infinity }, { direction: 0, at: -Infinity }];
    }

    setInput(slot, direction, now) {
        if (this.phase !== 'playing' || ![1, 2].includes(slot) || ![-1, 0, 1].includes(direction)) return false;
        this.inputs[slot - 1] = { direction, at: now };
        return true;
    }

    resetInput(slot) {
        if ([1, 2].includes(slot)) this.inputs[slot - 1] = { direction: 0, at: -Infinity };
    }

    clearInputs() {
        this.resetInput(1);
        this.resetInput(2);
    }

    pause(slot, revision) {
        if (![1, 2].includes(slot) || revision !== this.pauseRevision ||
            !['playing', 'countdown'].includes(this.phase)) return false;
        this.pausedBy = slot;
        this.pauseRevision++;
        this.phase = 'paused';
        this.clearInputs();
        return true;
    }

    resume(revision) {
        if (revision !== this.pauseRevision || this.phase !== 'paused') return false;
        this.pausedBy = null;
        this.pauseRevision++;
        this.phase = 'countdown';
        this.countdown = this.countdownMs;
        this.clearInputs();
        return true;
    }

    setPresence(ready) {
        if (this.phase === 'finished') return false;
        if (!ready && this.phase !== 'waiting') {
            this.phase = 'waiting';
            this.pauseRevision++;
            this.clearInputs();
            return true;
        }
        if (ready && this.phase === 'waiting') {
            // Si antes se había solicitado una pausa manual, no se reanuda
            // automáticamente al recuperar la conexión.
            this.phase = this.pausedBy === null ? 'countdown' : 'paused';
            if (this.phase === 'countdown') this.countdown = this.countdownMs;
            this.pauseRevision++;
            this.clearInputs();
            return true;
        }
        return false;
    }

    step(ms, now) {
        if (!['playing', 'countdown'].includes(this.phase)) return false;
        this.tick++;
        if (this.phase === 'countdown') {
            this.countdown = Math.max(0, this.countdown - ms);
            if (this.countdown <= 1e-6) {
                this.countdown = 0;
                this.phase = 'playing';
            }
            return true;
        }

        const dt = ms / 1000;
        const previous = [this.pala.y, this.pala2.y];
        [this.pala, this.pala2].forEach((paddle, index) => {
            const input = this.inputs[index];
            const direction = now - input.at <= INPUT_TTL_MS ? input.direction : 0;
            paddle.y = clamp(paddle.y + direction * 300 * dt, 50, 550);
        });

        advanceBall(this, dt, previous[0], previous[1], event => this.events.push(event));
        this.updatePortals(ms);

        if (this.pelota.x > 810) this.point(1);
        else if (this.pelota.x < -10) this.point(2);
        return true;
    }

    point(slot) {
        this.scores[slot - 1]++;
        const y = this.pelota.y;
        this.events.push({ type: 'point', slot, y });
        if (this.scores[slot - 1] >= GOAL) {
            this.winner = slot;
            this.phase = 'finished';
            this.resetInput(1);
            this.resetInput(2);
            return;
        }
        this.pelota.x = 400;
        this.pelota.y = 300;
        this.velocidadX = 250 * (this.random() < 0.5 ? -1 : 1);
        this.velocidadY = 180;
        this.ultimoJugador = null;
        this.ballVersion++;
    }

    openPortals() {
        openPortals(this, this.pelota, this.velocidadX, this.random, event => this.events.push(event));
    }

    closePortals() {
        closePortals(this);
    }

    updatePortals(ms) {
        advancePortals(this, this.pelota, this.velocidadX, this.ultimoJugador, ms, this.random, event => {
            if (event.type === 'teleport') this.ballVersion++;
            this.events.push(event);
        });
    }

    snapshot(events = []) {
        return {
            id: this.id, code: this.code, sequence: ++this.sequence, tick: this.tick,
            phase: this.phase, countdown: this.countdown, winner: this.winner,
            pausedBy: this.pausedBy, pauseRevision: this.pauseRevision,
            rematchReady: [...this.rematchReady],
            scores: [...this.scores], paddles: [this.pala.y, this.pala2.y],
            ball: { x: this.pelota.x, y: this.pelota.y, version: this.ballVersion },
            portals: this.portales.map(portal => ({ ...portal })),
            portalAge: this.portalAge, events
        };
    }

    takeEvents() { return this.events.splice(0); }
}

module.exports = { RiftMatch, STEP_MS };
