const assert = require('node:assert/strict');
const { test } = require('node:test');
const { RiftMatch, STEP_MS } = require('../services/RiftMatch.js');
const { MatchService } = require('../services/MatchService.js');
const { RoomService } = require('../services/RoomService.js');

const step = (m, count, now = 0) => {
    for (let i = 0; i < count; i++) m.step(STEP_MS, now + i * STEP_MS);
};

test('Cuenta atrás, movimiento independiente, límites y caducidad de entrada', () => {
    const m = new RiftMatch('AAAAAA', { random: () => 0.5 });
    step(m, 179);
    assert.equal(m.phase, 'countdown');
    assert.equal(m.pelota.x, 400);
    step(m, 1);
    assert.equal(m.phase, 'playing');
    m.setInput(1, -1, 0);
    step(m, 10);
    assert.equal(m.pala.y, 250);
    assert.equal(m.pala2.y, 300);
    m.step(STEP_MS, 1000);
    assert.equal(m.pala.y, 250);
    m.pala.y = 51;
    m.setInput(1, -1, 1000);
    m.step(STEP_MS, 1000);
    assert.equal(m.pala.y, 50);
    m.pala2.y = 549;
    m.setInput(2, 1, 1000);
    m.step(STEP_MS, 1000);
    assert.equal(m.pala2.y, 550);
});

test('Choques, puntos y victoria calculados por servidor', () => {
    const m = new RiftMatch('AAAAAA', { random: () => 0.5 });
    m.phase = 'playing';
    m.pelota.x = 63; m.pelota.y = 300; m.velocidadX = -250; m.velocidadY = 0;
    step(m, 1);
    assert(m.velocidadX > 0);
    assert.equal(m.ultimoJugador, 1);
    assert(m.takeEvents().some(e => e.type === 'paddle' && e.slot === 1));
    m.pelota.y = 11; m.velocidadY = -180;
    step(m, 1);
    assert(m.velocidadY > 0);
    assert(m.takeEvents().some(e => e.type === 'wall'));
    for (let i = 0; i < 10; i++) {
        m.pelota.x = 811;
        step(m, 1);
        assert.equal(m.scores[0], i + 1);
        if (i < 9) assert.equal(m.pelota.x, 400);
    }
    assert.equal(m.phase, 'finished');
    assert.equal(m.winner, 1);
    assert.equal(m.step(STEP_MS, 2000), false);
});

test('Portales: aparición, propietario, teletransporte y cierre', () => {
    const m = new RiftMatch('AAAAAA', { random: () => 0.3 });
    m.phase = 'playing';
    m.updatePortals(10000);
    assert.equal(m.portales.length, 2);
    const [a, b] = m.portales;
    m.pelota.x = a.x; m.pelota.y = a.y; m.velocidadX = 250;
    m.ultimoJugador = 2;
    m.updatePortals(16);
    assert.equal(m.portales.length, 2);
    m.ultimoJugador = 1;
    m.updatePortals(16);
    assert.equal(m.portales.length, 0);
    assert.deepEqual([m.pelota.x, m.pelota.y], [b.x + 48, b.y]);
    assert.equal(m.ballVersion, 1);
    assert(m.takeEvents().some(e => e.type === 'teleport'));
    m.updatePortals(10000);
    m.ultimoJugador = null;
    m.updatePortals(8000);
    assert.equal(m.portales.length, 0);
    assert(m.takeEvents().some(e => e.type === 'portalClose'));
});

test('Pérdida temporal congela la partida y exige otra cuenta atrás', () => {
    const m = new RiftMatch('AAAAAA');
    m.phase = 'playing';
    m.setInput(1, -1, 0);
    step(m, 3);
    const before = m.snapshot();
    m.setPresence(false);
    step(m, 180);
    const after = m.snapshot();
    assert.equal(after.phase, 'waiting');
    assert.deepEqual(after.ball, before.ball);
    assert.deepEqual(after.paddles, before.paddles);
    m.setPresence(true);
    assert.equal(m.phase, 'countdown');
    step(m, 180);
    assert.equal(m.phase, 'playing');
    step(m, 1);
    assert.deepEqual(m.snapshot().paddles, before.paddles);
});

