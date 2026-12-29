import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { language } from '../src/i18n/LanguageManager.mjs';
import { ChatPanel } from '../src/ui/ChatPanel.mjs';
const source = await readFile(new URL('../src/input/InputManager.js', import.meta.url), 'utf8');
const { InputManager } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

// Sin dependencias adicionales: se representan únicamente las operaciones
// DOM que consume la interfaz; se usan ChatPanel e InputManager reales.
class Element extends EventTarget {
    constructor(doc) {
        super();
        this.doc = doc;
        this.dataset = {};
        this.children = [];
        this.attributes = {};
        this.value = this.textContent = '';
        this.scrollTop = 0;
        this.scrollHeight = this.clientHeight = 100;
    }
    append(...children) { for (const child of children) { this.children.push(child); child.parent = this; } }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); }
    contains(node) { return this === node || this.children.some(c => c.contains(node)); }
    setAttribute(key, value) { this.attributes[key] = value; }
    focus() { this.doc.activeElement = this; }
}
function setup(chatEnabled = true) {
    const doc = { activeElement: null, createElement: () => new Element(doc) };
    const ids = ['rift-layout','rift-pong','rift-chat','chat-content','chat-toggle','chat-title',
        'chat-log','chat-empty','chat-form','chat-input','chat-send','chat-feedback','chat-label','chat-hint'];
    const elements = Object.fromEntries(ids.map(id => [id, new Element(doc)]));
    doc.getElementById = id => elements[id];
    elements['rift-chat'].append(elements['chat-content'], elements['chat-toggle']);
    elements['chat-content'].append(elements['chat-log'], elements['chat-form']);
    elements['chat-form'].append(elements['chat-input'], elements['chat-send']);
    elements['chat-log'].append(elements['chat-empty']);
    const lobby = new EventTarget();
    const sent = [];
    Object.assign(lobby, {
        session: { code: 'AAAAAA', slot: 1 }, room: { playerCount: 2, ready: true },
        state: 'connected', chatReady: true, chatMessages: [],
        canChat() { return this.state === 'connected' && this.room?.ready && this.chatReady; },
        sendChat(text, id) { sent.push({ text, id }); return true; }
    });
    globalThis.window = new EventTarget();
    const input = new InputManager(elements['rift-pong'], () => {});
    const settings = new EventTarget();
    settings.chatEnabled = chatEnabled;
    settings.setChatEnabled = value => {
        settings.chatEnabled = value;
        settings.dispatchEvent(new Event('chatvisibilitychange'));
    };
    const chat = new ChatPanel(lobby, input, doc, settings);
    chat.setSceneActive(true);
    function key(target, key, code = key, repeat = false, type = 'keydown') {
        const event = new Event(type, { cancelable: true, bubbles: true });
        Object.assign(event, { key, code, repeat });
        target.dispatchEvent(event);
        if (!event.cancelBubble) window.dispatchEvent(event);
    }
    return { doc, elements, lobby, input, chat, sent, key, settings };
}
const event = detail => new CustomEvent('chatchange', { detail });

test('Chat: foco, escritura y Escape no accionan controles; un Escape mantenido tampoco pausa', () => {
    const { elements: e, input, chat, key, doc } = setup();
    key(window, 'w', 'KeyW');
    assert(input.isDown('KeyW'));
    e['chat-input'].focus();
    e['rift-chat'].dispatchEvent(new Event('focusin'));
    assert(!input.isDown('KeyW'));
    for (const [k,c] of [['w','KeyW'], ['s','KeyS'], ['a','KeyA'], ['d','KeyD'], ['q','KeyQ'], ['ArrowLeft','ArrowLeft'], ['ArrowDown','ArrowDown'], ['Enter','Enter']]) {
        key(e['rift-chat'], k, c);
        assert(!input.isDown(c));
    }
    key(e['rift-chat'], 'Escape');
    assert.equal(doc.activeElement, e['rift-pong']);
    assert(!input.isDown('Escape'));
    key(window,'Escape','Escape',true);
    assert(!input.isDown('Escape'));
    key(window,'q','KeyQ',true);
    assert(!input.isDown('KeyQ'));
    key(window,'q','KeyQ',false,'keyup');
    key(window,'q','KeyQ');
    assert(input.isDown('KeyQ'));
    key(window,'Escape','Escape',false,'keyup');
    key(window,'Escape');
    assert(input.isDown('Escape'));
    chat.clearPending();
});

