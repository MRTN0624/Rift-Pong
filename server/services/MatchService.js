const { performance } = require('node:perf_hooks');
const { RoomError } = require('./RoomService.js');
const { RiftMatch, STEP_MS } = require('./RiftMatch.js');

class MatchService {
    constructor(rooms, { broadcast, now = () => performance.now(), matchOptions = {}, autoTick = true } = {}) {
        this.rooms = rooms;
        this.broadcast = broadcast;
        this.now = now;
        this.matchOptions = matchOptions;
        this.matches = new Map();
        this.previous = this.now();
        this.accumulator = 0;
        this.frame = 0;
        this.onRoomChange = room => this.presence(room);
        this.onRoomClosed = ({ code }) => this.matches.delete(code);
        rooms.on('change', this.onRoomChange);
        rooms.on('closed', this.onRoomClosed);
        this.timer = autoTick ? setInterval(() => this.tick(), STEP_MS) : null;
        this.timer?.unref();
    }

    authorize(binding, connectionId) {
        if (!binding) throw new RoomError(401, 'NOT_IN_ROOM', 'No estás vinculado a una sala.');
        const room = this.rooms.find(binding.code);
        const player = room.players.find(item => item.id === binding.playerId && item.connectionId === connectionId);
        if (!player) throw new RoomError(401, 'NOT_IN_ROOM', 'La sesión ya no es válida.');
        return { room, player };
    }

    start(binding, connectionId) {
        const { room, player } = this.authorize(binding, connectionId);
        if (player.slot !== 1) throw new RoomError(403, 'HOST_ONLY', 'Solo el anfitrión puede iniciar la partida.');
        if (room.players.length !== 2 || room.players.some(item => item.connectionId === null)) {
            throw new RoomError(409, 'NOT_READY', 'Los dos jugadores deben estar conectados.');
        }
        if (this.matches.has(room.code)) throw new RoomError(409, 'MATCH_EXISTS', 'Ya existe una partida.');
        const match = new RiftMatch(room.code, this.matchOptions);
        this.matches.set(room.code, match);
        this.broadcast(room.code, 'match:state', match.snapshot());
    }

    input(binding, connectionId, matchId, direction) {
        if (typeof matchId !== 'string' || ![-1, 0, 1].includes(direction)) {
            throw new RoomError(400, 'INVALID_INPUT', 'Movimiento inválido.');
        }
        const { room, player } = this.authorize(binding, connectionId);
        const match = this.matches.get(room.code);
        // Un movimiento en tránsito de una partida anterior se descarta.
        if (!match || match.id !== matchId || match.phase !== 'playing') return;
        match.setInput(player.slot, direction, this.now());
    }

    controlPause(binding, connectionId, matchId, revision, action) {
        if (typeof matchId !== 'string' || !Number.isSafeInteger(revision) || revision < 0 ||
            !['pause', 'resume'].includes(action)) {
            throw new RoomError(400, 'INVALID_INPUT', 'Solicitud de pausa inválida.');
        }
        const { room, player } = this.authorize(binding, connectionId);
        const match = this.matches.get(room.code);
        // Acciones antiguas y acciones simultáneas son idempotentes: ninguna
        // solicitud de una pausa anterior puede cambiar el estado actual.
        if (!match || match.id !== matchId || match.pauseRevision !== revision) return;
        if (room.players.length !== 2 || room.players.some(item => item.connectionId === null)) return;
        const changed = action === 'pause' ? match.pause(player.slot, revision) : match.resume(revision);
        if (changed) this.broadcast(room.code, 'match:state', match.snapshot(match.takeEvents()));
    }

    rematch(binding, connectionId, matchId) {
        if (typeof matchId !== 'string') {
            throw new RoomError(400, 'INVALID_INPUT', 'Solicitud de revancha inválida.');
        }
        const { room, player } = this.authorize(binding, connectionId);
        const match = this.matches.get(room.code);
        // Las solicitudes retrasadas de otra partida no cambian la actual.
        if (!match || match.id !== matchId) return;
        if (match.phase !== 'finished') {
            throw new RoomError(409, 'MATCH_NOT_FINISHED', 'La partida aún no ha terminado.');
        }
        if (room.players.length !== 2 || room.players.some(item => item.connectionId === null)) {
            throw new RoomError(409, 'NOT_READY', 'Los dos jugadores deben estar conectados.');
        }
        const index = player.slot - 1;
        if (match.rematchReady[index]) return;
        match.rematchReady[index] = true;
        if (match.rematchReady.every(Boolean)) {
            // Operación síncrona: la segunda aceptación crea exactamente
            // una partida nueva, conservando sala, plazas y credenciales.
            const next = new RiftMatch(room.code, this.matchOptions);
            this.matches.set(room.code, next);
            this.broadcast(room.code, 'match:state', next.snapshot());
        } else {
            this.broadcast(room.code, 'match:state', match.snapshot());
        }
    }

    back(binding, connectionId, matchId) {
        const { room } = this.authorize(binding, connectionId);
        const match = this.matches.get(room.code);
        if (!match || match.id !== matchId) return;
        if (match.phase !== 'finished') {
            throw new RoomError(409, 'MATCH_NOT_FINISHED', 'La partida aún no ha terminado.');
        }
        this.end(room.code, 'FINISHED');
    }

    end(code, reason) {
        const match = this.matches.get(code);
        if (!match) return;
        this.matches.delete(code);
        this.broadcast(code, 'match:ended', { id: match.id, reason });
    }

    presence(room) {
        const match = this.matches.get(room.code);
        if (!match) return;
        if (room.playerCount < 2) {
            this.end(room.code, 'PLAYER_LEFT');
            return;
        }
        if (match.phase === 'finished') {
            // Perder una conexión invalida los dos consentimientos. Una
            // reconexión nunca inicia una revancha sin volver a confirmar.
            if (!room.ready && match.rematchReady.some(Boolean)) {
                match.rematchReady = [false, false];
                this.broadcast(room.code, 'match:state', match.snapshot());
            }
            return;
        }
        if (match.setPresence(room.ready)) {
            this.broadcast(room.code, 'match:state', match.snapshot(match.takeEvents()));
        }
    }

    current(code, slot) {
        const match = this.matches.get(code);
        if (!match) return null;
        match.resetInput(slot);
        // Las instantáneas de recuperación no reproducen efectos antiguos.
        return match.snapshot();
    }

    tick() {
        const now = this.now();
        this.accumulator += Math.min(100, Math.max(0, now - this.previous));
        this.previous = now;
        while (this.accumulator >= STEP_MS) {
            this.accumulator -= STEP_MS;
            this.frame++;
            for (const [code, match] of this.matches) {
                const before = match.phase;
                if (!match.step(STEP_MS, now)) continue;
                // Durante el juego, enviar cada tick (hasta 60/s) para
                // representar mejor rebotes y cambios de dirección. La
                // cuenta atrás conserva su frecuencia anterior.
                if (match.phase === 'playing' || this.frame % 2 === 0 || before !== match.phase) {
                    this.broadcast(code, 'match:state', match.snapshot(match.takeEvents()));
                }
            }
        }
    }

    close() {
        clearInterval(this.timer);
        this.rooms.off('change', this.onRoomChange);
        this.rooms.off('closed', this.onRoomClosed);
        this.matches.clear();
    }
}

module.exports = { MatchService };