test('Solo el host inicia; aislamiento de salas, autorización y cierre', t => {
    let now = 0;
    const rooms = new RoomService();
    const messages = [];
    const service = new MatchService(rooms, { now: () => now, broadcast: (...args) => messages.push(args) });
    t.after(() => service.close());
    const make = prefix => {
        const a = rooms.create();
        const code = a.room.code;
        const host = { code, playerId: a.player.id };
        rooms.attach(code, a.player.token, prefix + '1');
        assert.throws(() => service.start(host, prefix+'1'), { code: 'NOT_READY' });
        const b = rooms.join(code);
        rooms.attach(code, b.player.token, prefix+'2');
        const guest = { code, playerId: b.player.id };
        assert.throws(() => service.start(guest, prefix+'2'), { code: 'HOST_ONLY' });
        service.start(host, prefix+'1');
        return { a, b, host, guest, code, match: service.matches.get(code) };
    };
    const x = make('a'), y = make('b');
    assert.notEqual(x.match.id, y.match.id);
    assert.throws(() => service.start(x.host, 'a1'), { code: 'MATCH_EXISTS' });
    assert.throws(() => service.input(x.guest, 'a1', x.match.id, -1), { code: 'NOT_IN_ROOM' });
    assert.throws(() => service.input(x.host, 'a1', x.match.id, 1000), { code: 'INVALID_INPUT' });
    x.match.phase = y.match.phase = 'playing';
    service.input(x.host, 'a1', y.match.id, 1);
    assert.equal(x.match.inputs[0].direction, 0);
    service.input(x.guest, 'a2', x.match.id, -1);
    now += 20; service.tick();
    assert.equal(x.match.pala2.y, 295);
    assert.equal(y.match.pala2.y, 300);
    x.match.phase = 'finished';
    service.back(x.guest, 'a2', x.match.id);
    assert(!service.matches.has(x.code));
    assert(service.matches.has(y.code));
    rooms.leave(y.code, y.a.player.token);
    assert(!service.matches.has(y.code));
});

test('Pausa manual congela todos los estados, incluso portales y entradas', () => {
    const m = new RiftMatch('AAAAAA', { random: () => 0.3 });
    step(m, 180);
    m.openPortals();
    m.setInput(1, -1, 0);
    m.setInput(2, 1, 0);
    step(m, 10);
    const before = m.snapshot();
    const life = m.portalLife;
    const velocity = [m.velocidadX, m.velocidadY];
    const delay = m.portalDelay;
    assert.equal(m.pause(2, 0), true);
    assert.equal(m.phase, 'paused');
    assert.equal(m.pausedBy, 2);
    assert.equal(m.pauseRevision, 1);
    assert.equal(m.pause(1, 0), false);
    assert.equal(m.resume(0), false);
    assert.equal(m.setInput(1, 1, 200), false);
    step(m, 600, 200);
    const after = m.snapshot();
    for (const key of ['tick', 'ball', 'paddles', 'scores', 'portals', 'portalAge']) {
        assert.deepEqual(after[key], before[key]);
    }
    assert.equal(m.portalLife, life);
    assert.equal(m.portalDelay, delay);
    assert.deepEqual([m.velocidadX, m.velocidadY], velocity);
    assert.equal(m.resume(1), true);
    assert.equal(m.pauseRevision, 2);
    assert.equal(m.pausedBy, null);
    assert.equal(m.countdown, 3000);
    assert.equal(m.resume(1), false);
    step(m, 179, 11000);
    assert.equal(m.phase, 'countdown');
    assert.deepEqual(m.snapshot().ball, before.ball);
    step(m, 1, 14000);
    assert.equal(m.phase, 'playing');
    step(m, 1, 15000);
    assert.deepEqual(m.snapshot().paddles, before.paddles);
    assert(m.portalLife < life);
});

test('La pausa durante una cuenta atrás se conserva al desconectar y reconectar', () => {
    const m = new RiftMatch('AAAAAA');
    step(m, 60);
    assert.equal(m.pause(1, 0), true);
    assert.equal(m.setPresence(false), true);
    assert.equal(m.phase, 'waiting');
    assert.equal(m.pausedBy, 1);
    assert.equal(m.resume(m.pauseRevision), false);
    assert.equal(m.setPresence(true), true);
    assert.equal(m.phase, 'paused');
    assert.equal(m.pausedBy, 1);
    assert.equal(m.resume(1), false);
    assert.equal(m.resume(3), true);
    assert.equal(m.phase, 'countdown');
    assert.equal(m.countdown, 3000);
    step(m, 180);
    m.scores[0] = 9;
    m.point(1);
    assert.equal(m.phase, 'finished');
    assert.equal(m.pause(1, m.pauseRevision), false);
    assert.equal(m.resume(m.pauseRevision), false);
});

