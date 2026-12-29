const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { performance, monitorEventLoopDelay } = require('node:perf_hooks');
const { WebSocket } = require('ws');
const { createRiftServer } = require('../server.js');
const { RoomService } = require('../services/RoomService.js');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const requestedRooms = Number(process.env.RIFT_LOAD_ROOMS || 20);
assert(Number.isInteger(requestedRooms) && requestedRooms >= 2 && requestedRooms <= 100,
    'RIFT_LOAD_ROOMS debe ser un entero entre 2 y 100.');

async function waitFor(predicate, label, timeout = 6000) {
    const limit = performance.now() + timeout;
    while (!predicate()) {
        if (performance.now() >= limit) throw new Error('Tiempo agotado: ' + label);
        await sleep(10);
    }
}

async function setup(t, options = {}) {
    const backend = createRiftServer(options);
    backend.server.listen(0, '127.0.0.1');
    await once(backend.server, 'listening');
    const base = 'http://127.0.0.1:' + backend.server.address().port;
    const peers = [];
    t.after(async () => {
        for (const peer of peers) peer.ws.terminate();
        for (const socket of backend.wss.clients) socket.terminate();
        await new Promise(resolve => backend.wss.close(resolve));
        await new Promise(resolve => backend.server.close(resolve));
    });

    async function request(path, method = 'GET', token) {
        const response = await fetch(base + path, { method,
            headers: token ? { Authorization: 'Bearer ' + token } : {} });
        return { status: response.status, data: await response.json() };
    }

    async function open(session, options = {}) {
        const ws = new WebSocket(base.replace('http:', 'ws:') + '/rift-ws', options);
        const messages = [];
        let pingReply = null;
        const peer = {
            ws, messages,
            latest(type) { return messages.findLast(m => m.type === type)?.payload; },
            send(type, payload = {}) { ws.send(JSON.stringify({ type, payload })); },
            ping() {
                assert.equal(pingReply, null);
                return new Promise((resolve, reject) => {
                    const start = performance.now();
                    const timer = setTimeout(() => {
                        pingReply = null;
                        reject(new Error('Ping sin respuesta'));
                    }, 5000);
                    pingReply = () => {
                        clearTimeout(timer);
                        pingReply = null;
                        resolve(performance.now() - start);
                    };
                    peer.send('ping');
                });
            }
        };
        peers.push(peer);
        ws.on('error', () => {});
        ws.on('message', data => {
            const message = JSON.parse(data);
            messages.push(message);
            if (message.type === 'pong' && pingReply) pingReply();
        });
        await waitFor(() => peer.latest('welcome'), 'welcome');
        if (session) {
            peer.send('room:attach', { code: session.room.code, token: session.player.token });
            await waitFor(() => peer.latest('room:state') && peer.latest('chat:history'), 'vinculación');
        }
        return peer;
    }

    return { ...backend, request, open };
}

