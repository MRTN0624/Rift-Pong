import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { LanguageManager, language, t, LANGUAGES, LANGUAGE_KEY, errorKey } from '../src/i18n/LanguageManager.mjs';
import { playerName } from '../src/rendering/PlayerLabels.mjs';
import { LobbyClient } from '../src/network/LobbyClient.mjs';

test('i18n: solo español e inglés, preferencia persistida y alternativa en inglés', () => {
    const data = new Map();
    const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
    const doc = { documentElement: { lang: '' } };
    const first = new LanguageManager(), second = new LanguageManager();
    first.initialize({ storage, browserLanguage: 'en-GB', doc });
    second.initialize({ browserLanguage: 'fr-FR' });
    assert.deepEqual(LANGUAGES, ['es', 'en']);
    assert.equal(first.current, 'en');
    assert.equal(doc.documentElement.lang, 'en');
    assert.equal(second.current, 'en');
    let changes = 0;
    first.addEventListener('change', () => changes++);
    first.setLanguage('en'); // confirmar el idioma inicial también lo guarda
    assert.equal(data.get(LANGUAGE_KEY), 'en');
    assert.equal(changes, 0);
    first.setLanguage('es');
    assert.equal(changes, 1);
    assert.equal(doc.documentElement.lang, 'es');
    assert.equal(first.setLanguage('fr'), false);
    assert.equal(first.current, 'es');
    const reloaded = new LanguageManager();
    reloaded.initialize({ storage, browserLanguage: 'en-US' });
    assert.equal(reloaded.current, 'es');
    assert.equal(reloaded.t('button.settings'), 'CONFIGURACIÓN');
    const blocked = new LanguageManager();
    blocked.initialize({ storage: { getItem() { throw Error(); }, setItem() { throw Error(); } }, browserLanguage: 'en-US' });
    assert(blocked.setLanguage('es'));
    assert.equal(blocked.current, 'es');
});

test('i18n: español solo para locales es; inglés para cualquier otro sin preferencia guardada', () => {
    const cases = [
        ['es', 'es'], ['es-ES', 'es'], ['es-MX', 'es'], ['es-419', 'es'], ['ES-es', 'es'],
        ['en', 'en'], ['en-GB', 'en'], ['fr-FR', 'en'], ['de-DE', 'en'],
        ['pt-BR', 'en'], ['ja-JP', 'en'], ['', 'en'], [null, 'en'], [undefined, 'en']
    ];
    for (const [browserLanguage, expected] of cases) {
        const manager = new LanguageManager();
        const doc = { documentElement: { lang: '' } };
        manager.initialize({ browserLanguage, doc });
        assert.equal(manager.current, expected, String(browserLanguage));
        assert.equal(doc.documentElement.lang, expected);
    }
    for (const [saved, browserLanguage, expected] of [
        ['es', 'fr-FR', 'es'], ['en', 'es-ES', 'en'],
        ['fr', 'es-MX', 'es'], ['fr', 'de-DE', 'en']
    ]) {
        const manager = new LanguageManager();
        manager.initialize({ storage: { getItem: () => saved }, browserLanguage });
        assert.equal(manager.current, expected);
    }
});

test('i18n: diccionarios completos con parámetros idénticos y sin claves literales ausentes', async () => {
    const read = path => readFile(new URL(path, import.meta.url), 'utf8');
    const es = JSON.parse(await read('../src/i18n/locales/es.json'));
    const en = JSON.parse(await read('../src/i18n/locales/en.json'));
    assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort());
    for (const key of Object.keys(es)) {
        assert(es[key] && en[key]);
        const params = value => [...value.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
        assert.deepEqual(params(es[key]), params(en[key]), key);
    }
    const dirs = ['scenes', 'ui', 'network', 'rendering'];
    for (const dir of dirs) {
        for (const file of await readdir(new URL('../src/' + dir, import.meta.url))) {
            if (!/\.(m?js)$/.test(file)) continue;
            const source = await read('../src/' + dir + '/' + file);
            for (const match of source.matchAll(/\bt\('([\w.]+)'/g))
                assert(Object.hasOwn(es, match[1]), file + ': ' + match[1]);
        }
    }
});

test('i18n: alias personalizado intacto, nombres predeterminados y errores localizados por código', () => {
    const network = Object.assign(new EventTarget(), { disconnect() {} });
    const lobby = new LobbyClient(network, {});
    lobby.session = { code: 'AAAAAA', slot: 1 };
    const room = { slots: [{ slot: 1, name: 'Jugador 1' }, { slot: 2, name: 'Lucía' }] };
    try {
        language.setLanguage('en');
        assert.equal(playerName(room, 1), 'Player 1');
        assert.equal(playerName(room, 2), 'Lucía');
        assert.equal(t('player.self', { name: 'Lucía' }), 'Lucía (you)');
        assert.equal(t(errorKey('CHAT_RATE_LIMIT', 'chat.error')), 'Too many messages. Wait a few seconds.');
        assert.equal(t(errorKey('UNKNOWN_CODE', 'match.error')), 'Match error.');
        lobby.onMessage({ type: 'match:error', payload: { code: 'HOST_ONLY', message: 'Solo el anfitrión...' } });
        assert.equal(lobby.matchNotice, 'Only the host can start the match.');
        let error;
        lobby.addEventListener('chaterror', event => { error = event.detail; });
        lobby.onMessage({ type: 'chat:error', payload: { code: 'CHAT_RATE_LIMIT', requestId: 'message1', message: 'Demasiados...' } });
        assert.equal(error.message, 'Too many messages. Wait a few seconds.');
        assert.equal(error.key, 'error.CHAT_RATE_LIMIT');
        lobby.end('HOST_LEFT');
        assert.equal(lobby.notice, 'The host closed the room.');
        language.setLanguage('es');
        assert.equal(lobby.notice, 'El anfitrión ha cerrado la sala.');
        assert.equal(playerName(room, 1), 'Jugador 1');
    } finally { language.setLanguage('es'); }
});
