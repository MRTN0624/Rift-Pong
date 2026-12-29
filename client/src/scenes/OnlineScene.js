import { t, errorKey } from '../i18n/LanguageManager.mjs';
import { EntryScene, ENTRY_COLORS as COLORS } from './EntryScene.js';
import { advanceNoticeFade } from '../rendering/NoticeFade.mjs';
import { normalizeName, playerName, fitLabel } from '../rendering/PlayerLabels.mjs';

// Reutiliza el diseño original del menú y añade controles HTML accesibles.
export class OnlineScene extends EntryScene {
    create({ invitationCode = null, saved = null, notice = '' } = {}) {
        this.tiempoVisual = 0;
        this.modal = null;
        this.busy = false;
        this.disposed = false;
        this.reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
        this.lobby = this.scenes.lobby;
        this.nameDraft = this.lobby.preferredName || '';
        this.lobbyListener = () => this.onLobbyChange();
        this.lobby.addEventListener('change', this.lobbyListener);
        this.matchListener = () => {
            if (!this.disposed && this.lobby.match) {
                this.scenes.start(this.lobby.match.phase === 'finished' ? 'OnlineResultScene' : 'OnlineGameScene');
            }
        };
        this.matchErrorListener = event => {
            if (!this.disposed && this.view === 'result') this.setStatus(event.detail, COLORS.error);
        };
        this.lobby.addEventListener('matchchange', this.matchListener);
        this.lobby.addEventListener('matcherror', this.matchErrorListener);
        this.controls = [];
        this.hovered = null;
        this.status = '';
        this.statusColor = COLORS.text;
        this.crearFondo();
        this.createOverlay(t('lobby.onlineAria'));
        if (invitationCode !== null) this.showJoin(invitationCode);
        else if (saved) {
            if (this.lobby.resume(saved)) this.showLobby();
            else this.showMenu();
        } else if (this.lobby.session) this.showLobby();
        else this.showMenu();
        if (notice) this.setStatus(notice, COLORS.text, { transient: true });
        if (this.lobby.match) this.matchListener();
    }

    advanceStatus(delta) {
        if (this.statusElapsed === null || !this.status) return;
        const next = advanceNoticeFade(this.statusElapsed, delta, this.scenes.accessibility?.reducedMotion() ?? this.reduceMotion);
        this.statusElapsed = next.elapsed;
        this.statusOpacity = next.opacity;
        if (next.done) {
            this.setStatus();
            if (this.view === 'result') this.announceLobby();
        }
    }

    clearControls() {
        this.controlsLayer.replaceChildren();
        this.controls = [];
        this.hovered = null;
        this.codeInput = null;
        this.nameInput = null;
        this.copyField = null;
        this.chatControl = null;
    }

    addChatControl() {
        this.chatControl = this.addButton(445, '', '#66E8A5', () => {
            const settings = this.scenes.settings;
            settings.setChatEnabled(settings.chatEnabled === false);
            this.updateChatControl();
        }, { x: 680, ancho: 186, alto: 46, tamanoTexto: 15 });
        this.chatControl.element.setAttribute('aria-label', t('settings.showChat'));
        this.updateChatControl();
    }

    updateChatControl() {
        if (!this.chatControl) return;
        const enabled = this.scenes.settings.chatEnabled !== false;
        const { button, element } = this.chatControl;
        const label = enabled ? t('settings.chatOn') : t('settings.chatOff');
        button.texto = label;
        button.color = enabled ? COLORS.create : '#8FAEFF';
        if (element.textContent !== label) {
            element.textContent = label;
            element.setAttribute('aria-pressed', String(enabled));
        }
    }

    addNameInput(top) {
        const input = this.createNameField(top, { value: this.nameDraft });
        input.addEventListener('input', () => { this.nameDraft = input.value; });
        this.nameInput = input;
    }

    chosenName() {
        const value = this.nameInput?.value ?? this.nameDraft ?? '';
        if (!value.trim()) return undefined;
        const clean = normalizeName(value);
        if (!clean) {
            this.markInvalid(this.nameInput,t('error.INVALID_NAME'));
            return null;
        }
        this.nameDraft = clean;
        return clean;
    }

