import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { RoomApiClient } from '../src/network/RoomApiClient.mjs';
import { LobbyClient } from '../src/network/LobbyClient.mjs';
const require = createRequire(import.meta.url);
const { createRiftServer } = require('../../server/server.js');
const { RoomService } = require('../../server/services/RoomService.js');
// El navegador carga .js como ESM mediante Webpack; Node usa el paquete CommonJS.
const source = await readFile(new URL('../src/network/WebSocketClient.js', import.meta.url), 'utf8');
const { WebSocketClient } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

function memoryStorage() {
    const entries = new Map();
    return {
        getItem: key => entries.get(key) ?? null,
        setItem: (key, value) => entries.set(key, value),
        removeItem: key => entries.delete(key)
    };
}
async function waitFor(predicate, timeoutMs = 3000) {
    const deadline = Date.now() + timeoutMs;
    while (!predicate()) {
        if (Date.now() >= deadline) throw new Error('Estado de sala no recibido');
        await new Promise(resolve => setTimeout(resolve, 10));
    }
}

async function setup(t, service = new RoomService(), heartbeatOptions) {
    const backend = createRiftServer({ roomService: service });
    backend.server.listen(0, '127.0.0.1');
    await once(backend.server, 'listening');
    const base = 'http://127.0.0.1:' + backend.server.address().port;
    const api = new RoomApiClient(base + '/api');
    const clients = [];
    function make(storage = memoryStorage()) {
        const network = new WebSocketClient(base.replace('http:', 'ws:') + '/rift-ws', heartbeatOptions);
        const lobby = new LobbyClient(network, api, { storage, retryBaseMs: 50, attachTimeoutMs: 500 });
        clients.push(lobby);
        return lobby;
    }
    t.after(async () => {
        for (const lobby of clients) lobby.suspend();
        for (const socket of backend.wss.clients) socket.terminate();
        await new Promise(resolve => backend.wss.close(resolve));
        await new Promise(resolve => backend.server.close(resolve));
    });
    return { ...backend, api, make };
}

test('Recarga en la misma pestaña: recupera código, credencial y pala sin POST /join', { timeout: 8000 }, async t => {
    const { roomService, api, make } = await setup(t);
    const storage = memoryStorage();
    const first = make(storage);
    const host = await api.createRoom();
    first.begin(host);
    await waitFor(() => first.state === 'connected');
    const guest = make();
    guest.begin(await api.joinRoom(host.room.code));
    await waitFor(() => guest.room?.ready && first.room?.ready);

    first.suspend(); // El documento anterior se cierra sin abandonar la sala.
    await waitFor(() => guest.room?.connectedCount === 1);
    assert.equal(guest.room.playerCount, 2);
    const refreshed = make(storage);
    const saved = refreshed.readSaved();
    assert.equal(saved.code, host.room.code);
    assert.equal(saved.slot, 1);
    assert.equal(saved.token, host.player.token);
    refreshed.resume(saved);
    await waitFor(() => refreshed.state === 'connected' && guest.room?.ready);
    assert.equal(refreshed.room.code, host.room.code);
    assert.equal(roomService.get(host.room.code).playerCount, 2);
    assert.equal(roomService.get(host.room.code).connectedCount, 2);

    assert.equal(await guest.leave(), true);
    await waitFor(() => refreshed.room?.playerCount === 1);
    assert.equal(guest.readSaved(), null);
    assert.equal(refreshed.session.slot, 1);
    const replacement = make();
    replacement.begin(await api.joinRoom(host.room.code));
    await waitFor(() => replacement.room?.ready && refreshed.room?.ready);
    assert.equal(replacement.session.slot, 2);
    assert.equal(await refreshed.leave(), true);
    await waitFor(() => replacement.state === 'ended');
    assert.equal(refreshed.readSaved(), null);
    assert.equal(replacement.readSaved(), null);
    assert.match(replacement.notice, /anfitrión ha cerrado la sala/);
    assert.equal(roomService.rooms.size, 0);
});

test('Reconexión automática después de cortar el transporte', { timeout: 8000 }, async t => {
    const { wss, api, make } = await setup(t);
    const lobby = make();
    const result = await api.createRoom();
    lobby.begin(result);
    await waitFor(() => lobby.state === 'connected');
    let reconnecting = false;
    lobby.addEventListener('change', () => {
        if (lobby.state === 'reconnecting') reconnecting = true;
    });
    for (const socket of wss.clients) socket.terminate();
    await waitFor(() => reconnecting && lobby.state === 'connected');
    assert.equal(lobby.session.code, result.room.code);
    assert.equal(lobby.room.playerCount, 1);
});

