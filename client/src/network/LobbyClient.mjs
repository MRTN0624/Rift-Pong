// Estado de la sala y recuperación de sesión. No depende de Canvas.
const STORAGE_KEY = 'rift-pong-room-session-v1';
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const END_MESSAGES = Object.freeze({
    SESSION_REPLACED: 'Esta sesión se ha abierto en otra pestaña.',
    HOST_LEFT: 'El anfitrión ha cerrado la sala.',
    HOST_TIMEOUT: 'El anfitrión se ha desconectado. Sala cerrada.',
    ROOM_EXPIRED: 'La sala ha caducado.',
    ROOM_NOT_FOUND: 'La sala ya no existe o ha caducado.',
    INVALID_SESSION: 'Tu plaza ya no está disponible.',
    LEFT: 'Has abandonado la sala.',
    INVALID_CODE: 'El código de sala ya no es válido.'
});

function validSession(session) {
    return session && typeof session.code === 'string' &&
        CODE_PATTERN.test(session.code) && typeof session.token === 'string' &&
        TOKEN_PATTERN.test(session.token) && [1, 2].includes(session.slot);
}

function validRoom(room, session, player) {
    return room?.code === session.code && player?.slot === session.slot &&
        room.maxPlayers === 2 && Array.isArray(room.slots) &&
        room.slots.length === room.playerCount &&
        room.slots.length >= 1 && room.slots.length <= 2 &&
        room.slots.every(item => item && [1, 2].includes(item.slot) && typeof item.connected === 'boolean') &&
        new Set(room.slots.map(item => item.slot)).size === room.slots.length &&
        room.slots.some(item => item.slot === session.slot && item.connected) &&
        room.connectedCount === room.slots.filter(item => item.connected).length &&
        room.ready === (room.connectedCount === 2);
}

const MATCH_NOTICES = {
    PLAYER_LEFT: 'El otro jugador ha abandonado la partida.',
    FINISHED: 'Partida finalizada. Podéis iniciar otra.',
    NO_MATCH: 'La partida ya no está disponible.'
};

function validMatch(value, session) {
    const finite = n => typeof n === 'number' && Number.isFinite(n);
    const portal = p => p && finite(p.x) && finite(p.y) && [1, 2].includes(p.owner);
    return value?.code === session.code && typeof value.id === 'string' &&
        Number.isSafeInteger(value.sequence) && Number.isSafeInteger(value.tick) &&
        ['countdown', 'playing', 'paused', 'waiting', 'finished'].includes(value.phase) &&
        Number.isSafeInteger(value.pauseRevision) && value.pauseRevision >= 0 &&
        (value.phase === 'paused' ? [1, 2].includes(value.pausedBy) :
            value.phase === 'waiting' ? (value.pausedBy === null || [1, 2].includes(value.pausedBy)) :
            value.pausedBy === null) &&
        finite(value.countdown) &&
        (value.phase === 'finished' ? [1, 2].includes(value.winner) : value.winner === null) &&
        Array.isArray(value.rematchReady) && value.rematchReady.length === 2 &&
        value.rematchReady.every(v => typeof v === 'boolean') &&
        (value.phase === 'finished' || value.rematchReady.every(v => !v)) &&
        Array.isArray(value.scores) && value.scores.length === 2 &&
        value.scores.every(n => Number.isInteger(n) && n >= 0 && n <= 10) &&
        (value.phase === 'finished' ? value.scores[value.winner - 1] === 10 &&
            value.scores[2 - value.winner] < 10 : value.scores.every(n => n < 10)) &&
        Array.isArray(value.paddles) && value.paddles.length === 2 &&
        value.paddles.every(n => finite(n) && n >= 50 && n <= 550) &&
        finite(value.ball?.x) && finite(value.ball?.y) &&
        Number.isSafeInteger(value.ball.version) &&
        Array.isArray(value.portals) && value.portals.length <= 2 && value.portals.every(portal) &&
        finite(value.portalAge) && Array.isArray(value.events) && value.events.length <= 32 &&
        value.events.every(e => e && (
            (e.type === 'wall' && finite(e.x) && finite(e.y)) ||
            (e.type === 'paddle' && [1, 2].includes(e.slot) && finite(e.x) && finite(e.y)) ||
            (e.type === 'point' && [1, 2].includes(e.slot) && finite(e.y)) ||
            ['portalOpen', 'portalClose'].includes(e.type) ||
            (e.type === 'teleport' && portal(e.entry) && portal(e.exit))
        ));
}