test('Chat: envío confirmado, borrador si falla, bloqueo de doble envío y limpieza de sala', () => {
    const { elements: e, lobby, sent, chat } = setup();
    assert.equal(e['rift-layout'].dataset.chat, 'open');
    e['chat-input'].value = '  hola  ';
    e['chat-input'].dispatchEvent(new Event('input'));
    assert(!e['chat-send'].disabled);
    e['chat-form'].dispatchEvent(new Event('submit', { cancelable: true }));
    assert.equal(sent[0].text, 'hola');
    assert(e['chat-send'].disabled);
    chat.submit();
    assert.equal(sent.length, 1);
    assert.equal(e['chat-input'].value, '  hola  ');
    lobby.dispatchEvent(new CustomEvent('chatack', { detail: sent[0].id }));
    assert.equal(e['chat-input'].value, '');
    e['chat-input'].value = 'borrador';
    chat.submit();
    lobby.dispatchEvent(new CustomEvent('chaterror', { detail: {
        requestId: sent[1].id, message: 'Demasiados mensajes.'
    } }));
    assert.equal(e['chat-input'].value, 'borrador');
    assert.match(e['chat-feedback'].textContent, /Demasiados/);
    chat.submit();
    lobby.state = 'reconnecting';
    lobby.dispatchEvent(new Event('change'));
    assert.equal(e['chat-input'].value, 'borrador');
    assert(e['chat-send'].disabled);
    assert.match(e['chat-feedback'].textContent, /sin confirmar/);
    lobby.room.playerCount = 1;
    lobby.dispatchEvent(new Event('change'));
    assert.equal(e['chat-input'].value, '');
    assert(!e['rift-chat'].hidden); // sigue en la sala esperando al rival
    assert.equal(e['rift-layout'].dataset.chat, 'open');
    assert(e['chat-send'].disabled);
    lobby.session = null;
    lobby.dispatchEvent(new Event('change'));
    assert(e['rift-chat'].hidden);
    assert.equal(e['rift-layout'].dataset.chat, 'off');
    chat.clearPending();
});

test('Chat fijo: nombres, texto literal y sin duplicados; oculto fuera de una sala', () => {
    const { elements: e, lobby, chat } = setup();
    assert.equal(e['rift-layout'].dataset.chat, 'open');
    lobby.chatMessages = [{ id: 'm1', slot: 2, name: 'Lucía', text: '<img src=x onerror=alert(1)>', sentAt: new Date().toISOString() }];
    lobby.dispatchEvent(event());
    const row = chat.nodes.get('m1');
    assert.equal(row.dataset.slot, '2');
    assert.equal(row.children[0].children[0].textContent, 'Lucía');
    assert.equal(row.children[1].textContent, lobby.chatMessages[0].text);
    lobby.dispatchEvent(event());
    assert.equal(chat.nodes.size, 1);
    chat.setSceneActive(false);
    assert(e['rift-chat'].hidden);
    assert.equal(e['rift-layout'].dataset.chat, 'off');
    chat.setSceneActive(true);
    assert.equal(chat.nodes.size, 1);
    assert(!e['rift-chat'].hidden);
});

test('Chat: visible desde que se crea la sala, sin rival aún y sin habilitar envío', () => {
    const { elements: e, lobby, chat } = setup();
    lobby.room.playerCount = 1;
    lobby.room.ready = false;
    lobby.dispatchEvent(new Event('change'));
    assert(!e['rift-chat'].hidden);
    assert(e['chat-send'].disabled);
    assert.match(e['chat-feedback'].textContent, /Esperando al otro jugador/);
    lobby.room.playerCount = 2;
    lobby.room.ready = true;
    e['chat-input'].value = 'hola';
    lobby.dispatchEvent(new Event('change'));
    assert(!e['chat-send'].disabled);
    e['chat-input'].value = '';
    chat.clearPending();
});