    addCodeInput() {
        const input = this.createTextField({
            top: 321, label: t('lobby.codeAria'), placeholder: t('lobby.code'),
            maxLength: 6, height: 58, color: COLORS.join, size: 22,
            shadow: 'rgba(200, 107, 255, 0.18)'
        });
        input.setAttribute('autocapitalize', 'characters');
        input.style.textTransform = 'uppercase';
        input.addEventListener('input', () => {
            const start = input.selectionStart;
            const end = input.selectionEnd;
            input.value = input.value.toUpperCase();
            if (start !== null && end !== null) input.setSelectionRange(start, end);
        });
        this.codeInput = input;
    }

    showMenu() {
        this.view = 'menu';
        this.subtitulo = t('lobby.onlineAria').toUpperCase();
        this.ySubtitulo = 245;
        this.setBusy(false);
        this.clearControls();
        this.setStatus();
        this.addNameInput(270);
        this.addButton(365, t('button.create'), COLORS.create, () => this.createRoom());
        this.addButton(435, t('button.join'), COLORS.join, () => this.showJoin());
        this.addButton(505, t('button.back'), COLORS.back, () => this.scenes.start('MenuScene'));
        this.nameInput.focus({ preventScroll: true });
    }

    showJoin(invitationCode = null) {
        this.view = 'join';
        this.subtitulo = t('button.join');
        this.ySubtitulo = 232;
        this.clearControls();
        this.setStatus();
        this.addNameInput(258);
        this.addCodeInput();
        this.addButton(427, t('button.join'), COLORS.join, () => this.joinRoom());
        this.addButton(502, t('button.back'), COLORS.back, () => this.showMenu());
        if (invitationCode !== null) {
            try {
                this.codeInput.value = this.scenes.rooms.normalizeCode(invitationCode);
                this.setStatus(t('lobby.confirmJoin'));
            } catch {
                this.setStatus(t('lobby.invalidInvite'), COLORS.error);
            }
        }
        (this.nameDraft ? this.codeInput : this.nameInput).focus({ preventScroll: true });
    }

    showLobby() {
        this.view = 'result';
        this.subtitulo = t('lobby.waitingRoom');
        this.ySubtitulo = 228;
        this.clearControls();
        this.lobbyLayout = null;
        this.setStatus();
        this.updateLobbyControls();
        if (!this.busy) this.controls[0]?.element.focus({ preventScroll: true });
        this.announceLobby();
    }

    canInvite() {
        return this.lobby.session?.slot === 1 && this.lobby.state === 'connected' &&
            this.lobby.room?.playerCount === 1;
    }

    updateLobbyControls() {
        if (this.view !== 'result') return;
        const host = this.lobby.session?.slot === 1;
        const ready = host && this.lobby.state === 'connected' && this.lobby.room?.ready;
        const layout = this.canInvite() ? 'invite' : ready ? 'ready' : host ? 'host-wait' : 'guest';
        // Reconstruir solo si cambia la distribución, conservando el foco
        // y evitando botones de invitación cuando no hay plaza libre.
        if (this.lobbyLayout === layout) return;
        const oldActive = this.controls.find(c => c.element === document.activeElement);
        const oldLabel = oldActive?.button.texto;
        this.clearControls();
        this.lobbyLayout = layout;
        if (layout === 'invite') {
            this.addButton(395, t('button.share'), COLORS.create, () => this.shareInvitation());
            this.addButton(465, t('button.copyCode'), COLORS.join, () => this.copyRoomCode());
            this.addChatControl();
            this.addButton(535, t('button.closeRoom'), COLORS.back, () => this.leaveRoom());
        } else if (layout === 'ready') {
            this.addButton(415, t('button.start'), COLORS.create, () => {
                if (this.lobby.startMatch()) this.setStatus(t('lobby.starting'));
                else this.setStatus(t('lobby.startError'), COLORS.error);
            });
            this.addChatControl();
            this.addButton(500, t('button.closeRoom'), COLORS.back, () => this.leaveRoom());
        } else {
            this.addChatControl();
            this.addButton(465, host ? t('button.closeRoom') : t('button.leaveRoom'),
                COLORS.back, () => this.leaveRoom());
        }
        if (oldActive && !this.busy) {
            (this.controls.find(c => c.button.texto === oldLabel) || this.controls[0])?.element
                .focus({ preventScroll: true });
        }
    }

