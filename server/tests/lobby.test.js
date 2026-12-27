const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { WebSocket } = require('ws');
const { createRiftServer } = require('../server.js');
const { RoomService } = require('../services/RoomService.js');

async function backendFor(t, roomService = new RoomService()) {
    const backend = createRiftServer({ roomService });
    backend.server.listen(0, '127.0.0.1');
    await once(backend.server, 'listening');
    t.after(async () => {
        for (const socket of backend.wss.clients) socket.terminate();
        await new Promise(resolve => backend.wss.close(resolve));
        await new Promise(resolve => backend.server.close(resolve));
    });
    const base = 'http://127.0.0.1:' + backend.server.address().port;
    return { ...backend, base };
}

async function request(base, path, method = 'GET', token) {
    const response = await fetch(base + path, { method, headers: token ? { Authorization: 'Bearer ' + token } : {} });
    return { status: response.status, data: await response.json() };
}

function openSocket(base) {
    const socket = new WebSocket(base.replace('http:', 'ws:') + '/rift-ws');
    const queue = [];
    socket.on('message', data => queue.push(JSON.parse(data)));
    socket.on('error', () => {});
    return {
        socket, queue,
        async next(predicate) {
            const until = Date.now() + 2000;
            while (Date.now() < until) {
                const index = queue.findIndex(predicate);
                if (index >= 0) return queue.splice(index, 1)[0];
                await new Promise(resolve => setTimeout(resolve, 5));
            }
            throw new Error('Mensaje no recibido');
        },
        send(type, payload = {}) { socket.send(JSON.stringify({ type, payload })); }
    };
}

test('Reservas, credenciales privadas, ocupación y presencia en tiempo real', { timeout: 8000 }, async t => {
    const { base } = await backendFor(t);
    const host = (await request(base, '/api/rooms', 'POST')).data;
    const code = host.room.code;
    assert.match(host.player.token, /^[A-Za-z0-9_-]{43}$/);
    const a = openSocket(base);
    await a.next(m => m.type === 'welcome');
    a.send('room:attach', { code, token: host.player.token });
    const own = (await a.next(m => m.type === 'room:state')).payload;
    assert.equal(own.room.connectedCount, 1);
    assert.equal(own.player.slot, 1);
    assert(!JSON.stringify(own).includes(host.player.token));

    const guest = (await request(base, '/api/rooms/' + code + '/join', 'POST')).data;
    const reserved = (await a.next(m => m.type === 'room:state' && m.payload.room.playerCount === 2)).payload;
    assert.equal(reserved.room.connectedCount, 1);
    assert.equal(reserved.room.ready, false);

    const b = openSocket(base);
    await b.next(m => m.type === 'welcome');
    b.send('room:attach', { code, token: guest.player.token });
    const readyA = (await a.next(m => m.type === 'room:state' && m.payload.room.ready)).payload;
    const readyB = (await b.next(m => m.type === 'room:state')).payload;
    assert.equal(readyB.room.ready, true);
    assert.equal(readyB.player.slot, 2);
    assert(!JSON.stringify(readyA).includes(guest.player.id));
    assert(!JSON.stringify(readyB).includes(host.player.id));
    const publicRoom = (await request(base, '/api/rooms/' + code)).data;
    assert(!JSON.stringify(publicRoom).includes(host.player.token));
    assert(!JSON.stringify(publicRoom).includes(guest.player.id));
    assert.equal((await request(base, '/api/rooms/' + code + '/join', 'POST')).status, 409);

    // Llamadas HTTP y sockets no permiten suplantar otro participante.
    const foreign = (await request(base, '/api/rooms', 'POST')).data;
    const thief = openSocket(base);
    await thief.next(m => m.type === 'welcome');
    thief.send('room:attach', { code, token: foreign.player.token });
    assert.equal((await thief.next(m => m.type === 'room:error')).payload.code, 'INVALID_SESSION');
    assert.equal((await request(base, '/api/rooms/' + code + '/session', 'DELETE', foreign.player.token)).status, 401);
    assert.equal((await request(base, '/api/rooms/' + code + '/session', 'DELETE')).status, 401);

    // El invitado sale: el anfitrión mantiene el código y su pala.
    assert.equal((await request(base, '/api/rooms/' + code + '/session', 'DELETE', guest.player.token)).status, 200);
    const afterLeave = (await a.next(m => m.type === 'room:state' && m.payload.room.playerCount === 1)).payload;
    assert.equal(afterLeave.player.slot, 1);
    assert.equal(afterLeave.room.connectedCount, 1);
    assert.equal(afterLeave.room.ready, false);
    const replacement = (await request(base, '/api/rooms/' + code + '/join', 'POST')).data;
    assert.equal(replacement.player.slot, 2);
    assert.equal((await request(base, '/api/rooms/' + code + '/session', 'DELETE', guest.player.token)).status, 401);
    const c = openSocket(base);
    await c.next(m => m.type === 'welcome');
    c.send('room:attach', { code, token: replacement.player.token });
    await c.next(m => m.type === 'room:state' && m.payload.room.ready);

    // Si sale el anfitrión, el invitado recibe el cierre y no hereda la sala.
    const closed = once(c.socket, 'close');
    assert.equal((await request(base, '/api/rooms/' + code + '/session', 'DELETE', host.player.token)).status, 200);
    assert.equal((await c.next(m => m.type === 'room:ended')).payload.reason, 'HOST_LEFT');
    assert.equal((await closed)[0], 4003);
    assert.equal((await request(base, '/api/rooms/' + code)).status, 404);
    assert.equal((await request(base, '/api/rooms/' + code + '/join', 'POST')).status, 404);
    assert.equal((await request(base, '/api/rooms/' + code + '/session', 'DELETE', replacement.player.token)).status, 404);
});