test('Una sesión caducada elimina las credenciales locales y no crea otra sala', { timeout: 8000 }, async t => {
    let now = 100;
    const service = new RoomService({ now: () => now, reservationMs: 30, graceMs: 30 });
    const { api, make } = await setup(t, service);
    const storage = memoryStorage();
    const first = make(storage);
    const result = await api.createRoom();
    first.begin(result);
    await waitFor(() => first.state === 'connected');
    first.suspend();
    await waitFor(() => service.get(result.room.code).connectedCount === 0);
    now += 30;
    service.removeExpired();
    const second = make(storage);
    second.resume(second.readSaved());
    await waitFor(() => second.state === 'ended');
    assert.equal(second.session, null);
    assert.equal(second.readSaved(), null);
    assert.equal(service.rooms.size, 0);
});

test('Una pestaña duplicada no provoca un bucle de reconexión ni segunda plaza', { timeout: 8000 }, async t => {
    const { api, make, roomService } = await setup(t);
    const storage = memoryStorage();
    const first = make(storage);
    first.begin(await api.createRoom());
    await waitFor(() => first.state === 'connected');
    // Simula sessionStorage copiado por un navegador al duplicar pestaña.
    const copy = make(memoryStorage());
    copy.resume(first.readSaved());
    await waitFor(() => copy.state === 'connected' && first.state === 'ended');
    assert.match(first.notice, /otra pestaña/);
    assert.equal(first.readSaved(), null);
    assert.equal(roomService.get(copy.session.code).playerCount, 1);
});

test('Si no se puede persistir la credencial, la sala funciona pero no promete recuperación', { timeout: 8000 }, async t => {
    const { api, make } = await setup(t);
    const storage = { getItem() { throw Error('Bloqueado'); }, setItem() { throw Error('Bloqueado'); }, removeItem() { throw Error('Bloqueado'); } };
    const lobby = make(storage);
    lobby.begin(await api.createRoom());
    await waitFor(() => lobby.state === 'connected');
    assert.equal(lobby.persistent, false);
    assert.equal(lobby.readSaved(), null);
    assert.equal(await lobby.leave(), true);
});

test('Si la salida REST falla, el cliente no se reconecta y la plaza caduca', { timeout: 8000 }, async t => {
    let now = 100;
    const service = new RoomService({ now: () => now, graceMs: 30 });
    const { api, make } = await setup(t, service);
    const lobby = make();
    const result = await api.createRoom();
    lobby.begin(result);
    await waitFor(() => lobby.state === 'connected');
    lobby.api = { leaveRoom: async () => { throw Object.assign(new Error('Sin conexión'), { code: 'NETWORK_ERROR' }); } };
    assert.equal(await lobby.leave(), false);
    assert.equal(lobby.readSaved(), null);
    await waitFor(() => service.get(result.room.code).connectedCount === 0);
    now += 30;
    service.removeExpired();
    assert.equal(service.rooms.size, 0);
    assert.equal(lobby.state, 'idle');
    assert.match(lobby.notice, /Sin confirmar|sin confirmar/);
});


test('El invitado conectado vuelve al menú al caducar la reconexión del anfitrión', { timeout: 8000 }, async t => {
    let now = 100;
    const service = new RoomService({ now: () => now, graceMs: 30 });
    const { api, make } = await setup(t, service);
    const host = make();
    const guest = make();
    const result = await api.createRoom();
    host.begin(result);
    await waitFor(() => host.state === 'connected');
    guest.begin(await api.joinRoom(result.room.code));
    await waitFor(() => guest.room?.ready && host.room?.ready);
    host.suspend();
    await waitFor(() => guest.room?.connectedCount === 1);
    now += 29;
    service.removeExpired();
    assert.equal(guest.room.playerCount, 2);
    assert.equal(guest.state, 'connected');
    now += 1;
    service.removeExpired();
    await waitFor(() => guest.state === 'ended');
    assert.match(guest.notice, /anfitrión se ha desconectado/);
    assert.equal(guest.session, null);
    assert.equal(guest.readSaved(), null);
    assert.equal(service.rooms.size, 0);
});

