const { randomInt, randomUUID, randomBytes, createHash, timingSafeEqual } = require('node:crypto');
const { EventEmitter } = require('node:events');
const { normalizeName, defaultName } = require('../../shared/PlayerNames.cjs');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const MAX_PLAYERS = 2;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const digest = token => createHash('sha256').update(token).digest();

class RoomError extends Error {
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

class RoomService extends EventEmitter {
    constructor({ ttlMs = 30 * 60 * 1000, graceMs = 30_000, reservationMs = 30_000,
        maxRooms = 1000, now = Date.now } = {}) {
        super();
        this.rooms = new Map();
        this.ttlMs = ttlMs;
        this.graceMs = graceMs;
        this.reservationMs = reservationMs;
        this.maxRooms = maxRooms;
        this.now = now;
    }

    reserve(slot, name) {
        const alias = name === undefined ? defaultName(slot) : normalizeName(name);
        if (!alias) throw new RoomError(400, 'INVALID_NAME', 'Utiliza de 1 a 16 letras, números, espacios, puntos, guiones o guiones bajos.');
        const token = randomBytes(32).toString('base64url');
        const player = {
            id: randomUUID(), slot, name: alias,
            tokenHash: digest(token),
            connectionId: null,
            reconnectUntil: this.now() + this.reservationMs
        };
        return { player, credential: { id: player.id, slot, token } };
    }

    create(name) {
        this.removeExpired();
        if (this.rooms.size >= this.maxRooms) {
            throw new RoomError(503, 'ROOM_LIMIT', 'No hay capacidad para crear más salas.');
        }
        const code = this.generateCode();
        const { player, credential } = this.reserve(1, name);
        const createdAt = this.now();
        const room = { code, players: [player], createdAt, expiresAt: createdAt + this.ttlMs };
        this.rooms.set(code, room);
        return { room: this.serialize(room), player: credential };
    }

    get(code) { return this.serialize(this.find(code)); }

    join(code, name) {
        const room = this.find(code);
        if (room.players.length >= MAX_PLAYERS) {
            throw new RoomError(409, 'ROOM_FULL', 'La sala ya tiene dos jugadores.');
        }
        // El anfitrión conserva la plaza 1 durante toda la vida de la sala.
        // Un invitado nunca ocupa ni hereda esa plaza.
        const { player, credential } = this.reserve(2, name);
        room.players.push(player);
        const state = this.serialize(room);
        this.emit('change', state);
        return { room: state, player: credential };
    }

    authenticate(room, token) {
        if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) {
            throw new RoomError(401, 'INVALID_SESSION', 'La sesión ya no es válida.');
        }
        const tokenHash = digest(token);
        const player = room.players.find(item => timingSafeEqual(item.tokenHash, tokenHash));
        if (!player) throw new RoomError(401, 'INVALID_SESSION', 'La sesión ya no es válida.');
        return player;
    }

    attach(code, token, connectionId) {
        const room = this.find(code);
        const player = this.authenticate(room, token);
        const previous = player.connectionId;
        player.connectionId = connectionId;
        player.reconnectUntil = null;
        // La recarga puede solaparse con el cierre del socket anterior.
        // Primero reemplazamos la vinculación; su cierre no libera la nueva.
        if (previous && previous !== connectionId) {
            this.emit('revoked', { connectionId: previous, reason: 'SESSION_REPLACED' });
        }
        const state = this.serialize(room);
        this.emit('change', state);
        return { room: state, player: { id: player.id, slot: player.slot } };
    }

    detach(code, playerId, connectionId) {
        const room = this.rooms.get(code);
        if (!room || !this.expireRoom(room, this.now())) return;
        const player = room.players.find(item => item.id === playerId);
        if (!player || player.connectionId !== connectionId) return;
        player.connectionId = null;
        player.reconnectUntil = this.now() + this.graceMs;
        this.emit('change', this.serialize(room));
    }