test('Concurrencia: salas, reservas, partidas, chat, reconexión y limpieza bajo tráfico simultáneo',
    { timeout: 60000 }, async t => {
    const { request, open, getStats, roomService, matchService } = await setup(t);
    const count = requestedRooms;
    const initial = await Promise.all(Array.from({ length: count }, () => request('/api/rooms', 'POST')));
    assert(initial.every(r => r.status === 201));
    const rooms = initial.map(r => ({ host: r.data, code: r.data.room.code }));
    assert.equal(new Set(rooms.map(r => r.code)).size, count);
    await Promise.all(rooms.map(async r => {
        const path = '/api/rooms/' + r.code + '/join';
        const contenders = await Promise.all([request(path, 'POST'), request(path, 'POST')]);
        assert.deepEqual(contenders.map(x => x.status).sort(), [200, 409]);
        assert.equal(contenders.find(x => x.status === 409).data.error.code, 'ROOM_FULL');
        r.guest = contenders.find(x => x.status === 200).data;
        [r.a, r.b] = await Promise.all([open(r.host), open(r.guest)]);
    }));
    await waitFor(() => rooms.every(r => r.a.latest('room:state').room.ready &&
        r.b.latest('room:state').room.ready), 'presencia simultánea');
    assert.deepEqual(getStats(), { rooms: count, connections: 2 * count, matches: 0, chats: 0 });

    // Una solicitud de inicio por sala; el servidor crea una partida independiente.
    for (const r of rooms) {
        r.a.send('match:start');
        r.a.send('chat:send', { text: 'Host ' + r.code, requestId: 'host' });
        r.b.send('chat:send', { text: 'Guest ' + r.code, requestId: 'guest' });
    }
    await waitFor(() => rooms.every(r => [r.a, r.b].every(p =>
        p.latest('match:state')?.phase === 'playing' &&
        p.messages.filter(m => m.type === 'chat:message').length === 2 &&
        p.latest('chat:ack'))), 'partidas y chat', 12000);
    assert.deepEqual(getStats(), { rooms: count, connections: 2 * count, matches: count, chats: count });
    for (const r of rooms) {
        r.id = r.a.latest('match:state').id;
        assert.equal(r.b.latest('match:state').id, r.id);
    }
    assert.equal(new Set(rooms.map(r => r.id)).size, count);

    // Movimiento y pings en paralelo mientras el servidor genera snapshots.
    const lag = monitorEventLoopDelay({ resolution: 20 });
    lag.enable();
    const latencies = [];
    const peers = rooms.flatMap(r => [r.a, r.b]);
    const baseline = peers.map(p => p.messages.filter(m => m.type === 'match:state').length);
    const start = performance.now();
    try {
        for (let round = 0; round < 15; round++) {
            for (const r of rooms) {
                r.a.send('match:input', { id: r.id, direction: -1 });
                r.b.send('match:input', { id: r.id, direction: 1 });
            }
            if (round % 3 === 0) latencies.push(...await Promise.all(peers.map(p => p.ping())));
            await sleep(100);
        }
    } finally { lag.disable(); }
    const duration = (performance.now() - start) / 1000;
    const received = peers.map((p, i) => p.messages.filter(m => m.type === 'match:state').length - baseline[i]);
    assert(received.every(n => n >= 10), 'Todos los clientes deben recibir estados durante la carga');
    for (const r of rooms) {
        const match = matchService.matches.get(r.code);
        assert(match.pala.y < 300 && match.pala2.y > 300, 'Cada partida aplica sus entradas');
    }
    const sorted = latencies.sort((a, b) => a - b);
    t.diagnostic('Carga local: ' + count + ' salas, ' + peers.length + ' clientes, ' +
        sorted.length + ' pings; RTT p95=' + sorted[Math.ceil(sorted.length * .95) - 1].toFixed(2) +
        ' ms; snapshots por cliente/s (media)=' +
        (received.reduce((a, b) => a + b, 0) / peers.length / duration).toFixed(1) +
        '; retardo event loop p95=' + (lag.percentile(95) / 1e6).toFixed(2) + ' ms.');

    // Caídas simultáneas de la mitad de los invitados, sin afectar a otras salas.
    const dropped = rooms.filter((_, i) => i % 2 === 0);
    const unaffected = rooms.filter((_, i) => i % 2 !== 0);
    for (const r of dropped) r.b.ws.terminate();
    await waitFor(() => dropped.every(r => r.a.latest('room:state').room.connectedCount === 1 &&
        r.a.latest('match:state').phase === 'waiting'), 'congelación individual');
    assert.equal(getStats().connections, 2 * count - dropped.length);
    assert(unaffected.every(r => matchService.matches.get(r.code).phase === 'playing'));
    const ticks = unaffected.map(r => matchService.matches.get(r.code).tick);
    await waitFor(() => unaffected.every((r, i) => matchService.matches.get(r.code).tick > ticks[i]),
        'las otras salas siguen jugando');

    for (const r of dropped) r.previous = r.a.latest('match:state');
    await Promise.all(dropped.map(async r => { r.b = await open(r.guest); }));
    await waitFor(() => dropped.every(r => r.a.latest('room:state').room.ready && r.b.latest('match:state')),
        'reconexión múltiple');
    for (const r of dropped) {
        const snapshot = r.b.messages.find(m => m.type === 'match:state').payload;
        assert.equal(snapshot.id, r.id);
        assert.deepEqual(snapshot.scores, r.previous.scores);
        assert.deepEqual(snapshot.ball, r.previous.ball);
        assert.equal(r.b.latest('chat:history').messages.length, 2);
    }
    assert.deepEqual(getStats(), { rooms: count, connections: 2 * count, matches: count, chats: count });

    // Comprobar todas las emisiones registradas, incluso las posteriores a la reconexión.
    for (const r of rooms) {
        for (const peer of [r.a, r.b]) {
            for (const m of peer.messages) {
                if (m.type === 'match:state') {
                    assert.equal(m.payload.code, r.code);
                    assert.equal(m.payload.id, r.id);
                }
                if (m.type === 'room:state') assert.equal(m.payload.room.code, r.code);
                if (m.type === 'chat:history' || m.type === 'chat:message') {
                    assert.equal(m.payload.code, r.code);
                    const entries = m.type === 'chat:history' ? m.payload.messages : [m.payload.message];
                    for (const entry of entries) assert(entry.text.endsWith(r.code));
                }
            }
        }
        assert.equal(roomService.get(r.code).connectedCount, 2);
    }
    // También se conservan los registros de los sockets originales desconectados.
    for (const peer of peers) {
        const own = peer.messages.find(m => m.type === 'room:state').payload.room.code;
        assert(peer.messages.filter(m => m.type === 'match:state').every(m => m.payload.code === own));
        assert(peer.messages.filter(m => m.type === 'chat:message').every(m => m.payload.code === own));
    }

    // Abandono simultáneo de invitados: sus hosts conservan las salas.
    const departed = await Promise.all(dropped.map(r =>
        request('/api/rooms/' + r.code + '/session', 'DELETE', r.guest.player.token)));
    assert(departed.every(r => r.status === 200));
    await waitFor(() => dropped.every(r => r.a.latest('room:state').room.playerCount === 1 &&
        r.a.latest('match:ended')?.reason === 'PLAYER_LEFT'), 'liberación de invitados');
    await waitFor(() => getStats().connections === 2 * count - dropped.length, 'cierre de invitados');
    assert.deepEqual(getStats(), { rooms: count, connections: 2 * count - dropped.length,
        matches: unaffected.length, chats: unaffected.length });

    const closed = await Promise.all(rooms.map(r =>
        request('/api/rooms/' + r.code + '/session', 'DELETE', r.host.player.token)));
    assert(closed.every(r => r.status === 200));
    await waitFor(() => getStats().connections === 0, 'cierre de todos los sockets');
    assert.deepEqual(getStats(), { rooms: 0, connections: 0, matches: 0, chats: 0 });
    assert.equal((await request('/api/rooms/' + rooms[0].code)).status, 404);
    assert.equal((await request('/api/health')).status, 200);
});