    lobbyStatus() {
        if (this.lobby.state === 'connecting') return t('lobby.connecting');
        if (this.lobby.state === 'reconnecting') return t('lobby.reconnecting');
        if (this.lobby.room?.ready) return this.lobby.session?.slot === 1
            ? t('lobby.ready')
            : t('lobby.waitHostStart');
        if (this.lobby.session?.slot === 2 &&
            this.lobby.room?.slots?.some(player => player.slot === 1 && !player.connected)) {
            return t('lobby.waitHost');
        }
        if (this.lobby.room?.playerCount === 2) return t('lobby.waitConnection');
        return t('lobby.waitPlayer');
    }

    announceLobby() {
        if (!this.lobby.session) return;
        const { code, slot } = this.lobby.session;
        const count = this.lobby.state === 'connected' ? this.lobby.room?.connectedCount : null;
        this.live.textContent = [
            t('lobby.roomAria', { code, name: playerName(this.lobby.room, slot) }),
            this.lobby.room?.playerCount === 2 ? t('lobby.rivalAria', { name: playerName(this.lobby.room, 3 - slot) }) : '',
            count === null ? '' : t('lobby.connectedAria', { count }),
            this.lobbyStatus(), this.lobby.persistent ? '' : t('lobby.storageError')
        ].filter(Boolean).join(' ');
    }

    onLobbyChange() {
        if (this.disposed) return;
        if (this.lobby.state === 'ended' && !this.lobby.session) {
            const notice = this.lobby.notice;
            this.showMenu();
            this.setStatus(notice, COLORS.error, { transient: true });
            return;
        }
        // Si se ocupa la última plaza, tampoco dejamos abierta una
        // invitación en modo de copia manual.
        if (this.view === 'manual-copy' && !this.canInvite()) {
            this.showLobby();
            return;
        }
        if (this.view === 'result') {
            this.updateLobbyControls();
            // Un estado de sala recibido después de match:ended no debe
            // borrar el aviso antes de que pueda leerse. Las desconexiones
            // sí prevalecen sobre cualquier aviso temporal.
            if (this.statusElapsed === null || this.lobby.state !== 'connected') {
                this.setStatus();
                this.announceLobby();
            }
        }
    }

    async leaveRoom() {
        if (this.busy || this.disposed || !this.lobby.session) return;
        this.setBusy(true);
        this.setStatus(this.lobby.session.slot === 1 ? t('lobby.closing') : t('lobby.leaving'));
        await this.lobby.leave();
        if (this.disposed) return;
        this.showMenu();
        this.setStatus(this.lobby.notice, COLORS.text, { transient: true });
    }

    invitationURL() {
        // El enlace usa la dirección pública (o local) del frontend.
        // Nunca incluye el identificador privado del jugador.
        const url = new URL(window.location.href);
        url.search = '';
        url.hash = '';
        url.searchParams.set('room', this.lobby.session.code);
        return url.href;
    }

    async shareInvitation() {
        if (this.busy || this.disposed || this.view !== 'result' || !this.canInvite()) return;
        const session = this.lobby.session;
        const link = this.invitationURL();
        this.setBusy(true);
        try {
            // En escritorio COMPARTIR ENLACE copia directamente; nunca abre
            // el selector nativo de aplicaciones del sistema.
            await this.copyOrShow(link, 'enlace', session);
        } finally {
            this.finishSharing(0, session);
        }
    }

