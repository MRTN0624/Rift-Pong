import { language, t } from '../i18n/LanguageManager.mjs';
import { displayName } from '../rendering/PlayerLabels.mjs';
import chatRules from '../../../shared/ChatRules.cjs';
const { MAX_LENGTH, normalizeMessage } = chatRules;

// Panel HTML real (no Canvas): texto seleccionable, accesible y no bloquea
// el renderizado de la partida. Una instancia para toda la sesión online.
export class ChatPanel {
    constructor(lobby, input, doc = document, settings = null) {
        this.lobby = lobby;
        this.input = input;
        this.doc = doc;
        this.settings = settings;
        const byId = id => doc.getElementById(id);
        this.layout = byId('rift-layout');
        this.canvas = byId('rift-pong');
        this.panel = byId('rift-chat');
        this.log = byId('chat-log');
        this.empty = byId('chat-empty');
        this.form = byId('chat-form');
        this.field = byId('chat-input');
        this.send = byId('chat-send');
        this.feedback = byId('chat-feedback');
        this.field.maxLength = MAX_LENGTH;
        this.active = false;
        this.visible = false;
        this.nodes = new Map();
        this.counter = 0;
        this.pending = null;
        this.roomKey = null;
        this.wasPaired = false;
        this.notice = '';
        this.noticeKey = '';
        this.error = false;

        this.panel.addEventListener('focusin', () => this.input.releaseAll());
        this.panel.addEventListener('keydown', event => {
            // Evita que cualquier tecla, incluso remapeada, de la interfaz llegue
            // al gestor global de entrada. Tab conserva su uso normal.
            event.stopPropagation();
            if (event.code && event.key !== 'Tab')
                this.input.suppressUntilRelease(event.code);
            if (event.key === 'Escape' && !event.isComposing) {
                event.preventDefault();
                this.returnToArena();
            }
            if (event.key === 'Enter' && event.isComposing) event.preventDefault();
        });
        this.form.addEventListener('submit', event => {
            event.preventDefault();
            this.submit();
        });
        this.field.addEventListener('input', () => {
            if (!this.pending) this.setNotice();
            this.refreshComposer();
        });
        settings?.addEventListener('chatvisibilitychange', () => this.sync());
        lobby.addEventListener('change', () => this.sync());
        lobby.addEventListener('chatchange', () => this.sync());
        lobby.addEventListener('chatack', event => this.confirm(event.detail));
        lobby.addEventListener('chaterror', event => {
            if (this.pending?.id === event.detail.requestId) this.fail(event.detail.message, event.detail.key);
        });
        language.addEventListener('change', () => this.updateLanguage());
        this.updateLanguage();
        this.sync();
    }

    updateLanguage() {
        this.canvas.textContent = t('canvas.unsupported');
        this.log.setAttribute('aria-label', t('chat.log'));
        this.empty.textContent = t('chat.empty');
        this.field.placeholder = t('chat.placeholder');
        this.send.textContent = t('chat.send');
        const label = this.doc.getElementById('chat-label');
        const hint = this.doc.getElementById('chat-hint');
        if (label) label.textContent = t('chat.message');
        if (hint) hint.textContent = t('chat.hint');
        // Actualizar solo metadatos: no tocar el mensaje ni recrear el registro.
        for (const message of this.lobby.chatMessages || []) {
            const row = this.nodes.get(message.id);
            if (row) this.localizeMetadata(row.children[0], message);
        }
        this.refreshComposer();
    }

    localizeMetadata(meta, message) {
        const [author, time] = meta.children;
        const own = message.slot === this.lobby.session?.slot;
        const name = displayName(message.name, message.slot);
        author.textContent = own ? t('player.self', { name }) : name;
        author.setAttribute('aria-label', t('player.aria', { slot: message.slot, name: author.textContent }));
        time.textContent = new Date(message.sentAt).toLocaleTimeString(language.current, { hour: '2-digit', minute: '2-digit' });
    }

    returnToArena() {
        this.input.releaseAll();
        this.canvas.focus({ preventScroll: true });
    }

    setSceneActive(value) {
        if (this.active === value) return;
        this.active = value;
        this.sync();
    }