test('El socket nuevo sustituye al anterior sin liberar la plaza de la sesión', { timeout: 8000 }, async t => {
    const { base, roomService } = await backendFor(t);
    const session = (await request(base, '/api/rooms', 'POST')).data;
    const credentials = { code: session.room.code, token: session.player.token };
    const a = openSocket(base);
    await a.next(m => m.type === 'welcome');
    a.send('room:attach', credentials);
    await a.next(m => m.type === 'room:state');
    const b = openSocket(base);
    await b.next(m => m.type === 'welcome');
    const closed = once(a.socket, 'close');
    b.send('room:attach', credentials);
    assert.equal((await a.next(m => m.type === 'room:ended')).payload.reason, 'SESSION_REPLACED');
    assert.equal((await closed)[0], 4001);
    assert.equal((await b.next(m => m.type === 'room:state')).payload.player.id, session.player.id);
    assert.equal(roomService.get(credentials.code).connectedCount, 1);
});

test('Caducidad de reservas y margen de reconexión: sin cambiar la pala', () => {
    let now = 1000;
    const service = new RoomService({ now: () => now, ttlMs: 1000, graceMs: 30, reservationMs: 30 });
    const host = service.create();
    const code = host.room.code;
    service.attach(code, host.player.token, 'host');
    const guest = service.join(code);
    service.attach(code, guest.player.token, 'guest');
    service.detach(code, guest.player.id, 'guest');
    assert.equal(service.get(code).playerCount, 2);
    assert.equal(service.get(code).connectedCount, 1);
    assert.throws(() => service.join(code), { code: 'ROOM_FULL' });
    now += 29;
    assert.equal(service.attach(code, guest.player.token, 'guest-new').player.id, guest.player.id);
    service.detach(code, guest.player.id, 'guest');
    assert.equal(service.get(code).connectedCount, 2);
    service.detach(code, guest.player.id, 'guest-new');
    now += 30;
    service.removeExpired();
    assert.equal(service.get(code).playerCount, 1);
    assert.throws(() => service.attach(code, guest.player.token, 'expired'), { code: 'INVALID_SESSION' });
    const pending = service.join(code);
    assert.equal(pending.player.slot, 2);
    now += 30;
    service.removeExpired();
    assert.equal(service.get(code).playerCount, 1);
    assert.throws(() => service.attach(code, pending.player.token, 'late'), { code: 'INVALID_SESSION' });
});

test('Caducidad de una sala conectada notifica a los sockets y elimina credenciales', () => {
    let now = 0;
    const service = new RoomService({ now: () => now, ttlMs: 100 });
    const host = service.create();
    service.attach(host.room.code, host.player.token, 'a');
    const revocations = [];
    service.on('revoked', data => revocations.push(data));
    now = 100;
    service.removeExpired();
    assert.deepEqual(revocations, [{ connectionId: 'a', reason: 'ROOM_EXPIRED' }]);
    assert.throws(() => service.get(host.room.code), { code: 'ROOM_NOT_FOUND' });
});


test('Desconexión del anfitrión: conserva la sala durante el margen y la cierra al vencer', () => {
    let now = 1000;
    const service = new RoomService({ now: () => now, ttlMs: 1000, graceMs: 30 });
    const host = service.create();
    const code = host.room.code;
    service.attach(code, host.player.token, 'host');
    const guest = service.join(code);
    service.attach(code, guest.player.token, 'guest');
    const revocations = [];
    service.on('revoked', info => revocations.push(info));
    service.detach(code, host.player.id, 'host');
    now += 29;
    assert.equal(service.get(code).playerCount, 2);
    assert.equal(service.get(code).connectedCount, 1);
    assert.equal(service.attach(code, host.player.token, 'host-new').player.slot, 1);
    assert.equal(service.get(code).ready, true);
    assert.deepEqual(revocations, []);
    service.detach(code, host.player.id, 'host-new');
    now += 30;
    service.removeExpired();
    assert.deepEqual(revocations, [{ connectionId: 'guest', reason: 'HOST_TIMEOUT' }]);
    assert.throws(() => service.get(code), { code: 'ROOM_NOT_FOUND' });
    assert.throws(() => service.join(code), { code: 'ROOM_NOT_FOUND' });
    assert.throws(() => service.attach(code, guest.player.token, 'guest-new'), { code: 'ROOM_NOT_FOUND' });
});

test('Si el creador no llega a conectarse, su reserva caducada también cierra la sala', () => {
    let now = 0;
    const service = new RoomService({ now: () => now, reservationMs: 30 });
    const host = service.create();
    const code = host.room.code;
    const guest = service.join(code);
    service.attach(code, guest.player.token, 'guest');
    const revocations = [];
    service.on('revoked', info => revocations.push(info));
    now = 30;
    service.removeExpired();
    assert.deepEqual(revocations, [{ connectionId: 'guest', reason: 'HOST_TIMEOUT' }]);
    assert.throws(() => service.get(code), { code: 'ROOM_NOT_FOUND' });
});