    async copyRoomCode() {
        if (this.busy || this.disposed || this.view !== 'result' || !this.canInvite()) return;
        const session = this.lobby.session;
        const code = session.code;
        this.setBusy(true);
        try {
            await this.copyOrShow(code, 'código', session);
        } finally {
            this.finishSharing(1, session);
        }
    }

    isCurrentSession(session) {
        return !this.disposed && this.lobby.session === session;
    }

    finishSharing(index, session) {
        if (!this.isCurrentSession(session)) return;
        this.setBusy(false);
        if (this.view === 'result') {
            (this.controls[index] || this.controls[0])?.element.focus({ preventScroll: true });
        }
    }

    async copyOrShow(value, kind, session) {
        let copied = false;
        try {
            if (typeof navigator.clipboard?.writeText === 'function') {
                await navigator.clipboard.writeText(value);
                copied = true;
            }
        } catch {
            // El portapapeles puede estar bloqueado o requerir HTTPS.
        }
        if (!this.isCurrentSession(session) || !this.canInvite()) return;

        if (!copied) {
            // Compatibilidad con el desarrollo en una IP local sin HTTPS.
            // Si el navegador no permite esta vía, queda la copia manual.
            const field = document.createElement('textarea');
            field.value = value;
            field.readOnly = true;
            Object.assign(field.style, {
                position: 'fixed', left: '0', top: '0', width: '1px',
                height: '1px', pointerEvents: 'none'
            });
            document.body.append(field);
            try {
                field.focus({ preventScroll: true });
                field.select();
                copied = typeof document.execCommand === 'function' &&
                    document.execCommand('copy');
            } catch {
                copied = false;
            } finally {
                field.remove();
            }
        }

        if (!this.isCurrentSession(session) || !this.canInvite()) return;
        if (copied) {
            this.setStatus(kind === 'enlace'
                ? t('lobby.linkCopied')
                : t('lobby.codeCopied'), COLORS.text, { transient: true });
        } else if (kind === 'enlace') {
            // No abrimos ningún panel ni cambiamos de escena si el navegador
            // bloquea ambos métodos de copia automática.
            this.setStatus(t('lobby.copyError'),
                COLORS.error, { transient: true });
        } else {
            this.showManualCopy(value, kind);
        }
    }

    showManualCopy(value, kind) {
        this.view = 'manual-copy';
        this.subtitulo = kind === 'enlace' ? t('button.copyLink') : t('button.copyCode');
        this.ySubtitulo = 280;
        this.clearControls();

        const field = document.createElement('input');
        field.type = 'text';
        field.value = value;
        field.readOnly = true;
        field.setAttribute('aria-label', kind === 'enlace' ? t('lobby.linkLabel') : t('lobby.codeLabel'));
        Object.assign(field.style, {
            position: 'absolute', left: '100px', top: '320px',
            boxSizing: 'border-box', width: '600px', height: '58px',
            borderRadius: '0', border: '2px solid ' + COLORS.join,
            background: '#0D1225', color: '#FFFFFF', font: 'bold calc(19px * var(--rift-text-scale)) Arial',
            textAlign: 'center', pointerEvents: 'auto', padding: '0 12px'
        });
        this.copyField = field;
        this.controlsLayer.append(field);
        this.addButton(485, t('button.back'), COLORS.back, () =>
            this.showLobby());
        this.setStatus(t('lobby.manualCopy'));
        field.focus({ preventScroll: true });
        field.select();
    }

    setBusy(busy) {
        this.busy = busy;
        for (const control of this.controls) control.element.disabled = busy;
        if (this.codeInput) this.codeInput.disabled = busy;
        if (this.nameInput) this.nameInput.disabled = busy;
        if (busy) this.overlay.focus({ preventScroll: true });
    }

    async createRoom() {
        if (this.busy || this.disposed) return;
        const name = this.chosenName();
        if (name === null) return;
        await this.performRequest(() => this.scenes.rooms.createRoom(name), false);
    }

    async joinRoom() {
        if (this.busy || this.disposed || !this.codeInput) return;
        const name = this.chosenName();
        if (name === null) return;
        const code = this.codeInput.value;
        try {
            this.scenes.rooms.normalizeCode(code);
        } catch {
            this.markInvalid(this.codeInput,t('error.INVALID_CODE'));
            return;
        }
        await this.performRequest(() => this.scenes.rooms.joinRoom(code, name), true);
    }

