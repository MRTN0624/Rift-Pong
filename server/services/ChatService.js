const { randomUUID } = require('node:crypto');
const { RoomError } = require('./RoomService.js');
const { HISTORY_LIMIT, RATE_LIMIT, RATE_WINDOW_MS, REQUEST_ID, normalizeMessage } = require('../../shared/ChatRules.cjs');

// Conversaciones temporales por sala: las credenciales de los jugadores
// nunca viajan en los mensajes. No hay almacenamiento permanente.
class ChatService {
    constructor(rooms, { broadcast, now = Date.now } = {}) {
        this.rooms = rooms;
        this.broadcast = broadcast;
        this.now = now;
        this.histories = new Map();
        this.onRoomChange = room => {
            if (room.playerCount === 1 && this.histories.delete(room.code)) {
                // Si cambia el invitado, el siguiente no verá la conversación anterior.
                this.broadcast(room.code, 'chat:history', { code: room.code, messages: [] });
            }
        };
        this.onRoomClosed = ({ code }) => this.histories.delete(code);
        rooms.on('change', this.onRoomChange);
        rooms.on('closed', this.onRoomClosed);
    }

    authorize(binding, connectionId) {
        if (!binding) throw new RoomError(401, 'NOT_IN_ROOM', 'Debes estar conectado a una sala.');
        const room = this.rooms.find(binding.code);
        const player = room.players.find(p => p.id === binding.playerId && p.connectionId === connectionId);
        if (!player) throw new RoomError(401, 'NOT_IN_ROOM', 'La sesión ya no es válida.');
        return { room, player };
    }

    history(binding, connectionId) {
        const { room } = this.authorize(binding, connectionId);
        return { code: room.code, messages: this.histories.get(room.code)?.messages.slice() || [] };
    }

    send(binding, connectionId, payload) {
        const { room, player } = this.authorize(binding, connectionId);
        if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
            Object.keys(payload).length !== 2 || typeof payload.requestId !== 'string' ||
            !REQUEST_ID.test(payload.requestId)) {
            throw new RoomError(400, 'CHAT_INVALID', 'Mensaje inválido.');
        }
        const text = normalizeMessage(payload.text);
        if (text === null) throw new RoomError(400, 'CHAT_INVALID', 'Escribe un mensaje válido de hasta 240 caracteres.');
        if (room.players.length !== 2 || room.players.some(p => p.connectionId === null)) {
            throw new RoomError(409, 'CHAT_UNAVAILABLE', 'Espera a que ambos jugadores estén conectados.');
        }
        let history = this.histories.get(room.code);
        if (!history) {
            history = { messages: [], rates: new Map() };
            this.histories.set(room.code, history);
        }
        const now = this.now();
        const times = (history.rates.get(player.id) || []).filter(t => now - t < RATE_WINDOW_MS);
        if (times.length >= RATE_LIMIT) {
            throw new RoomError(429, 'CHAT_RATE_LIMIT', 'Demasiados mensajes. Espera unos segundos.');
        }
        times.push(now);
        history.rates.set(player.id, times);
        const message = { id: randomUUID(), slot: player.slot, name: player.name, text, sentAt: new Date(now).toISOString() };
        history.messages.push(message);
        if (history.messages.length > HISTORY_LIMIT) history.messages.shift();
        this.broadcast(room.code, 'chat:message', { code: room.code, message });
        return { requestId: payload.requestId };
    }

    close() {
        this.rooms.off('change', this.onRoomChange);
        this.rooms.off('closed', this.onRoomClosed);
        this.histories.clear();
    }
}

module.exports = { ChatService };
