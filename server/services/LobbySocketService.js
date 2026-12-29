const { randomUUID } = require('node:crypto');
const { WebSocket, WebSocketServer } = require('ws');
const { RoomError } = require('./RoomService.js');
const { MatchService } = require('./MatchService.js');
const { ChatService } = require('./ChatService.js');
const { RateLimiter } = require('../security/policy.js');
const { parseMessage, validPayload } = require('../security/messages.js');
const { REQUEST_ID } = require('../../shared/ChatRules.cjs');

// WebSocket usa mensajes JSON de aplicación. La pertenencia a una sala
// depende únicamente de la credencial emitida por la API REST.
function createLobbySockets(server, roomService, {
    heartbeatMs = 10_000, cleanupMs = 1000, unattachedTimeoutMs = 30_000
} = {}, policy) {
    // Comprobar origen, ruta y capacidad antes de aceptar la conexión.
    const wss = new WebSocketServer({ noServer:true, maxPayload:4096, perMessageDeflate:false,
        autoPong:false, maxFragments:32, maxBufferedChunks:128 });
    const connections = new Map();
    const counts = new Map();
    const reject = (socket,status,reason) => {
        socket.on('error',()=>{});
        socket.end('HTTP/1.1 '+status+' '+reason+'\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    };
    const upgrade = (req,socket,head) => {
        const ip=policy.ip(req);
        if (!policy.totalUpgrades.take('all') || !policy.upgrades.take(ip)) return reject(socket,429,'Too Many Requests');
        if (req.url !== '/rift-ws') return reject(socket,404,'Not Found');
        if (!policy.originAllowed(req.headers.origin,true)) return reject(socket,403,'Forbidden');
        if (connections.size >= policy.maxSockets || (counts.get(ip)||0) >= policy.maxSocketsPerIP)
            return reject(socket,503,'Service Unavailable');
        wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req,ip));
    };
    server.on('upgrade',upgrade);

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
        for (const id of roomService.connectionIds(room.code)) {
            const socket = connections.get(id);
            if (socket) sendState(socket, room);
        }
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

    function broadcastRoom(code, type, payload) {
        for (const id of roomService.connectionIds(code)) {
            const socket = connections.get(id);
            if (socket?.binding?.code === code) send(socket, type, payload);
        }
    }

    const matches = new MatchService(roomService, { broadcast: broadcastRoom });
    const chat = new ChatService(roomService, { broadcast: broadcastRoom });

    wss.on('connection', (socket, req, ip) => {
        const id = randomUUID();
        socket.binding = null;
        socket.alive = true;
        connections.set(id, socket);
        counts.set(ip,(counts.get(ip)||0)+1);
        const attached = new RateLimiter(policy.socketRate);
        const unattached = new RateLimiter(policy.unattachedRate);
        const budget = () => {
            if ((socket.binding ? attached : unattached).take('socket')) return true;
            socket.close(1008,'RATE_LIMIT');
            return false;
        };
        let invalid = 0;
        const malformed = () => {
            send(socket,'error',{message:'Mensaje inválido o no admitido'});
            if(++invalid >= 8) socket.close(1008,'INVALID_MESSAGES');
        };
        // Un socket que nunca completa la vinculación no ocupa memoria
        // indefinidamente aunque responda al heartbeat.
        const attachDeadline = setTimeout(() => {
            if (!socket.binding) socket.terminate();
        }, unattachedTimeoutMs);
        attachDeadline.unref();

        socket.on('ping', data => { if (socket.readyState===WebSocket.OPEN && budget()) socket.pong(data,undefined,error=>{if(error)socket.terminate();}); });
        socket.on('pong', () => { if(budget())socket.alive = true; });
        socket.on('error', () => socket.terminate());
        socket.on('close', () => {
            clearTimeout(attachDeadline);
            connections.delete(id);
            const remaining=(counts.get(ip)||1)-1;
            if(remaining>0)counts.set(ip,remaining);else counts.delete(ip);
            const binding = socket.binding;
            socket.binding = null;
            if (binding) roomService.detach(binding.code, binding.playerId, id);
        });

        socket.on('message', (raw, binary) => {
            if (socket.readyState !== WebSocket.OPEN || !budget()) return;
            const message = parseMessage(raw,binary);
            if(!message) { malformed(); return; }
            const { type, payload } = message;
            try {
                if(!validPayload(message)){
                    if(++invalid>=8)socket.close(1008,'INVALID_MESSAGES');
                    throw new RoomError(400,type==='chat:send'?'CHAT_INVALID':type.startsWith('match:')?'INVALID_INPUT':'INVALID_REQUEST','Mensaje inválido.');
                }
                switch(type) {
                    case 'ping': send(socket,'pong'); return;
                    case 'match:start': matches.start(socket.binding,id); return;
                    case 'match:input': matches.input(socket.binding,id,payload.id,payload.direction); return;
                    case 'match:pause':
                    case 'match:resume':
                        matches.controlPause(socket.binding,id,payload.id,payload.revision,type==='match:pause'?'pause':'resume');
                        return;
                    case 'match:rematch': matches.rematch(socket.binding,id,payload.id); return;
                    case 'match:back': matches.back(socket.binding,id,payload.id); return;
                    case 'chat:send': send(socket,'chat:ack',chat.send(socket.binding,id,payload)); return;
                    case 'room:attach': {
                        if(socket.binding){
                            send(socket,'room:error',{code:'ALREADY_ATTACHED'}); return;
                        }
                        if(typeof payload.code!=='string'||typeof payload.token!=='string'){
                            malformed();return;
                        }
                        const result=roomService.attach(payload.code,payload.token,id);
                        socket.binding={code:result.room.code,playerId:result.player.id,slot:result.player.slot};
                        clearTimeout(attachDeadline);
                        sendState(socket,result.room);
                        send(socket,'chat:history',chat.history(socket.binding,id));
                        const current=matches.current(result.room.code,result.player.slot);
                        if(current)send(socket,'match:state',current);
                        else send(socket,'match:ended',{reason:'NO_MATCH'});
                        return;
                    }
                }
            } catch(error) {
                if(error instanceof RoomError){
                    if(type==='chat:send'){
                        const requestId=payload?.requestId;
                        send(socket,'chat:error',{code:error.code,message:error.message,
                            requestId:typeof requestId==='string'&&REQUEST_ID.test(requestId)?requestId:null});
                    }else{
                        send(socket,type.startsWith('match:')?'match:error':'room:error',{code:error.code,message:error.message});
                    }
                    // Una conexión que insiste en credenciales inválidas se cierra.
                    if(type==='room:attach' && ++invalid>=8)socket.close(1008,'INVALID_MESSAGES');
                    return;
                }
                // Ni datos recibidos ni errores internos se reflejan al cliente.
                send(socket,'error',{message:'Mensaje inválido o no admitido'});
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
    }, heartbeatMs);
    const cleanup = setInterval(() => roomService.removeExpired(), cleanupMs);
    heartbeat.unref();
    cleanup.unref();

    wss.once('close', () => {
        server.off('upgrade',upgrade);
        clearInterval(heartbeat);
        clearInterval(cleanup);
        matches.close();
        chat.close();
        roomService.off('change', broadcast);
        roomService.off('revoked', revoke);
    });

    // Diagnóstico interno: no se publica una ruta ni las credenciales.
    const getStats = () => ({
        connections: connections.size,
        rooms: roomService.rooms.size,
        matches: matches.matches.size,
        chats: chat.histories.size
    });
    return { wss, matchService: matches, getStats };
}

module.exports = { createLobbySockets };
