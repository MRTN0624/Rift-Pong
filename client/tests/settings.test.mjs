import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/settings/SettingsManager.js', import.meta.url), 'utf8');
const { SettingsManager } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const key = 'rift-pong.settings.v1';

function setup(initial) {
    const data = new Map(initial === undefined ? [] : [[key, initial]]);
    globalThis.localStorage = {
        getItem(name) { return data.get(name) ?? null; },
        setItem(name, value) { data.set(name, value); }
    };
    const calls = [];
    const sound = {
        setVolume(value) { calls.push(['volume', value]); },
        setEnabled(value) { calls.push(['enabled', value]); }
    };
    return { data, calls, sound, settings: new SettingsManager(sound) };
}

test('Preferencias: volumen inicial al 50 % y chat activado; compatibilidad con datos existentes', () => {
    const fresh = setup();
    assert.equal(fresh.settings.volume, 50);
    assert.equal(fresh.settings.chatEnabled, true);
    assert.deepEqual(fresh.calls, [['volume', 0.5], ['enabled', true]]);
    const previous = setup(JSON.stringify({ enabled: false, volume: 0, lastVolume: 75 }));
    assert.equal(previous.settings.volume, 0);
    assert.equal(previous.settings.chatEnabled, true);
    previous.settings.setEnabled(true);
    assert.equal(previous.settings.volume, 75);
    assert.equal(setup('{').settings.chatEnabled, true);
    assert.equal(setup(JSON.stringify({ chatEnabled: 'false' })).settings.chatEnabled, true);
});

test('Preferencias: visibilidad persiste sin modificar el volumen ni emitir cambios redundantes', () => {
    const { data, settings, sound, calls } = setup();
    const changes = [];
    settings.addEventListener('chatvisibilitychange', () => changes.push(settings.chatEnabled));
    settings.setVolume(35);
    const audioCalls = calls.length;
    settings.setChatEnabled(false);
    settings.setChatEnabled(false);
    settings.setChatEnabled('true');
    assert.deepEqual(changes, [false]);
    assert.equal(calls.length, audioCalls);
    assert.equal(settings.volume, 35);
    assert.equal(JSON.parse(data.get(key)).chatEnabled, false);
    settings.setEnabled(false);
    const reloaded = new SettingsManager(sound);
    assert.equal(reloaded.chatEnabled, false);
    assert.equal(reloaded.volume, 0);
    reloaded.setEnabled(true);
    assert.equal(reloaded.volume, 35);
    reloaded.setChatEnabled(true);
    assert.equal(new SettingsManager(sound).chatEnabled, true);
    // El otro cliente en ejecución no cambia porque la preferencia no se
    // transmite por red ni se comparte entre instancias de SettingsManager.
    assert.equal(settings.chatEnabled, false);
});

test('Preferencias: permite ocultar y mostrar el chat con almacenamiento bloqueado', () => {
    globalThis.localStorage = {
        getItem() { throw new Error('blocked'); },
        setItem() { throw new Error('blocked'); }
    };
    const settings = new SettingsManager({ setVolume() {}, setEnabled() {} });
    let count = 0;
    settings.addEventListener('chatvisibilitychange', () => count++);
    settings.setChatEnabled(false);
    settings.setChatEnabled(true);
    assert.equal(count, 2);
    assert.equal(settings.chatEnabled, true);
    assert.equal(settings.volume, 50);
});