test('Partida online: inicio del host, estado compartido, movimiento y recuperación', { timeout: 15000 }, async t => {
    const { api, make } = await setup(t);
    const host = make();
    host.begin(await api.createRoom());
    await waitFor(() => host.state === 'connected');
    assert.equal(host.startMatch(), false);
    const guest = make();
    guest.begin(await api.joinRoom(host.session.code));
    await waitFor(() => host.room?.ready && guest.room?.ready);
    assert.equal(guest.startMatch(), false);
    guest.network.send('match:start', {});
    await waitFor(() => guest.matchNotice.includes('anfitrión'));
    assert.equal(host.startMatch(), true);
    await waitFor(() => host.match && guest.match);
    const id = host.match.id;
    assert.equal(guest.match.id, id);
    assert.equal(host.match.phase, 'countdown');
    // La cuenta atrás dura tres segundos reales.
    await new Promise(resolve => setTimeout(resolve, 3200));
    await waitFor(() => host.match.phase === 'playing' && guest.match.phase === 'playing');
    assert.equal(host.sendInput(-1), true);
    await waitFor(() => host.match.paddles[0] < 300 && guest.match.paddles[0] < 300);
    assert.equal(guest.match.paddles[1], 300);
    guest.network.send('match:input', { id, direction: 1000 });
    await waitFor(() => guest.matchNotice.includes('inválido'));
    host.sendInput(0);
    guest.suspend();
    await waitFor(() => host.match.phase === 'waiting');
    const before = host.match.ball;
    await new Promise(resolve => setTimeout(resolve, 120));
    assert.deepEqual(host.match.ball, before);
    guest.resumeConnection();
    await waitFor(() => host.match.phase === 'countdown' && guest.match.phase === 'countdown');
    assert.equal(guest.match.id, id);
    assert.equal(await guest.leave(), true);
    await waitFor(() => host.match === null);
    assert.equal(host.room.playerCount, 1);
    assert.match(host.matchNotice, /abandonado/);
    const replacement = make();
    replacement.begin(await api.joinRoom(host.session.code));
    await waitFor(() => host.room.ready && replacement.room?.ready);
    assert.equal(host.startMatch(), true);
    await waitFor(() => host.match && replacement.match);
    assert.notEqual(host.match.id, id);
    assert.equal(await host.leave(), true);
    await waitFor(() => replacement.state === 'ended');
    assert.equal(replacement.match, null);
});

test('Pausa online: ambos pueden pausar y continuar; recuperación sin reiniciar', { timeout: 20000 }, async t => {
    const { api, make } = await setup(t);
    const host = make();
    host.begin(await api.createRoom());
    await waitFor(() => host.state === 'connected');
    const guest = make();
    guest.begin(await api.joinRoom(host.session.code));
    await waitFor(() => host.room?.ready && guest.room?.ready);
    assert.equal(host.startMatch(), true);
    await waitFor(() => host.match && guest.match);
    const id = host.match.id;
    // Cualquiera puede pausar incluso la cuenta atrás inicial.
    assert.equal(host.requestPause(), true);
    await waitFor(() => host.match.phase === 'paused' && guest.match.phase === 'paused');
    assert.equal(guest.match.pausedBy, 1);
    assert.equal(host.sendInput(1), false);
    const before = host.match;
    const keys = ['tick', 'ball', 'paddles', 'scores', 'portals', 'portalAge'];
    guest.network.send('match:resume', { id, revision: 0 });
    guest.network.send('match:input', { id, direction: -1 });
    await new Promise(resolve => setTimeout(resolve, 120));
    assert.equal(host.match.phase, 'paused');
    for (const key of keys) assert.deepEqual(host.match[key], before[key]);
    // Desconectar durante una pausa manual nunca la cancela.
    host.suspend();
    await waitFor(() => guest.match.phase === 'waiting');
    assert.equal(guest.resumeMatch(), false);
    assert.equal(guest.match.pausedBy, 1);
    host.resumeConnection();
    await waitFor(() => host.match.phase === 'paused' && guest.match.phase === 'paused' && host.state === 'connected');
    assert.equal(guest.match.pausedBy, 1);
    assert.equal(guest.resumeMatch(), true);
    await waitFor(() => host.match.phase === 'countdown' && guest.match.phase === 'countdown');
    assert.equal(host.match.pausedBy, null);
    for (const key of ['ball', 'paddles', 'scores', 'portals', 'portalAge']) {
        assert.deepEqual(host.match[key], before[key]);
    }
    await new Promise(resolve => setTimeout(resolve, 3250));
    await waitFor(() => host.match.phase === 'playing' && guest.match.phase === 'playing');
    assert.equal(guest.sendInput(-1), true);
    await waitFor(() => host.match.paddles[1] < 300);
    assert.equal(guest.requestPause(), true);
    await waitFor(() => host.match.phase === 'paused' && guest.match.phase === 'paused');
    assert.equal(host.match.pausedBy, 2);
    const frozen = host.match;
    await new Promise(resolve => setTimeout(resolve, 120));
    for (const key of keys) assert.deepEqual(guest.match[key], frozen[key]);
    assert.equal(host.resumeMatch(), true);
    await waitFor(() => host.match.phase === 'countdown' && guest.match.phase === 'countdown');
    assert.equal(host.match.id, id);
    assert.equal(host.match.pausedBy, null);
    assert.equal(guest.requestPause(), true);
    await waitFor(() => host.match.phase === 'paused' && guest.match.phase === 'paused');
    // La salida sigue aplicando la política ya validada.
    assert.equal(await host.leave(), true);
    await waitFor(() => guest.state === 'ended');
    assert.equal(guest.match, null);
});