test('Pausa autorizada, aislada por sala e idempotente ante solicitudes simultáneas', t => {
    const rooms = new RoomService();
    const messages = [];
    const service = new MatchService(rooms, { broadcast: (...args) => messages.push(args) });
    t.after(() => service.close());
    const make = prefix => {
        const a = rooms.create();
        const code = a.room.code;
        const b = rooms.join(code);
        rooms.attach(code, a.player.token, prefix + '1');
        rooms.attach(code, b.player.token, prefix + '2');
        const host = { code, playerId: a.player.id };
        const guest = { code, playerId: b.player.id };
        service.start(host, prefix + '1');
        const match = service.matches.get(code);
        match.phase = 'playing';
        return { a, b, host, guest, code, match };
    };
    const x = make('a'), y = make('b');
    assert.throws(() => service.controlPause(null, 'a1', x.match.id, 0, 'pause'), { code: 'NOT_IN_ROOM' });
    assert.throws(() => service.controlPause(x.host, 'a2', x.match.id, 0, 'pause'), { code: 'NOT_IN_ROOM' });
    assert.throws(() => service.controlPause(x.host, 'a1', x.match.id, -1, 'pause'), { code: 'INVALID_INPUT' });
    service.controlPause(x.host, 'a1', y.match.id, 0, 'pause');
    assert.equal(x.match.phase, 'playing');
    assert.equal(y.match.phase, 'playing');
    service.controlPause(x.guest, 'a2', x.match.id, 0, 'pause');
    assert.equal(x.match.phase, 'paused');
    assert.equal(x.match.pausedBy, 2);
    assert.equal(y.match.phase, 'playing');
    const sent = messages.length;
    service.controlPause(x.host, 'a1', x.match.id, 0, 'pause');
    assert.equal(messages.length, sent);
    service.input(x.guest, 'a2', x.match.id, -1);
    assert.equal(x.match.inputs[1].direction, 0);
    service.controlPause(x.host, 'a1', x.match.id, 1, 'resume');
    assert.equal(x.match.phase, 'countdown');
    service.controlPause(x.guest, 'a2', x.match.id, 1, 'resume');
    service.controlPause(x.host, 'a1', x.match.id, 0, 'pause');
    assert.equal(x.match.phase, 'countdown');
    assert.equal(messages.length, sent + 1);
    rooms.leave(x.code, x.a.player.token);
    assert(!service.matches.has(x.code));
    assert(service.matches.has(y.code));
});

test('Revancha: dos consentimientos autenticados, idempotencia y una sola partida nueva', t => {
    const rooms = new RoomService();
    const messages = [];
    const service = new MatchService(rooms, { broadcast: (...args) => messages.push(args) });
    t.after(() => service.close());
    const make = prefix => {
        const a = rooms.create();
        const code = a.room.code;
        const b = rooms.join(code);
        rooms.attach(code, a.player.token, prefix + '1');
        rooms.attach(code, b.player.token, prefix + '2');
        const host = { code, playerId: a.player.id };
        const guest = { code, playerId: b.player.id };
        service.start(host, prefix + '1');
        return { a, b, host, guest, code, match: service.matches.get(code) };
    };
    const x = make('a'), y = make('b');
    assert.throws(() => service.rematch(x.host, 'a1', x.match.id), { code: 'MATCH_NOT_FINISHED' });
    x.match.phase = 'playing';
    x.match.scores = [9, 6];
    x.match.point(1);
    assert.equal(x.match.winner, 1);
    assert.throws(() => service.rematch(x.host, 'a2', x.match.id), { code: 'NOT_IN_ROOM' });
    assert.throws(() => service.rematch(null, 'a2', x.match.id), { code: 'NOT_IN_ROOM' });
    assert.throws(() => service.rematch(x.guest, 'a2', null), { code: 'INVALID_INPUT' });
    service.rematch(y.host, 'b1', x.match.id);
    assert.deepEqual(x.match.rematchReady, [false, false]);
    const old = x.match.id;
    service.rematch(x.guest, 'a2', old);
    assert.deepEqual(x.match.rematchReady, [false, true]);
    const sent = messages.length;
    service.rematch(x.guest, 'a2', old);
    assert.equal(messages.length, sent);
    assert.equal(service.matches.get(x.code).id, old);
    const playerIds = rooms.find(x.code).players.map(p => p.id);
    service.rematch(x.host, 'a1', old);
    const next = service.matches.get(x.code);
    assert.notEqual(next.id, old);
    const snapshot = next.snapshot();
    assert.equal(snapshot.phase, 'countdown');
    assert.equal(snapshot.countdown, 3000);
    assert.deepEqual(snapshot.scores, [0, 0]);
    assert.deepEqual(snapshot.paddles, [300, 300]);
    assert.deepEqual(snapshot.ball, { x: 400, y: 300, version: 0 });
    assert.deepEqual(snapshot.portals, []);
    assert.deepEqual(snapshot.rematchReady, [false, false]);
    assert.equal(snapshot.winner, null);
    assert.deepEqual(rooms.find(x.code).players.map(p => p.id), playerIds);
    assert.equal(service.matches.get(y.code).id, y.match.id);
    // Solicitudes antiguas que llegan detrás del segundo voto no afectan la nueva partida.
    service.rematch(x.host, 'a1', old);
    service.back(x.guest, 'a2', old);
    assert.equal(service.matches.get(x.code).id, next.id);
    assert.equal(messages.length, sent + 1);
});