    leave(code, token) {
        const room = this.find(code);
        const player = this.authenticate(room, token);
        if (player.slot === 1) {
            this.closeRoom(room, 'HOST_LEFT', 'LEFT');
            return { left: true };
        }
        room.players = room.players.filter(item => item !== player);
        if (player.connectionId) {
            this.emit('revoked', { connectionId: player.connectionId, reason: 'LEFT' });
        }
        this.emit('change', this.serialize(room));
        return { left: true };
    }

    closeRoom(room, reason, hostReason = reason) {
        // Primero invalidamos todas las credenciales de la sala.
        // Luego notificamos cada conexión, sin permitir reentrar con el código.
        this.rooms.delete(room.code);
        for (const player of room.players) {
            if (player.connectionId) {
                this.emit('revoked', {
                    connectionId: player.connectionId,
                    reason: player.slot === 1 ? hostReason : reason
                });
            }
        }
        this.emit('closed', { code: room.code, reason });
    }

    find(code) {
        if (typeof code !== 'string' || !/^[a-zA-Z0-9]{6}$/.test(code)) {
            throw new RoomError(400, 'INVALID_CODE', 'El código debe tener seis caracteres.');
        }
        const normalized = code.toUpperCase();
        if (![...normalized].every(character => CODE_ALPHABET.includes(character))) {
            throw new RoomError(400, 'INVALID_CODE', 'El código contiene caracteres no admitidos.');
        }
        const room = this.rooms.get(normalized);
        // Las entradas de partida no necesitan recorrer todas las salas.
        // La limpieza periódica y create() siguen verificando el conjunto.
        if (!room || !this.expireRoom(room, this.now())) {
            throw new RoomError(404, 'ROOM_NOT_FOUND', 'La sala no existe o ha caducado.');
        }
        return room;
    }

    generateCode() {
        for (let attempt = 0; attempt < 100; attempt++) {
            let code = '';
            for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
            if (!this.rooms.has(code)) return code;
        }
        throw new RoomError(503, 'CODE_UNAVAILABLE', 'No se ha podido generar un código único.');
    }

    // Acceso interno para difusiones: como máximo dos conexiones.
    // No desencadena eventos de presencia ni expone credenciales por HTTP.
    connectionIds(code) {
        const room = this.rooms.get(code);
        return room ? room.players.map(player => player.connectionId).filter(Boolean) : [];
    }

    expireRoom(room, now) {
        if (room.expiresAt <= now) {
            this.closeRoom(room, 'ROOM_EXPIRED');
            return false;
        }
        const host = room.players.find(player => player.slot === 1);
        if (!host || (host.connectionId === null && host.reconnectUntil <= now)) {
            this.closeRoom(room, 'HOST_TIMEOUT');
            return false;
        }
        const previousCount = room.players.length;
        room.players = room.players.filter(player =>
            player.connectionId !== null || player.reconnectUntil > now);
        if (room.players.length !== previousCount) this.emit('change', this.serialize(room));
        return true;
    }

    removeExpired() {
        const now = this.now();
        for (const room of this.rooms.values()) this.expireRoom(room, now);
    }

    serialize(room) {
        // Ninguna respuesta pública ni difusión contiene IDs ni tokens.
        const slots = room.players.map(player => ({
            slot: player.slot, name: player.name, connected: player.connectionId !== null
        })).sort((a, b) => a.slot - b.slot);
        const connectedCount = slots.filter(player => player.connected).length;
        return {
            code: room.code,
            status: room.players.length === MAX_PLAYERS ? 'full' : 'waiting',
            playerCount: room.players.length,
            maxPlayers: MAX_PLAYERS,
            connectedCount,
            ready: connectedCount === MAX_PLAYERS,
            slots,
            createdAt: new Date(room.createdAt).toISOString(),
            expiresAt: new Date(room.expiresAt).toISOString()
        };
    }
}

module.exports = { RoomService, RoomError };