test('Resultado real de servidor y revancha: acuerdo bilateral, votos simultáneos y conservación de sesión', { timeout: 10000 }, async t => {
    const { api, make, matchService } = await setup(t);
    const host = make();
    host.begin(await api.createRoom());
    await waitFor(() => host.state === 'connected');
    const guest = make();
    guest.begin(await api.joinRoom(host.session.code));
    await waitFor(() => host.room?.ready && guest.room?.ready);
    assert(host.startMatch());
    await waitFor(() => host.match && guest.match);
    const code = host.session.code;
    const tokens = [host.session.token, guest.session.token];
    const slots = [host.session.slot, guest.session.slot];
    const first = host.match.id;
    assert.equal(host.requestRematch(), false);

    // Preparamos un último punto solo en el proceso de pruebas, no
    // existe ninguna API pública para cambiar marcador o física.
    const finish = async (slot, losingScore) => {
        const m = matchService.matches.get(code);
        m.phase = 'playing';
        m.scores = slot === 1 ? [9, losingScore] : [losingScore, 9];
        m.pelota.x = slot === 1 ? 811 : -11;
        m.velocidadX = slot === 1 ? 250 : -250;
        await waitFor(() => host.match.phase === 'finished' && guest.match.phase === 'finished');
        assert.equal(host.match.winner, slot);
        assert.equal(guest.match.winner, slot);
        assert.deepEqual(host.match.scores, guest.match.scores);
        assert.deepEqual(host.match.rematchReady, [false, false]);
    };
    await finish(1, 6);
    assert.deepEqual(host.match.scores, [10, 6]);
    assert(host.requestRematch());
    await waitFor(() => guest.match.rematchReady[0]);
    assert.equal(host.requestRematch(), false);
    assert.equal(host.match.id, first);
    assert.equal(guest.match.phase, 'finished');
    guest.network.send('match:rematch', { id: first, slot: 1 });
    await waitFor(() => guest.matchNotice.includes('inválido'));
    assert.equal(host.match.id, first);

    // Desconexión durante la pantalla de resultado invalida la aceptación.
    guest.suspend();
    await waitFor(() => !host.room.ready && !host.match.rematchReady[0]);
    assert.equal(host.requestRematch(), false);
    guest.resumeConnection();
    await waitFor(() => guest.state === 'connected' && guest.room?.ready && host.room?.ready &&
        guest.match?.rematchReady.every(v => !v));
    assert.equal(guest.match.id, first);
    assert.equal(host.match.phase, 'finished');

    // Pulsaciones simultáneas: el servidor crea exactamente una nueva partida.
    assert(host.requestRematch());
    assert(guest.requestRematch());
    await waitFor(() => host.match.id !== first && guest.match.id === host.match.id);
    const second = host.match.id;
    assert.equal(host.match.phase, 'countdown');
    assert.deepEqual(host.match.scores, [0, 0]);
    assert.deepEqual(guest.match.rematchReady, [false, false]);
    assert.equal(host.session.code, code);
    assert.deepEqual([host.session.token, guest.session.token], tokens);
    assert.deepEqual([host.session.slot, guest.session.slot], slots);
    guest.network.send('match:back', { id: first });
    host.network.send('match:rematch', { id: first });
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(host.match.id, second);
    assert.equal(guest.match.id, second);

    await finish(2, 4);
    assert.deepEqual(host.match.scores, [4, 10]);
    assert(guest.requestRematch());
    await waitFor(() => host.match.rematchReady[1]);
    assert(host.returnToLobby());
    await waitFor(() => !host.match && !guest.match);
    assert.equal(host.room.code, code);
    assert.equal(guest.room.ready, true);
    assert(host.startMatch());
    await waitFor(() => host.match && guest.match);
    assert.notEqual(host.match.id, second);
    await finish(1, 2);
    assert(await host.leave());
    await waitFor(() => guest.state === 'ended');
    assert.equal(guest.match, null);
});

