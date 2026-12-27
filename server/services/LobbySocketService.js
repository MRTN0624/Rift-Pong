const { randomUUID } = require('node:crypto');
const { WebSocket, WebSocketServer } = require('ws');
const { RoomError } = require('./RoomService.js');
const { MatchService } = require('./MatchService.js');

// WebSocket usa mensajes JSON de aplicación. La pertenencia a una sala
// depende únicamente de la credencial emitida por la API REST.
function createLobbySockets(server, roomService) {
    const wss = new WebSocketServer({ server, maxPayload: 4096 });
    const connections = new Map();

    function send(socket, type, payload = {}) {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (socket.bufferedAmount > 128 * 1024) {
            socket.terminate();
            return;
        }
        socket.send(JSON.stringify({ type, payload }), error => {
            if (error) socket.terminate();
        });
    }

    function sendState(socket, room) {
        const binding = socket.binding;
        if (!binding || room.code !== binding.code) return;
        send(socket, 'room:state', { room, player: { id: binding.playerId, slot: binding.slot } });
    }

    const broadcast = room => {
        for (const socket of connections.values()) sendState(socket, room);
    };

    const revoke = ({ connectionId, reason }) => {
        const socket = connections.get(connectionId);
        if (!socket) return;
        socket.binding = null;
        send(socket, 'room:ended', { reason });
        socket.close(reason === 'SESSION_REPLACED' ? 4001 : 4003, reason);
    };

    roomService.on('change', broadcast);
    roomService.on('revoked', revoke);

    const matches = new MatchService(roomService, {
        broadcast(code, type, payload) {
            for (const socket of connections.values()) {
                if (socket.binding?.code === code) send(socket, type, payload);
            }
        }
    });

    wss.on('connection', socket => {
        const id = randomUUID();
        socket.binding = null;
        socket.alive = true;
        connections.set(id, socket);

        socket.on('pong', () => { socket.alive = true; });
        socket.on('error', () => socket.terminate());
        socket.on('close', () => {
            connections.delete(id);
            const binding = socket.binding;
            socket.binding = null;
            if (binding) roomService.detach(binding.code, binding.playerId, id);
        });

        socket.on('message', (raw, binary) => {
            if (socket.readyState !== WebSocket.OPEN) return;
            let message;
            try {
                if (binary) throw new Error();
                message = JSON.parse(raw.toString());
                if (message?.type === 'ping') {
                    send(socket, 'pong');
                    return;
                }
                if (typeof message?.type === 'string' && message.type.startsWith('match:')) {
                    const payload = message.payload;
                    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
                        throw new RoomError(400, 'INVALID_INPUT', 'Mensaje de partida inválido.');
                    }
                    if (message.type === 'match:start' && Object.keys(payload).length === 0) {
                        matches.start(socket.binding, id);
                    } else if (message.type === 'match:input' && Object.keys(payload).length === 2) {
                        matches.input(socket.binding, id, payload.id, payload.direction);
                    } else if (['match:pause', 'match:resume'].includes(message.type) &&
                        Object.keys(payload).length === 2) {
                        matches.controlPause(socket.binding, id, payload.id, payload.revision,
                            message.type === 'match:pause' ? 'pause' : 'resume');
                    } else if (message.type === 'match:rematch' && Object.keys(payload).length === 1 &&
                        typeof payload.id === 'string') {
                        matches.rematch(socket.binding, id, payload.id);
                    } else if (message.type === 'match:back' && Object.keys(payload).length === 1 && typeof payload.id === 'string') {
                        matches.back(socket.binding, id, payload.id);
                    } else throw new RoomError(400, 'INVALID_INPUT', 'Mensaje de partida inválido.');
                    return;
                }
                if (message?.type !== 'room:attach') throw new Error();
                if (socket.binding) {
                    send(socket, 'room:error', { code: 'ALREADY_ATTACHED' });
                    return;
                }
                const payload = message.payload;
                if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
                    Object.keys(payload).length !== 2 ||
                    typeof payload.code !== 'string' || typeof payload.token !== 'string') {
                    throw new Error();
                }
                const result = roomService.attach(payload.code, payload.token, id);
                socket.binding = {
                    code: result.room.code, playerId: result.player.id, slot: result.player.slot
                };
                sendState(socket, result.room);
                const current = matches.current(result.room.code, result.player.slot);
                if (current) send(socket, 'match:state', current);
                else send(socket, 'match:ended', { reason: 'NO_MATCH' });
            } catch (error) {
                if (error instanceof RoomError) {
                    send(socket, message?.type?.startsWith?.('match:') ? 'match:error' : 'room:error',
                        { code: error.code, message: error.message });
                    return;
                }
                send(socket, 'error', { message: 'Mensaje inválido o no admitido' });
            }
        });

        send(socket, 'welcome', { id });
    });

    // Detecta conexiones interrumpidas aunque no llegue un evento de cierre.
    const heartbeat = setInterval(() => {
        for (const socket of connections.values()) {
            if (socket.readyState !== WebSocket.OPEN) continue;
            if (!socket.alive) {
                socket.terminate();
                continue;
            }
            socket.alive = false;
            socket.ping(undefined, undefined, error => { if (error) socket.terminate(); });
        }
    }, 10_000);
    const cleanup = setInterval(() => roomService.removeExpired(), 1000);
    heartbeat.unref();
    cleanup.unref();

    wss.once('close', () => {
        clearInterval(heartbeat);
        clearInterval(cleanup);
        matches.close();
        roomService.off('change', broadcast);
        roomService.off('revoked', revoke);
    });

    return { wss, matchService: matches };
}

module.exports = { createLobbySockets };