export class LobbyClient extends EventTarget {
    constructor(network, api, { storage, attachTimeoutMs = 8000, retryBaseMs = 500 } = {}) {
        super();
        this.network = network;
        this.api = api;
        this.storage = storage;
        this.attachTimeoutMs = attachTimeoutMs;
        this.retryBaseMs = retryBaseMs;
        this.session = null;
        this.room = null;
        this.match = null;
        this.matchNotice = '';
        this.state = 'idle';
        this.notice = '';
        this.retry = 0;
        this.timer = null;
        this.attachTimer = null;
        this.leaving = false;
        this.paused = false;
        this.network.addEventListener('open', () => this.authenticate());
        this.network.addEventListener('close', event => this.onClose(event.detail));
        this.network.addEventListener('message', event => this.onMessage(event.detail));
    }

    readSaved() {
        try {
            const session = JSON.parse(this.storage?.getItem(STORAGE_KEY) || 'null');
            if (validSession(session)) return { code: session.code, token: session.token, slot: session.slot };
            this.clearSaved();
        } catch { this.clearSaved(); }
        return null;
    }

    clearSaved() {
        try { this.storage?.removeItem(STORAGE_KEY); } catch { /* almacenamiento no disponible */ }
    }

    persist() {
        try {
            if (!this.storage) return false;
            this.storage.setItem(STORAGE_KEY, JSON.stringify(this.session));
            return true;
        } catch { return false; }
    }

    begin(result) {
        const session = { code: result?.room?.code, token: result?.player?.token, slot: result?.player?.slot };
        if (!validSession(session)) throw Object.assign(new Error('Respuesta inválida'), { code: 'INVALID_RESPONSE' });
        this.start(session, result.room);
    }

    resume(session) {
        if (!validSession(session)) return false;
        this.start(session, null);
        return true;
    }

    start(session, room) {
        if (this.session || this.leaving) throw new Error('Ya hay una sesión activa');
        this.paused = false;
        this.session = { ...session };
        this.room = room;
        this.match = null;
        this.matchNotice = '';
        this.retry = 0;
        this.persistent = this.persist();
        this.transition('connecting');
        this.connect();
    }

    transition(state, notice = '') {
        this.state = state;
        this.notice = notice;
        this.dispatchEvent(new Event('change'));
    }

    clearTimers() {
        clearTimeout(this.timer);
        clearTimeout(this.attachTimer);
        this.timer = this.attachTimer = null;
    }

    connect() {
        if (!this.session || this.leaving || this.paused) return;
        this.clearTimers();
        this.attachTimer = setTimeout(() => {
            if (!this.session || this.state === 'connected') return;
            this.network.disconnect();
            this.scheduleReconnect();
        }, this.attachTimeoutMs);
        try {
            if (this.network.isOpen) this.authenticate();
            else this.network.connect();
        } catch {
            this.scheduleReconnect();
        }
    }

    authenticate() {
        if (!this.session || this.leaving || this.paused) return;
        if (!this.network.send('room:attach', {
            code: this.session.code, token: this.session.token
        })) this.scheduleReconnect();
    }

    scheduleReconnect() {
        if (!this.session || this.leaving || this.paused || this.timer !== null) return;
        clearTimeout(this.attachTimer);
        this.attachTimer = null;
        this.transition('reconnecting');
        const delay = Math.min(4000, this.retryBaseMs * 2 ** Math.min(this.retry++, 3));
        this.timer = setTimeout(() => {
            this.timer = null;
            this.connect();
        }, delay);
    }

    onClose(detail) {
        if (!this.session || this.leaving || this.paused) return;
        if (detail?.code === 4001) {
            this.end('SESSION_REPLACED');
            return;
        }
        if (detail?.code === 4003) {
            this.end(END_MESSAGES[detail.reason] ? detail.reason : 'INVALID_SESSION');
            return;
        }
        this.scheduleReconnect();
    }