test('Chat WebSocket: dos salas, eco confirmado, límites, reconexión y privacidad al cambiar rival', { timeout: 10000 }, async t => {
    const { api, make } = await setup(t);
    const host = make(), guest = make(), other = make(), otherGuest = make();
    host.begin(await api.createRoom());
    other.begin(await api.createRoom());
    await waitFor(() => host.chatReady && other.chatReady);
    assert.equal(host.sendChat('solo', 'solo'), false);
    guest.begin(await api.joinRoom(host.session.code));
    otherGuest.begin(await api.joinRoom(other.session.code));
    await waitFor(() => [host, guest, other, otherGuest].every(l => l.canChat()));
    let ack, error;
    host.addEventListener('chatack', e => { ack = e.detail; });
    host.addEventListener('chaterror', e => { error = e.detail; });
    assert.equal(host.sendChat('  hola jugador 2  ', 'first'), true);
    await waitFor(() => ack === 'first' && guest.chatMessages.length === 1);
    assert.equal(host.chatMessages[0].text, 'hola jugador 2');
    assert.equal(guest.chatMessages[0].slot, 1);
    assert.deepEqual(host.chatMessages, guest.chatMessages);
    other.sendChat('otra sala', 'separate');
    await waitFor(() => otherGuest.chatMessages.length === 1);
    assert.equal(guest.chatMessages.length, 1);
    assert.equal(other.chatMessages.length, 1);
    assert.equal(other.chatMessages[0].text, 'otra sala');
    assert.equal(guest.sendChat('x'.repeat(241), 'too-long'), false);
    host.network.send('chat:send', { text: 'fake', requestId: 'fake', slot: 2 });
    await waitFor(() => error?.requestId === 'fake');
    assert.equal(host.chatMessages.length, 1);
    guest.sendChat('respuesta', 'reply');
    await waitFor(() => host.chatMessages.length === 2);
    guest.suspend();
    await waitFor(() => !host.room.ready);
    assert.equal(host.sendChat('offline', 'offline'), false);
    guest.resumeConnection();
    await waitFor(() => guest.canChat() && host.canChat());
    assert.deepEqual(guest.chatMessages, host.chatMessages);
    // El historial también se restaura en una nueva instancia (recarga).
    const saved = guest.readSaved();
    guest.suspend();
    const refreshed = make();
    refreshed.resume(saved);
    await waitFor(() => refreshed.canChat());
    assert.deepEqual(refreshed.chatMessages, host.chatMessages);
    for (let i = 0; i < 4; i++) host.sendChat('más ' + i, 'more-' + i);
    await waitFor(() => refreshed.chatMessages.length === 6);
    host.sendChat('exceso', 'excess');
    await waitFor(() => error?.requestId === 'excess');
    assert.match(error.message, /Demasiados/);
    await refreshed.leave();
    await waitFor(() => host.room.playerCount === 1 && host.chatMessages.length === 0);
    const replacement = make();
    replacement.begin(await api.joinRoom(host.session.code));
    await waitFor(() => replacement.canChat() && host.canChat());
    assert.equal(replacement.chatMessages.length, 0);
    assert.equal(host.chatMessages.length, 0);
    assert.equal(otherGuest.chatMessages.length, 1);
    await host.leave();
    await waitFor(() => replacement.state === 'ended');
    assert.equal(replacement.chatMessages.length, 0);
});

