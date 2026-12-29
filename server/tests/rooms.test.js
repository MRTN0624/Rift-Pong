const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { once } = require('node:events');
const { WebSocket } = require('ws');
const { createRiftServer } = require('../server.js');
const { RoomService } = require('../services/RoomService.js');

const backend = createRiftServer();
let baseURL;

before(async () => {
    backend.server.listen(0, '127.0.0.1');
    await once(backend.server, 'listening');
    baseURL = 'http://127.0.0.1:' + backend.server.address().port;
});

after(async () => {
    for (const socket of backend.wss.clients) socket.terminate();
    await new Promise(resolve => backend.wss.close(resolve));
    await new Promise(resolve => backend.server.close(resolve));
});

async function request(path, options) {
    const response = await fetch(baseURL + path, options);
    const body = await response.json();
    return { status: response.status, headers: response.headers, body };
}

function post(path, body) {
    const options = { method: 'POST' };
    if (body !== undefined) {
        options.headers = { 'Content-Type': 'application/json' };
        options.body = JSON.stringify(body);
    }
    return request(path, options);
}

async function createRoom() {
    const result = await post('/api/rooms');
    assert.equal(result.status, 201);
    return result.body;
}

test('GET /api/health responde 200 y no se almacena en caché', async () => {
    const result = await request('/api/health');
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { status: 'ok', service: 'rift-pong' });
    assert.equal(result.headers.get('cache-control'), 'no-store');
});

test('POST /api/rooms crea una sala con un único jugador y Location', async () => {
    const result = await post('/api/rooms', {});
    assert.equal(result.status, 201);
    const { room, player } = result.body;
    assert.match(room.code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal(room.playerCount, 1);
    assert.equal(room.maxPlayers, 2);
    assert.equal(room.status, 'waiting');
    assert.equal(player.slot, 1);
    assert.match(player.id, /^[0-9a-f-]{36}$/);
    assert.equal(result.headers.get('location'), '/api/rooms/' + room.code);
    assert.ok(Date.parse(room.expiresAt) > Date.parse(room.createdAt));
});

test('GET /api/rooms/:code consulta sin exponer IDs de jugadores', async () => {
    const { room, player } = await createRoom();
    const result = await request('/api/rooms/' + room.code.toLowerCase());
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { room });
    assert.equal(JSON.stringify(result.body).includes(player.id), false);
});

test('POST /join incorpora al segundo jugador; rechaza al tercero', async () => {
    const host = await createRoom();
    const path = '/api/rooms/' + host.room.code + '/join';
    const guest = await post(path);
    assert.equal(guest.status, 200);
    assert.equal(guest.body.player.slot, 2);
    assert.notEqual(guest.body.player.id, host.player.id);
    assert.equal(guest.body.room.playerCount, 2);
    assert.equal(guest.body.room.status, 'full');

    const third = await post(path);
    assert.equal(third.status, 409);
    assert.equal(third.body.error.code, 'ROOM_FULL');
});

test('Varias salas son independientes y sus códigos activos son únicos', async () => {
    const rooms = await Promise.all(Array.from({ length: 10 }, createRoom));
    assert.equal(new Set(rooms.map(x => x.room.code)).size, 10);
    const joined = await post('/api/rooms/' + rooms[0].room.code + '/join');
    assert.equal(joined.body.room.status, 'full');
    for (const item of rooms.slice(1)) {
        const result = await request('/api/rooms/' + item.room.code);
        assert.equal(result.body.room.playerCount, 1);
    }
});

test('Dos peticiones simultáneas no pueden ocupar la última plaza', async () => {
    const { room } = await createRoom();
    const path = '/api/rooms/' + room.code + '/join';
    const results = await Promise.all([post(path), post(path)]);
    assert.deepEqual(results.map(x => x.status).sort(), [200, 409]);
});

test('Devuelve 400 para un código inválido y 404 para sala inexistente', async () => {
    const invalid = await request('/api/rooms/abc');
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error.code, 'INVALID_CODE');
    const missingCode = 'ZZZZZZ';
    backend.roomService.rooms.delete(missingCode);
    const missing = await request('/api/rooms/' + missingCode);
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, 'ROOM_NOT_FOUND');
    assert.equal((await post('/api/rooms/' + missingCode + '/join')).status, 404);
});