    onMessage(message) {
        if (!this.session || this.leaving || this.paused) return;
        const payload = message?.payload;
        if (message.type === 'room:state' && validRoom(payload?.room, this.session, payload?.player)) {
            this.clearTimers();
            this.room = payload.room;
            this.retry = 0;
            this.transition('connected');
        } else if (message.type === 'match:state' && validMatch(payload, this.session)) {
            if (this.match?.id === payload.id && payload.sequence <= this.match.sequence) return;
            if (this.match?.id !== payload.id) this.matchNotice = '';
            this.match = payload;
            this.dispatchEvent(new CustomEvent('matchchange', { detail: payload }));
        } else if (message.type === 'match:ended') {
            if (!this.match || (payload?.reason !== 'NO_MATCH' && payload?.id !== this.match.id)) return;
            this.match = null;
            this.matchNotice = MATCH_NOTICES[payload?.reason] || 'La partida ha terminado.';
            this.dispatchEvent(new CustomEvent('matchchange', { detail: null }));
        } else if (message.type === 'match:error') {
            this.matchNotice = typeof payload?.message === 'string' ? payload.message : 'Error de partida.';
            this.dispatchEvent(new CustomEvent('matcherror', { detail: this.matchNotice }));
        } else if (message.type === 'room:ended') {
            this.end(payload?.reason);
        } else if (message.type === 'room:error' && END_MESSAGES[payload?.code]) {
            this.end(payload.code);
        }
    }

    startMatch() {
        return this.state === 'connected' && this.session?.slot === 1 &&
            this.room?.ready && !this.match && this.network.send('match:start', {});
    }

    sendInput(direction) {
        return this.state === 'connected' && this.match?.phase === 'playing' &&
            [-1, 0, 1].includes(direction) &&
            this.network.send('match:input', { id: this.match.id, direction });
    }

    requestPause() {
        return this.state === 'connected' && this.room?.ready &&
            ['playing', 'countdown'].includes(this.match?.phase) &&
            this.network.send('match:pause', {
                id: this.match.id, revision: this.match.pauseRevision
            });
    }

    resumeMatch() {
        return this.state === 'connected' && this.room?.ready &&
            this.match?.phase === 'paused' &&
            this.network.send('match:resume', {
                id: this.match.id, revision: this.match.pauseRevision
            });
    }

    requestRematch() {
        return this.state === 'connected' && this.room?.ready &&
            this.match?.phase === 'finished' && !this.match.rematchReady[this.session.slot - 1] &&
            this.network.send('match:rematch', { id: this.match.id });
    }

    returnToLobby() {
        return this.state === 'connected' && this.match?.phase === 'finished' &&
            this.network.send('match:back', { id: this.match.id });
    }

    // pagehide no equivale a abandonar: guardamos la reserva para la recarga.
    suspend() {
        if (!this.session) return;
        this.paused = true;
        this.clearTimers();
        this.network.disconnect();
    }

    resumeConnection() {
        if (!this.session || !this.paused) return;
        this.paused = false;
        this.transition('reconnecting');
        this.connect();
    }

    end(reason) {
        this.clearTimers();
        this.session = null;
        this.room = null;
        this.match = null;
        this.matchNotice = '';
        this.clearSaved();
        this.network.disconnect();
        this.transition('ended', END_MESSAGES[reason] || 'La sesión ya no está disponible.');
    }

    async leave() {
        if (!this.session || this.leaving) return false;
        const { code, token, slot } = this.session;
        this.leaving = true;
        this.paused = false;
        // La salida deliberada no debe desencadenar una reconexión automática.
        this.clearTimers();
        this.session = null;
        this.room = null;
        this.match = null;
        this.matchNotice = '';
        this.clearSaved();
        this.network.disconnect();
        let confirmed = false;
        try {
            const result = await this.api.leaveRoom(code, token);
            confirmed = result?.left === true;
        } catch (error) {
            // Si el servidor dice que la sesión no existe, la plaza ya está libre.
            confirmed = ['ROOM_NOT_FOUND', 'INVALID_SESSION'].includes(error?.code);
        } finally {
            this.leaving = false;
        }
        this.transition('idle', confirmed
            ? (slot === 1 ? 'Has cerrado la sala.' : 'Has abandonado la sala.')
            : (slot === 1 ? 'Salida sin confirmar. La sala caducará automáticamente.' :
                'Salida sin confirmar. Tu plaza caducará automáticamente.'));
        return confirmed;
    }
}
