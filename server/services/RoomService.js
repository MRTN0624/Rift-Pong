const { randomInt, randomUUID } = require('node:crypto');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const MAX_PLAYERS = 2;

class RoomError extends Error {
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

class RoomService {
    constructor({ ttlMs = 30 * 60 * 1000, maxRooms = 1000, now = Date.now } = {}) {
        this.rooms = new Map();
        this.ttlMs = ttlMs;
        this.maxRooms = maxRooms;
        this.now = now;
    }

    create() {
        this.removeExpired();
        if (this.rooms.size >= this.maxRooms) {
            throw new RoomError(503, 'ROOM_LIMIT', 'No hay capacidad para crear más salas.');
        }

        const code = this.generateCode();
        const player = { id: randomUUID(), slot: 1 };
        const createdAt = this.now();
        const room = {
            code,
            players: [player],
            createdAt,
            expiresAt: createdAt + this.ttlMs
        };

        this.rooms.set(code, room);
        return { room: this.serialize(room), player: { ...player } };
    }

    get(code) {
        return this.serialize(this.find(code));
    }

    join(code) {
        const room = this.find(code);

        if (room.players.length >= MAX_PLAYERS) {
            throw new RoomError(409, 'ROOM_FULL', 'La sala ya tiene dos jugadores.');
        }

        const player = { id: randomUUID(), slot: 2 };
        room.players.push(player);
        return { room: this.serialize(room), player: { ...player } };
    }

    find(code) {
        if (typeof code !== 'string' || !/^[a-zA-Z0-9]{6}$/.test(code)) {
            throw new RoomError(400, 'INVALID_CODE', 'El código debe tener seis caracteres.');
        }

        const normalized = code.toUpperCase();
        if (![...normalized].every(character => CODE_ALPHABET.includes(character))) {
            throw new RoomError(400, 'INVALID_CODE', 'El código contiene caracteres no admitidos.');
        }

        this.removeExpired();
        const room = this.rooms.get(normalized);
        if (!room) {
            throw new RoomError(404, 'ROOM_NOT_FOUND', 'La sala no existe o ha caducado.');
        }
        return room;
    }

    generateCode() {
        for (let attempt = 0; attempt < 100; attempt++) {
            let code = '';
            for (let i = 0; i < CODE_LENGTH; i++) {
                code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
            }
            if (!this.rooms.has(code)) return code;
        }
        throw new RoomError(503, 'CODE_UNAVAILABLE', 'No se ha podido generar un código único.');
    }

    removeExpired() {
        const now = this.now();
        for (const [code, room] of this.rooms) {
            if (room.expiresAt <= now) this.rooms.delete(code);
        }
    }

    serialize(room) {
        // La consulta pública por código no devuelve identificadores de jugadores.
        return {
            code: room.code,
            status: room.players.length === MAX_PLAYERS ? 'full' : 'waiting',
            playerCount: room.players.length,
            maxPlayers: MAX_PLAYERS,
            createdAt: new Date(room.createdAt).toISOString(),
            expiresAt: new Date(room.expiresAt).toISOString()
        };
    }
}

module.exports = { RoomService, RoomError };