test('Rechaza JSON mal formado, campos inesperados y tipos no admitidos', async () => {
    const malformed = await request('/api/rooms', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{'
    });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, 'INVALID_REQUEST');
    assert.equal((await post('/api/rooms', { unexpected: 'No admitido' })).status, 400);
    assert.equal((await post('/api/rooms', [])).status, 400);
    const text = await request('/api/rooms', {
        method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'texto'
    });
    assert.equal(text.status, 415);
});

test('Limita el tamaño de las peticiones y devuelve errores JSON', async () => {
    const result = await post('/api/rooms', { data: 'x'.repeat(5000) });
    assert.equal(result.status, 413);
    assert.equal(result.body.error.code, 'BODY_TOO_LARGE');
    const missing = await request('/api/does-not-exist');
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, 'NOT_FOUND');
});

test('RoomService elimina salas caducadas y libera capacidad', () => {
    let now = 1000;
    const service = new RoomService({ ttlMs: 100, maxRooms: 1, now: () => now });
    const first = service.create();
    assert.throws(() => service.create(), { code: 'ROOM_LIMIT' });
    now += 100;
    assert.throws(() => service.get(first.room.code), { code: 'ROOM_NOT_FOUND' });
    assert.equal(service.rooms.size, 0);
    assert.equal(service.create().room.playerCount, 1);
});

test('WebSocket conserva welcome, ping/pong y el rechazo de mensajes inválidos', { timeout: 5000 }, async () => {
    const url = baseURL.replace('http:', 'ws:') + '/rift-ws';
    const a = new WebSocket(url);
    const b = new WebSocket(url);
    try {
        const nextMessage = socket => once(socket, 'message')
            .then(([raw]) => JSON.parse(raw.toString()));
        const [welcomeA, welcomeB] = await Promise.all([nextMessage(a), nextMessage(b)]);
        assert.equal(welcomeA.type, 'welcome');
        assert.equal(welcomeB.type, 'welcome');
        assert.notEqual(welcomeA.payload.id, welcomeB.payload.id);

        let pending = nextMessage(a);
        a.send(JSON.stringify({ type: 'ping', payload: {} }));
        assert.deepEqual(await pending, { type: 'pong', payload: {} });

        // HTTP permanece operativo con dos sockets abiertos.
        assert.equal((await request('/api/health')).status, 200);
        pending = nextMessage(b);
        b.send('JSON inválido');
        assert.equal((await pending).type, 'error');
    } finally {
        const closedA = once(a, 'close');
        const closedB = once(b, 'close');
        a.close();
        b.close();
        await Promise.all([closedA, closedB]);
    }
});

test('Alias online opcionales: validados, visibles por sala y sin credenciales públicas', async () => {
    for (const name of ['', ' ', null, 42, '<script>', 'x'.repeat(17), 'A\nB', '...']) {
        const bad = await post('/api/rooms', { name });
        assert.equal(bad.status, 400);
        assert.equal(bad.body.error.code, 'INVALID_NAME');
    }
    const host = (await post('/api/rooms', { name: '  Martín  ' })).body;
    assert.equal(host.room.slots[0].name, 'Martín');
    const path = '/api/rooms/' + host.room.code + '/join';
    const invalid = await post(path, { name: 'A\tB' });
    assert.equal(invalid.status, 400);
    const guest = (await post(path, { name: 'Luci_2' })).body;
    const room = (await request('/api/rooms/' + host.room.code)).body.room;
    assert.deepEqual(room.slots.map(p => p.name), ['Martín', 'Luci_2']);
    assert(!JSON.stringify(room).includes(host.player.token));
    assert(!JSON.stringify(room).includes(guest.player.id));
    const anonymous = (await post('/api/rooms')).body;
    assert.equal(anonymous.room.slots[0].name, 'Jugador 1');
    const anonymousGuest = (await post('/api/rooms/' + anonymous.room.code + '/join')).body;
    assert.equal(anonymousGuest.room.slots[1].name, 'Jugador 2');
});