test('Heartbeat: elimina socket sin pong, conserva la reserva y cierra la sala al vencer el margen',
    { timeout: 12000 }, async t => {
    let now = 1000;
    const service = new RoomService({ now: () => now, graceMs: 30 });
    const { request, open, getStats } = await setup(t, {
        roomService: service, socketOptions: { heartbeatMs: 300, cleanupMs: 30 }
    });
    const host = (await request('/api/rooms', 'POST')).data;
    const guest = (await request('/api/rooms/' + host.room.code + '/join', 'POST')).data;
    const [a, b] = await Promise.all([open(host, { autoPong: false }), open(guest)]);
    await waitFor(() => b.latest('room:state').room.ready, 'sala lista');
    a.send('match:start');
    a.send('chat:send', { text: 'historial', requestId: 'host' });
    await waitFor(() => getStats().matches === 1 && getStats().chats === 1, 'actividad');
    await waitFor(() => a.ws.readyState === WebSocket.CLOSED && getStats().connections === 1 &&
        b.latest('match:state')?.phase === 'waiting', 'heartbeat y pausa automática');
    assert.equal(service.get(host.room.code).playerCount, 2);
    now += 30;
    await waitFor(() => b.latest('room:ended')?.reason === 'HOST_TIMEOUT' &&
        getStats().connections === 0, 'caducidad del anfitrión');
    assert.deepEqual(getStats(), { rooms: 0, connections: 0, matches: 0, chats: 0 });
});