    sync() {
        const session = this.lobby.session;
        const paired = Boolean(session && this.lobby.room?.playerCount === 2);
        // No se conserva el borrador ni el historial al cambiar de rival.
        const key = session?.code ?? null;
        if (key !== this.roomKey || (this.wasPaired && !paired)) {
            this.roomKey = key;
            this.clearPending();
            this.field.value = '';
            this.setNotice();
            this.clearLog();
        }
        this.wasPaired = paired;
        const wasVisible = this.visible;
        this.visible = this.active && Boolean(session) && this.settings?.chatEnabled !== false;
        if (this.pending && !this.lobby.canChat()) {
            this.fail('', 'chat.unconfirmed');
        }
        this.updateLayout();
        // El historial sigue en LobbyClient, pero no se anuncia ni se dibuja
        // ningún mensaje mientras el panel permanece oculto.
        if (this.visible) {
            this.renderMessages(paired ? this.lobby.chatMessages : []);
            if (!wasVisible) this.log.scrollTop = this.log.scrollHeight;
        }
        this.refreshComposer();
    }

    updateLayout() {
        if (!this.visible && this.panel.contains(this.doc.activeElement)) this.returnToArena();
        this.panel.hidden = !this.visible;
        const mode = this.visible ? 'open' : 'off';
        if (this.layout.dataset.chat !== mode) this.layout.dataset.chat = mode;
    }

    clearLog() {
        for (const node of this.nodes.values()) node.remove();
        this.nodes.clear();
        this.empty.hidden = false;
    }

    renderMessages(messages) {
        const nearBottom = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 28;
        const ids = new Set(messages.map(m => m.id));
        const firstLoad = !this.nodes.size;
        for (const [id, node] of this.nodes) {
            if (!ids.has(id)) { node.remove(); this.nodes.delete(id); }
        }
        for (const message of messages) {
            if (this.nodes.has(message.id)) continue;
            const row = this.doc.createElement('article');
            row.className = 'chat-message';
            row.dataset.slot = String(message.slot);
            const meta = this.doc.createElement('div');
            meta.className = 'chat-meta';
            const author = this.doc.createElement('span');
            author.className = 'chat-author';
            const time = this.doc.createElement('time');
            time.className = 'chat-time';
            time.dateTime = message.sentAt;
            meta.append(author, time);
            this.localizeMetadata(meta, message);
            const text = this.doc.createElement('p');
            text.className = 'chat-text';
            // Siempre texto literal: nunca HTML ni enlaces interpretados.
            text.textContent = message.text;
            row.append(meta, text);
            this.log.append(row);
            this.nodes.set(message.id, row);
        }
        this.empty.hidden = messages.length > 0;
        if (nearBottom || firstLoad) this.log.scrollTop = this.log.scrollHeight;
    }

    setNotice(message = '', error = false, key = '') {
        this.notice = message;
        this.noticeKey = key;
        this.error = error;
    }

    refreshComposer() {
        const ready = this.lobby.canChat();
        this.field.readOnly = Boolean(this.pending);
        this.send.disabled = !this.visible || !ready || Boolean(this.pending) || normalizeMessage(this.field.value) === null;
        const status = (this.noticeKey ? t(this.noticeKey) : this.notice) || (this.pending ? t('chat.sending') :
            !ready ? (this.lobby.room?.playerCount === 1 ? t('lobby.waitPlayerShort') : t('chat.waitBoth')) : '');
        if (this.feedback.textContent !== status) this.feedback.textContent = status;
        this.feedback.dataset.error = String(this.error);
    }

    submit() {
        const clean = normalizeMessage(this.field.value);
        if (!this.visible || this.pending || !this.lobby.canChat()) return;
        if (clean === null) {
            this.setNotice('', true, 'chat.invalid');
            this.refreshComposer();
            return;
        }
        const id = Date.now().toString(36) + '-' + (++this.counter).toString(36);
        this.setNotice();
        // No se borra el borrador hasta recibir confirmación del servidor.
        this.pending = { id, timer: setTimeout(() => {
            this.fail('', 'chat.unconfirmed');
        }, 8000) };
        if (!this.lobby.sendChat(clean, id)) {
            this.fail('', 'chat.sendError');
            return;
        }
        this.refreshComposer();
    }

    clearPending() {
        if (this.pending) clearTimeout(this.pending.timer);
        this.pending = null;
    }

    confirm(requestId) {
        if (this.pending?.id !== requestId) return;
        this.clearPending();
        this.field.value = '';
        this.setNotice();
        this.refreshComposer();
    }

    fail(message, key) {
        this.clearPending();
        this.setNotice(message, true, key);
        this.refreshComposer();
    }
}