    async performRequest(operation, joined) {
        this.setBusy(true);
        this.setStatus(joined ? t('lobby.joining') : t('lobby.creating'));
        try {
            const result = await operation();
            if (this.disposed) return;
            if (!result?.room || !result?.player ||
                !/^[A-HJ-NP-Z2-9]{6}$/.test(result.room.code) ||
                ![1, 2].includes(result.room.playerCount) ||
                result.room.maxPlayers !== 2 ||
                !/^[A-Za-z0-9_-]{43}$/.test(result.player.token || '') ||
                ![1, 2].includes(result.player.slot) || (!joined && result.player.slot !== 1)) {
                const error = new Error('Respuesta inválida');
                error.code = 'INVALID_RESPONSE';
                throw error;
            }

            this.setBusy(false);
            this.lobby.begin(result);
            this.showLobby();
        } catch (error) {
            if (this.disposed) return;
            this.setBusy(false);
            this.setStatus(
                t(errorKey(error?.code, 'lobby.requestError')),
                COLORS.error
            );
            (error?.code === 'INVALID_NAME' ? this.nameInput : (this.codeInput || this.nameInput || this.controls[0]?.element))?.focus({ preventScroll: true });
        }
    }

    textFields() { return [this.nameInput, this.codeInput, this.copyField].filter(Boolean); }

    onFieldEnter(field) {
        if (field === this.nameInput && this.view === 'join' && !this.codeInput?.value)
            this.codeInput?.focus({ preventScroll: true });
        else this.activate(this.controls[0]);
    }

    frame(time, delta) {
        const r = this.renderer;
        this.updateChatControl();
        this.advanceStatus(delta);
        this.drawEntryHeader(time, delta);

        if (this.view === 'result') {
            const session = this.lobby.session;
            const room = this.lobby.room;
            if (session) {
                r.text(400,258,t('lobby.code'),{size:16,color:COLORS.text});
                r.text(400,287,session.code,{size:31,color:'#FFFFFF',letterSpacing:5});
                for (const slot of [1, 2]) {
                    const present = room?.slots?.some(player => player.slot === slot) || session.slot === slot;
                    const label = present ? (session.slot === slot ? t('player.self', { name: playerName(room, slot) }) : playerName(room, slot)) : t('lobby.waitRival');
                    r.text(slot === 1 ? 250 : 550, 318, label, {
                        size: fitLabel(r, label, 15, 250),
                        color: present ? (slot === 1 ? '#00E5FF' : '#FF4F91') : '#AABBDD'
                    });
                }
                const connected = this.lobby.state === 'connected' && room;
                const line = connected ? t('lobby.counts', { connected: room.connectedCount, players: room.playerCount }) : t('lobby.contacting');
                r.text(400,342,line,{size:16,color:connected && room.ready ? COLORS.create : COLORS.text});
            }
            const notice = this.status || (this.lobby.session && !this.lobby.persistent
                ? t('lobby.storageError') : this.lobbyStatus());
            if (notice) {
                const statusY = this.lobbyLayout === 'invite' ? 583 : this.lobbyLayout === 'ready' ? 369 : 390;
                this.drawNotice(400, statusY, notice, 15, this.status ? this.statusColor : COLORS.text,
                    this.status ? this.statusOpacity : 1);
            }
        } else if (this.status) {
            this.drawNotice(400, ['menu', 'join'].includes(this.view) ? 566 : 545, this.status, 17, this.statusColor, this.statusOpacity);
        }

        r.canvas.style.cursor = this.busy ? 'wait' : 'default';
    }

    destroy() {
        super.destroy();
        this.lobby?.removeEventListener('change', this.lobbyListener);
        this.lobby?.removeEventListener('matchchange', this.matchListener);
        this.lobby?.removeEventListener('matcherror', this.matchErrorListener);
    }
}