test('Socket sin vincular que responde al heartbeat no permanece indefinidamente',
    { timeout: 8000 }, async t => {
    const { open, getStats } = await setup(t, {
        socketOptions: { heartbeatMs: 100, unattachedTimeoutMs: 600 }
    });
    const peer = await open();
    assert.equal(getStats().connections, 1);
    await peer.ping(); // El diagnóstico sigue admitido antes de vincular.
    await waitFor(() => peer.ws.readyState === WebSocket.CLOSED && getStats().connections === 0,
        'caducidad de conexión no vinculada');
    assert.deepEqual(getStats(), { rooms: 0, connections: 0, matches: 0, chats: 0 });
});

test('Una consulta o entrada de partida solo verifica la sala solicitada; limpieza global sigue activa', () => {
    let now = 0;
    const service = new RoomService({ now: () => now, reservationMs: 100 });
    const old = service.create();
    now = 50;
    const active = service.create();
    service.attach(active.room.code, active.player.token, 'active');
    now = 100;
    const checked = [];
    const original = service.expireRoom.bind(service);
    service.expireRoom = (room, time) => { checked.push(room.code); return original(room, time); };
    assert.deepEqual(service.connectionIds(active.room.code), ['active']);
    assert.equal(service.get(active.room.code).connectedCount, 1);
    assert.deepEqual(checked, [active.room.code]);
    assert(service.rooms.has(old.room.code));
    service.removeExpired();
    assert(!service.rooms.has(old.room.code));
    assert(service.rooms.has(active.room.code));
});

test('Varias recargas simultáneas de la misma sesión: queda una conexión y no una plaza adicional',
    { timeout: 10000 }, async t => {
    const { request, open, getStats, roomService } = await setup(t);
    const host = (await request('/api/rooms', 'POST')).data;
    const code = host.room.code;
    const sockets = await Promise.all(Array.from({ length: 6 }, () => open()));
    for (const peer of sockets) peer.send('room:attach', { code, token: host.player.token });
    await waitFor(() => getStats().connections === 1 &&
        sockets.filter(p => p.latest('room:ended')?.reason === 'SESSION_REPLACED').length === 5,
        'reemplazos simultáneos');
    const survivor = sockets.find(p => p.ws.readyState === WebSocket.OPEN);
    assert(survivor);
    assert.equal(survivor.latest('room:state').player.id, host.player.id);
    assert.equal(roomService.get(code).playerCount, 1);
    assert.equal(roomService.get(code).connectedCount, 1);
    await survivor.ping();
    assert.equal((await request('/api/rooms/' + code + '/session', 'DELETE', host.player.token)).status, 200);
    await waitFor(() => getStats().connections === 0, 'cierre de sesión reemplazada');
    assert.deepEqual(getStats(), { rooms: 0, connections: 0, matches: 0, chats: 0 });
});

test('El límite de salas se respeta con peticiones concurrentes y se recupera tras caducar',
    { timeout: 10000 }, async t => {
    let now = 0;
    const service = new RoomService({ maxRooms: 5, now: () => now, reservationMs: 100 });
    const { request, getStats } = await setup(t, {
        roomService: service, socketOptions: { cleanupMs: 30 }
    });
    const results = await Promise.all(Array.from({ length: 12 }, () => request('/api/rooms', 'POST')));
    assert.equal(results.filter(r => r.status === 201).length, 5);
    assert.equal(results.filter(r => r.status === 503 && r.data.error.code === 'ROOM_LIMIT').length, 7);
    assert.equal(getStats().rooms, 5);
    now = 100;
    await waitFor(() => getStats().rooms === 0, 'caducidad y recuperación de capacidad');
    assert.equal((await request('/api/rooms', 'POST')).status, 201);
});