test('Chat durante la partida: el tráfico de mensajes no cambia la fase ni detiene la simulación', { timeout: 10000 }, async t => {
    const { api, make } = await setup(t);
    const host = make(), guest = make();
    host.begin(await api.createRoom());
    await waitFor(() => host.chatReady);
    guest.begin(await api.joinRoom(host.session.code));
    await waitFor(() => host.canChat() && guest.canChat());
    assert(host.startMatch());
    await waitFor(() => host.match?.phase === 'playing' && guest.match?.phase === 'playing', 5000);
    const tick = host.match.tick;
    assert(guest.sendChat('¡Buena partida!', 'playing-message'));
    await waitFor(() => host.chatMessages.length === 1 && host.match.tick > tick);
    assert.equal(host.match.phase, 'playing');
    assert.equal(guest.match.phase, 'playing');
    assert.equal(host.chatMessages[0].slot, 2);
    assert(host.requestPause());
    await waitFor(() => host.match.phase === 'paused' && guest.match.phase === 'paused');
    assert(host.sendChat('¿Continuamos?', 'pause-message'));
    await waitFor(() => guest.chatMessages.length === 2);
    assert.equal(guest.match.phase, 'paused');
    assert(guest.resumeMatch());
    await waitFor(() => host.match.phase === 'countdown' && guest.match.phase === 'countdown');
    assert.deepEqual(host.chatMessages, guest.chatMessages);
});

test('Alias online: presencia, autor del chat, recarga y cambio de invitado', { timeout: 8000 }, async t => {
    const { api, make } = await setup(t);
    const host = make(), guest = make();
    host.begin(await api.createRoom('Martín'));
    await waitFor(() => host.chatReady);
    guest.begin(await api.joinRoom(host.session.code, 'Lucía'));
    await waitFor(() => host.canChat() && guest.canChat());
    assert.deepEqual(host.room.slots.map(p => p.name), ['Martín','Lucía']);
    assert.equal(guest.preferredName, 'Lucía');
    assert(guest.sendChat('hola', 'a1'));
    await waitFor(() => host.chatMessages.length === 1);
    assert.equal(host.chatMessages[0].name, 'Lucía');
    assert.equal(host.chatMessages[0].slot, 2);
    // El cliente no puede suplantar el alias del anfitrión.
    let error;
    guest.addEventListener('chaterror', e => { error = e.detail; });
    guest.network.send('chat:send', { text: 'fake', requestId: 'spoof', name: 'Martín' });
    await waitFor(() => error?.requestId === 'spoof');
    assert.equal(host.chatMessages.length, 1);
    const saved = guest.readSaved();
    guest.suspend();
    const refreshed = make();
    refreshed.resume(saved);
    await waitFor(() => refreshed.canChat());
    assert.equal(refreshed.preferredName, 'Lucía');
    assert.equal(refreshed.chatMessages[0].name, 'Lucía');
    await refreshed.leave();
    await waitFor(() => host.room.playerCount === 1 && host.chatMessages.length === 0);
    const replacement = make();
    replacement.begin(await api.joinRoom(host.session.code, 'Alex'));
    await waitFor(() => replacement.canChat() && host.canChat());
    assert.equal(host.room.slots[1].name, 'Alex');
    assert.equal(replacement.chatMessages.length, 0);
});


test('Heartbeat del navegador: servidor silencioso sin cierre, recuperación de la misma sesión y limpieza de temporizadores',
    { timeout: 10000 }, async t => {
    const { wss, api, make, roomService, getStats } = await setup(t, new RoomService(),
        { heartbeatIntervalMs: 70, heartbeatTimeoutMs: 250 });
    const lobby = make();
    const session = await api.createRoom();
    lobby.begin(session);
    await waitFor(() => lobby.state === 'connected');
    const first = lobby.network.socket;
    // Sin pong de aplicación, pero la conexión TCP sigue abierta.
    const serverSocket = [...wss.clients][0];
    const handler = serverSocket.listeners('message')[0];
    serverSocket.removeListener('message', handler);
    serverSocket.on('message', (raw, binary) => {
        if (JSON.parse(raw.toString()).type !== 'ping') handler(raw, binary);
    });
    let reconnecting = false;
    lobby.addEventListener('change', () => {
        if (lobby.state === 'reconnecting') reconnecting = true;
    });
    await waitFor(() => reconnecting && lobby.state === 'connected' && lobby.network.socket !== first);
    assert.equal(lobby.session.code, session.room.code);
    assert.equal(lobby.session.token, session.player.token);
    assert.equal(roomService.get(session.room.code).connectedCount, 1);
    await waitFor(() => getStats().connections === 1);
    // El servidor nuevo responde normalmente: no se repite la reconexión.
    const recovered = lobby.network.socket;
    await new Promise(resolve => setTimeout(resolve, 600));
    assert.equal(lobby.state, 'connected');
    assert.equal(lobby.network.socket, recovered);
    assert.equal(await lobby.leave(), true);
    await waitFor(() => getStats().connections === 0);
    assert.equal(lobby.network.heartbeatTimer, null);
    assert.equal(lobby.network.pongTimer, null);
});
