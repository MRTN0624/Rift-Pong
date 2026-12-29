import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomApiClient, RoomApiError } from '../src/network/RoomApiClient.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
});

test('Usa GET para consultar el estado y la sala', async () => {
    const calls = [];
    const api = new RoomApiClient('/api/', {
        fetchImpl: async (url, options) => {
            calls.push([url, options.method]);
            return json({ status: 'ok' });
        }
    });
    await api.health();
    await api.getRoom('  abcd23  ');
    assert.deepEqual(calls, [
        ['/api/health', 'GET'],
        ['/api/rooms/ABCD23', 'GET']
    ]);
});

test('Usa POST para crear una sala y unirse a ella', async () => {
    const calls = [];
    const api = new RoomApiClient('/api', {
        fetchImpl: async (url, options) => {
            calls.push([url, options.method]);
            return json({ room: { code: 'ABCD23' }, player: { slot: 1 } }, 201);
        }
    });
    assert.equal((await api.createRoom()).room.code, 'ABCD23');
    await api.joinRoom('abcd23');
    assert.deepEqual(calls, [
        ['/api/rooms', 'POST'],
        ['/api/rooms/ABCD23/join', 'POST']
    ]);
});

test('Rechaza un código inválido antes de realizar la petición', async () => {
    let calls = 0;
    const api = new RoomApiClient('/api', {
        fetchImpl: async () => { calls++; }
    });
    await assert.rejects(api.getRoom('abc'), { code: 'INVALID_CODE' });
    await assert.rejects(api.joinRoom('ABCD01'), { code: 'INVALID_CODE' });
    assert.equal(calls, 0);
});

test('Conserva el código y mensaje de error del backend', async () => {
    const api = new RoomApiClient('/api', {
        fetchImpl: async () => json({
            error: { code: 'ROOM_FULL', message: 'La sala ya tiene dos jugadores.' }
        }, 409)
    });
    await assert.rejects(api.joinRoom('ABCD23'), error =>
        error instanceof RoomApiError &&
        error.status === 409 &&
        error.code === 'ROOM_FULL' &&
        error.message === 'La sala ya tiene dos jugadores.'
    );
});

test('Informa de un fallo de conexión sin repetir el POST', async () => {
    let calls = 0;
    const api = new RoomApiClient('/api', {
        fetchImpl: async () => { calls++; throw new TypeError('Network failure'); }
    });
    await assert.rejects(api.createRoom(), { code: 'NETWORK_ERROR' });
    assert.equal(calls, 1);
});

test('Gestiona las respuestas de texto del proxy de desarrollo', async () => {
    const api = new RoomApiClient('/api', {
        fetchImpl: async () => new Response('Bad Gateway', { status: 502 })
    });
    await assert.rejects(api.health(), { code: 'HTTP_ERROR', status: 502 });
});

test('Rechaza respuestas satisfactorias que no son objetos JSON', async () => {
    const api = new RoomApiClient('/api', {
        fetchImpl: async () => json(null)
    });
    await assert.rejects(api.health(), { code: 'INVALID_RESPONSE' });
});

test('Cancela una petición que supera el tiempo límite', async () => {
    const api = new RoomApiClient('/api', {
        timeoutMs: 10,
        fetchImpl: (url, { signal }) => new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        })
    });
    await assert.rejects(api.health(), { code: 'TIMEOUT' });
});

test('Envía el alias opcional como JSON, sin alterar la API sin nombre', async () => {
    const calls = [];
    const api = new RoomApiClient('/api', { fetchImpl: async (url, options) => {
        calls.push([url, options]);
        return json({ room: { code: 'ABCD23' } });
    } });
    await api.createRoom('Martín');
    await api.joinRoom('abcd23', 'Lucía');
    await api.createRoom();
    assert.deepEqual(JSON.parse(calls[0][1].body), { name: 'Martín' });
    assert.deepEqual(JSON.parse(calls[1][1].body), { name: 'Lucía' });
    assert.equal(calls[0][1].headers['Content-Type'], 'application/json');
    assert.equal(calls[2][1].body, undefined);
});