test('Revancha: desconexión invalida votos y volver a la sala cancela la partida finalizada', t => {
    const rooms = new RoomService();
    const service = new MatchService(rooms, { broadcast() {} });
    t.after(() => service.close());
    const a = rooms.create();
    const b = rooms.join(a.room.code);
    const code = a.room.code;
    const host = { code, playerId: a.player.id }, guest = { code, playerId: b.player.id };
    rooms.attach(code, a.player.token, 'host');
    rooms.attach(code, b.player.token, 'guest');
    service.start(host, 'host');
    const m = service.matches.get(code);
    m.phase = 'playing'; m.scores[1] = 9; m.point(2);
    service.rematch(host, 'host', m.id);
    assert.deepEqual(m.rematchReady, [true, false]);
    rooms.detach(code, guest.playerId, 'guest');
    assert.deepEqual(m.rematchReady, [false, false]);
    assert.throws(() => service.rematch(host, 'host', m.id), { code: 'NOT_READY' });
    rooms.attach(code, b.player.token, 'guest-new');
    assert.equal(m.phase, 'finished');
    service.rematch(guest, 'guest-new', m.id);
    assert.deepEqual(m.rematchReady, [false, true]);
    service.back(host, 'host', m.id);
    assert(!service.matches.has(code));
    assert.equal(rooms.get(code).playerCount, 2);
    assert.equal(rooms.get(code).ready, true);
    service.start(host, 'host');
    assert.notEqual(service.matches.get(code).id, m.id);
    rooms.leave(code, b.player.token);
    assert(!service.matches.has(code));
    assert.equal(rooms.get(code).playerCount, 1);
});

test('Portales compartidos: cliente y servidor conservan tiempos, reglas y posiciones', () => {
    const { createPortalState, advancePortals } = require('../../shared/PortalPhysics.cjs');
    const random = () => 0.3;
    const match = new RiftMatch('AAAAAA', { random });
    const portalState = createPortalState();
    const ball = { x: 400, y: 300, radius: 10 };
    let vx = 250, owner = null;
    const update = ms => {
        match.pelota.x = ball.x;
        match.pelota.y = ball.y;
        match.velocidadX = vx;
        match.ultimoJugador = owner;
        const events = [];
        advancePortals(portalState, ball, vx, owner, ms, random, e => events.push(e));
        match.updatePortals(ms);
        assert.deepEqual(match.takeEvents(), events);
        for (const key of ['portales','portalDelay','portalLife','portalAge'])
            assert.deepEqual(match[key], portalState[key]);
        assert.deepEqual(match.pelota, ball);
        return events;
    };
    assert.deepEqual(update(9999), []);
    assert.deepEqual(update(1), [{ type: 'portalOpen' }]);
    let [left, right] = portalState.portales;
    ball.x = right.x; ball.y = right.y; vx = 250; owner = 2;
    assert.deepEqual(update(16), []); // propiedad correcta, sentido incorrecto
    vx = -250; owner = 1;
    assert.deepEqual(update(16), []); // sentido correcto, propietario incorrecto
    owner = 2;
    assert.equal(update(16)[0].type, 'teleport');
    assert.deepEqual([ball.x, ball.y], [left.x - 48, left.y]);
    assert.equal(match.ballVersion, 1);
    owner = null;
    update(10000);
    assert.deepEqual(update(7999), []);
    assert.deepEqual(update(1), [{ type: 'portalClose' }]);
    assert.equal(portalState.portales.length, 0);
    assert.equal(portalState.portalDelay, 10000);
});

test('Durante la partida se transmite cada tick; la pausa no genera estados repetidos', t => {
    let now = 0;
    const rooms = new RoomService();
    const delivered = [];
    const service = new MatchService(rooms, { now: () => now, broadcast: (code, type, value) => {
        if (type === 'match:state') delivered.push(value);
    } });
    t.after(() => service.close());
    const host = rooms.create();
    const code = host.room.code;
    const guest = rooms.join(code);
    rooms.attach(code, host.player.token, 'host');
    rooms.attach(code, guest.player.token, 'guest');
    service.start({ code, playerId: host.player.id }, 'host');
    const match = service.matches.get(code);
    match.phase = 'playing';
    delivered.length = 0;
    // Simular una iteración con varios pasos acumulados.
    now += 80;
    service.tick();
    assert.equal(delivered.length, match.tick);
    assert(delivered.length >= 4);
    assert(delivered.every((snapshot, i) => snapshot.tick === i + 1));
    service.controlPause({ code, playerId: guest.player.id }, 'guest', match.id, match.pauseRevision, 'pause');
    delivered.length = 0;
    now += 80;
    service.tick();
    assert.equal(delivered.length, 0);
});