test('Chat opcional: oculto puede recibir historial sin renderizarlo ni enviar; al activar muestra lo recibido', () => {
    const { elements: e, lobby, chat, settings, sent, doc } = setup(false);
    assert(e['rift-chat'].hidden);
    assert.equal(e['rift-layout'].dataset.chat, 'off');
    e['chat-input'].value = 'borrador';
    chat.submit();
    assert.equal(sent.length, 0);
    assert(e['chat-send'].disabled);
    lobby.chatMessages = [{ id: 'm1', name: 'Rival', slot: 2, text: 'hola', sentAt: new Date().toISOString() }];
    lobby.dispatchEvent(event());
    assert.equal(chat.nodes.size, 0);
    settings.setChatEnabled(true);
    assert(!e['rift-chat'].hidden);
    assert.equal(e['rift-layout'].dataset.chat, 'open');
    assert.equal(chat.nodes.get('m1').children[1].textContent, 'hola');
    assert(!e['chat-send'].disabled);
    e['chat-input'].focus();
    settings.setChatEnabled(false);
    assert.equal(doc.activeElement, e['rift-pong']);
    assert(e['rift-chat'].hidden);
    assert.equal(e['rift-layout'].dataset.chat, 'off');
    assert.equal(e['chat-input'].value, 'borrador');
    lobby.chatMessages.push({ id: 'm2', name: 'Rival', slot: 2, text: 'otra', sentAt: new Date().toISOString() });
    lobby.dispatchEvent(event());
    assert(!chat.nodes.has('m2'));
    settings.setChatEnabled(true);
    assert.equal(chat.nodes.size, 2);
    chat.setSceneActive(false);
    assert(e['rift-chat'].hidden);
    chat.setSceneActive(true);
    assert(!e['rift-chat'].hidden);
    settings.setChatEnabled(false);
    lobby.room.playerCount = 1;
    lobby.chatMessages = [];
    lobby.dispatchEvent(new Event('change'));
    assert.equal(chat.nodes.size, 0);
    assert.equal(e['chat-input'].value, '');
    settings.setChatEnabled(true);
    assert.equal(chat.nodes.size, 0);
    assert(e['chat-send'].disabled);
});


test('i18n: cambia las etiquetas, los avisos y los nombres predeterminados sin traducir el chat', () => {
    const { elements: e, lobby, chat } = setup();
    lobby.chatMessages = [
        { id: 'm1', slot: 1, name: 'Jugador 1', text: 'Hola, {name}', sentAt: new Date().toISOString() },
        { id: 'm2', slot: 2, name: 'Lucía', text: '¡Qué tal!', sentAt: new Date().toISOString() }
    ];
    lobby.dispatchEvent(event());
    const row = chat.nodes.get('m1');
    e['chat-input'].value = 'borrador';
    chat.setNotice('', true, 'error.CHAT_RATE_LIMIT');
    try {
        language.setLanguage('en');
        assert.equal(e['chat-send'].textContent, 'SEND');
        assert.equal(e['chat-label'].textContent, 'Message');
        assert.equal(e['chat-log'].attributes['aria-label'], 'Room messages');
        assert.equal(e['chat-feedback'].textContent, 'Too many messages. Wait a few seconds.');
        assert.equal(chat.nodes.get('m1'), row);
        assert.equal(row.children[0].children[0].textContent, 'Player 1 (you)');
        assert.equal(row.children[1].textContent, 'Hola, {name}');
        assert.equal(chat.nodes.get('m2').children[0].children[0].textContent, 'Lucía');
        assert.equal(e['chat-input'].value, 'borrador');
    } finally { language.setLanguage('es'); }
});
