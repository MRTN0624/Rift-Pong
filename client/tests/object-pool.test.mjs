import test from 'node:test';
import assert from 'node:assert/strict';
import { ObjectPool } from '../src/core/ObjectPool.mjs';

test('Object Pool: entrega objetos distintos y recupera su identidad al liberarlos', () => {
    const pool = new ObjectPool(() => ({ x: 0 }), { initialSize: 2, maxRetained: 2 });
    assert.equal(pool.createdCount, 2);
    const a = pool.acquire(), b = pool.acquire();
    assert.notEqual(a, b);
    assert.equal(pool.activeCount, 2);
    assert.equal(pool.availableCount, 0);
    assert.equal(pool.release(a), true);
    assert.equal(pool.release(a), false);
    assert.equal(pool.release({ x: 0 }), false);
    assert.equal(pool.acquire(), a);
    assert.equal(pool.createdCount, 2);
    pool.releaseAll();
    assert.equal(pool.activeCount, 0);
    assert.equal(pool.availableCount, 2);
});

test('Object Pool: el límite de reserva no descarta objetos activos', () => {
    const pool = new ObjectPool(() => ({}), { maxRetained: 3 });
    const objects = Array.from({ length: 10 }, () => pool.acquire());
    assert.equal(new Set(objects).size, 10);
    assert.equal(pool.activeCount, 10);
    pool.releaseAll();
    assert.equal(pool.availableCount, 3);
    assert.equal(pool.activeCount, 0);
    const next = Array.from({ length: 4 }, () => pool.acquire());
    assert.equal(pool.createdCount, 11);
    assert.equal(new Set(next).size, 4);
    pool.releaseAll();
    assert.equal(pool.availableCount, 3);
});

test('Object Pool: reutilización sostenida sin nuevas creaciones tras el calentamiento', () => {
    const pool = new ObjectPool(() => ({ x: 0 }), { maxRetained: 32, initialSize: 32 });
    for (let i = 0; i < 10_000; i++) {
        const a = pool.acquire();
        a.x = i;
        assert(pool.release(a));
    }
    assert.equal(pool.createdCount, 32);
    assert.equal(pool.activeCount, 0);
    assert.equal(pool.availableCount, 32);
});

test('Object Pool: valida los límites de la reserva', () => {
    assert.throws(() => new ObjectPool(null), TypeError);
    assert.throws(() => new ObjectPool(() => ({}), { maxRetained: -1 }), RangeError);
    assert.throws(() => new ObjectPool(() => ({}), { initialSize: 3, maxRetained: 2 }), RangeError);
});
