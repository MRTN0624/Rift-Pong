const assert = require('node:assert/strict');
const { test } = require('node:test');
const { RoomService } = require('../services/RoomService.js');
const { ChatService } = require('../services/ChatService.js');
const { HISTORY_LIMIT, RATE_LIMIT, RATE_WINDOW_MS } = require('../../shared/ChatRules.cjs');

function setup(t) {
    let now = 1000;
    const rooms = new RoomService({ now: () => now, ttlMs: 1000000 });
    const events = [];
    const chat = new ChatService(rooms, { now: () => now, broadcast: (...args) => events.push(args) });
    t.after(() => chat.close());
    function pair() {
        const a = rooms.create();
        const code = a.room.code;
        const b = rooms.join(code);
        const binding = participant => ({
            code, playerId: participant.player.id, slot: participant.player.slot
        });
        rooms.attach(code, a.player.token, a.player.id);
        rooms.attach(code, b.player.token, b.player.id);
        return { a, b, code, host: binding(a), guest: binding(b) };
    }
    const send = (binding, text, requestId = 'id') => chat.send(binding, binding.playerId, { text, requestId });
    return { rooms, chat, events, pair, send, advance: ms => { now += ms; } };
}

test('Chat: identidad dictada por servidor, aislada por sala y solo para conexiones autorizadas', t => {
    const { chat, events, pair, send, rooms } = setup(t);
    const x = pair(), y = pair();
    assert.throws(() => chat.send(null, 'unknown', { text: 'hola', requestId: 'x' }), { code: 'NOT_IN_ROOM' });
    assert.throws(() => chat.send(x.host, y.host.playerId, { text: 'hola', requestId: 'x' }), { code: 'NOT_IN_ROOM' });
    assert.throws(() => chat.send(x.guest, x.guest.playerId, { text: 'hola', requestId: 'x', slot: 1 }), { code: 'CHAT_INVALID' });
    const ack = send(x.guest, '  <img src=x onerror=alert(1)>  ', 'unique');
    assert.deepEqual(ack, { requestId: 'unique' });
    assert.equal(events.at(-1)[0], x.code);
    assert.equal(events.at(-1)[1], 'chat:message');
    const message = events.at(-1)[2].message;
    assert.equal(message.text, '<img src=x onerror=alert(1)>');
    assert.equal(message.slot, 2);
    assert.equal(message.name, 'Jugador 2');
    assert.deepEqual(Object.keys(message).sort(), ['id','name','sentAt','slot','text']);
    assert.equal(chat.history(y.host, y.host.playerId).messages.length, 0);
    assert.deepEqual(chat.history(x.host, x.host.playerId).messages, [message]);
    rooms.detach(x.code, x.guest.playerId, x.guest.playerId);
    assert.throws(() => send(x.host, 'hola'), { code: 'CHAT_UNAVAILABLE' });
    rooms.attach(x.code, x.b.player.token, 'new-socket');
    assert.deepEqual(chat.history(x.guest, 'new-socket').messages, [message]);
    assert.throws(() => send(x.guest, 'hola'), { code: 'NOT_IN_ROOM' });
});

test('Chat: límites de texto y frecuencia por jugador; historial acotado y sin pérdida al reconectar', t => {
    const { chat, pair, send, advance, rooms } = setup(t);
    const { host, guest, a, code } = pair();
    for (const invalid of ['', '   ', 'x'.repeat(241), null, 123, 'hola\nbye', '\u0000', '\u202Ehola']) {
        assert.throws(() => send(host, invalid), { code: 'CHAT_INVALID' });
    }
    for (const invalidId of ['', null, 'x'.repeat(65), 'has space']) {
        assert.throws(() => send(host, 'hola', invalidId), { code: 'CHAT_INVALID' });
    }
    for (let i = 0; i < RATE_LIMIT; i++) send(host, 'mensaje ' + i);
    assert.throws(() => send(host, 'demasiados'), { code: 'CHAT_RATE_LIMIT' });
    send(guest, 'soy el invitado');
    rooms.attach(code, a.player.token, 'replaced');
    assert.throws(() => chat.send(host, 'replaced', { text: 'hola', requestId: 'x' }), { code: 'CHAT_RATE_LIMIT' });
    advance(RATE_WINDOW_MS);
    for (let i = 0; i < 65; i++) {
        if (i % RATE_LIMIT === 0) advance(RATE_WINDOW_MS);
        chat.send(host, 'replaced', { text: String(i), requestId: 'x' });
    }
    const messages = chat.history(host, 'replaced').messages;
    assert.equal(messages.length, HISTORY_LIMIT);
    assert.equal(messages[0].text, '15');
    assert.equal(messages.at(-1).text, '64');
});

test('Chat: abandono definitivo, sustitución y caducidad eliminan la conversación privada', t => {
    const { chat, pair, rooms, send, events, advance } = setup(t);
    const x = pair(), y = pair();
    send(x.host, 'privado para invitado anterior');
    send(y.host, 'otra conversación');
    rooms.leave(x.code, x.b.player.token);
    assert(!chat.histories.has(x.code));
    assert.deepEqual(events.at(-1), [x.code, 'chat:history', { code: x.code, messages: [] }]);
    const replacement = rooms.join(x.code);
    rooms.attach(x.code, replacement.player.token, 'new');
    assert.equal(chat.history(x.host, x.host.playerId).messages.length, 0);
    assert.equal(chat.history({ code: x.code, playerId: replacement.player.id }, 'new').messages.length, 0);
    assert.equal(chat.history(y.host, y.host.playerId).messages.length, 1);
    rooms.leave(x.code, x.a.player.token);
    assert(!chat.histories.has(x.code));
    advance(1000001);
    rooms.removeExpired();
    assert.equal(chat.histories.size, 0);
});
