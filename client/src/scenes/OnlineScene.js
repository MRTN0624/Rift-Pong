import { MenuScene } from './MenuScene.js';
import { advanceNoticeFade } from '../rendering/NoticeFade.mjs';

const COLORS = Object.freeze({
    create: '#66E8A5',
    join: '#C86BFF',
    back: '#FFB454',
    text: '#D9DFFB',
    error: '#FFE066'
});

const ERROR_MESSAGES = Object.freeze({
    INVALID_CODE: 'Introduce un código válido de seis caracteres.',
    ROOM_NOT_FOUND: 'La sala no existe o ha caducado.',
    ROOM_FULL: 'La sala ya tiene dos jugadores.',
    ROOM_LIMIT: 'No hay capacidad para crear más salas.',
    CODE_UNAVAILABLE: 'No se ha podido generar un código.',
    NETWORK_ERROR: 'No se ha podido conectar con el servidor.',
    TIMEOUT: 'El servidor no ha respondido a tiempo.',
    HTTP_ERROR: 'No se ha podido contactar con la API.',
    INVALID_RESPONSE: 'El servidor ha enviado una respuesta inválida.'
});

// Reutiliza el diseño original del menú y añade controles HTML accesibles.
export class OnlineScene extends MenuScene {
    create({ invitationCode = null, saved = null, notice = '' } = {}) {
        this.tiempoVisual = 0;
        this.modal = null;
        this.busy = false;
        this.disposed = false;
        this.reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
        this.lobby = this.scenes.lobby;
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
        this.createOverlay();
        if (invitationCode !== null) this.showJoin(invitationCode);
        else if (saved) {
            if (this.lobby.resume(saved)) this.showLobby();
            else this.showMenu();
        } else if (this.lobby.session) this.showLobby();
        else this.showMenu();
        if (notice) this.setStatus(notice, COLORS.text, { transient: true });
        if (this.lobby.match) this.matchListener();
    }

    createOverlay() {
        this.overlay = document.createElement('section');
        this.overlay.setAttribute('aria-label', 'Modo online');
        this.overlay.tabIndex = -1;
        Object.assign(this.overlay.style, {
            position: 'fixed',
            width: '800px',
            height: '600px',
            transformOrigin: 'top left',
            pointerEvents: 'none',
            outline: 'none',
            zIndex: '10'
        });

        this.controlsLayer = document.createElement('div');
        this.overlay.append(this.controlsLayer);

        this.live = document.createElement('div');
        this.live.setAttribute('role', 'status');
        this.live.setAttribute('aria-live', 'polite');
        this.live.setAttribute('aria-atomic', 'true');
        Object.assign(this.live.style, {
            position: 'absolute', width: '1px', height: '1px',
            overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap'
        });
        this.overlay.append(this.live);

        this.overlay.addEventListener('keydown', event => this.handleKey(event));
        document.body.append(this.overlay);
        this.syncOverlay();
    }

    syncOverlay() {
        const rect = this.renderer.canvas.getBoundingClientRect();
        const key = [rect.left, rect.top, rect.width, rect.height].join(':');
        if (key === this.overlayRect) return;
        this.overlayRect = key;
        Object.assign(this.overlay.style, {
            left: rect.left + 'px',
            top: rect.top + 'px',
            transform: 'scale(' + rect.width / 800 + ', ' + rect.height / 600 + ')'
        });
    }

    setStatus(text = '', color = COLORS.text, { transient = false } = {}) {
        this.status = text;
        this.statusColor = color;
        this.statusElapsed = transient && text ? 0 : null;
        this.statusOpacity = 1;
        this.live.textContent = text;
    }

    advanceStatus(delta) {
        if (this.statusElapsed === null || !this.status) return;
        const next = advanceNoticeFade(this.statusElapsed, delta, this.reduceMotion);
        this.statusElapsed = next.elapsed;
        this.statusOpacity = next.opacity;
        if (next.done) {
            this.setStatus();
            if (this.view === 'result') this.announceLobby();
        }
    }

    drawNotice(x, y, text, size, color, opacity = 1) {
        // La transparencia solo afecta al texto del aviso, nunca a los
        // botones ni al fondo. Renderer.text respeta la alpha del contexto.
        const r = this.renderer;
        r.ctx.save();
        r.ctx.globalAlpha *= opacity;
        r.text(x, y, text, { size, color });
        r.ctx.restore();
    }

    clearControls() {
        this.controlsLayer.replaceChildren();
        this.controls = [];
        this.hovered = null;
        this.codeInput = null;
        this.copyField = null;
    }

    addButton(y, text, color, action) {
        const button = this.crearBoton(y, text, color, action);
        const element = document.createElement('button');
        element.type = 'button';
        element.textContent = text;
        // La representación visible del botón se dibuja en Canvas.
        // El botón real recibe foco, teclado, ratón y lector de pantalla.
        Object.assign(element.style, {
            position: 'absolute', left: '245px', top: (y - 29) + 'px',
            width: '310px', height: '58px', opacity: '0',
            pointerEvents: 'auto', cursor: 'pointer', padding: '0', margin: '0'
        });

        const control = { button, element };
        element.disabled = this.busy;
        element.addEventListener('pointerenter', () => { this.hovered = control; });
        element.addEventListener('pointerleave', () => {
            if (this.hovered === control) this.hovered = null;
        });
        element.addEventListener('click', () => this.activate(control));
        this.controls.push(control);
        this.controlsLayer.append(element);
        return control;
    }

    addCodeInput() {
        const input = document.createElement('input');
        input.type = 'text';
        input.maxLength = 6;
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.setAttribute('autocapitalize', 'characters');
        input.setAttribute('aria-label', 'Código de sala de seis caracteres');
        input.placeholder = 'CÓDIGO DE SALA';
        Object.assign(input.style, {
            position: 'absolute', left: '245px', top: '306px',
            boxSizing: 'border-box', width: '310px', height: '58px',
            borderRadius: '0', border: '2px solid ' + COLORS.join,
            background: '#0D1225', color: '#FFFFFF',
            font: 'bold 22px Arial', textAlign: 'center',
            textTransform: 'uppercase', pointerEvents: 'auto',
            boxShadow: '0 0 12px rgba(200, 107, 255, 0.18)', padding: '0 10px'
        });
        input.addEventListener('input', () => {
            const start = input.selectionStart;
            const end = input.selectionEnd;
            input.value = input.value.toUpperCase();
            if (start !== null && end !== null) input.setSelectionRange(start, end);
            if (this.status && !this.busy) this.setStatus();
        });
        this.codeInput = input;
        this.controlsLayer.append(input);
    }

    showMenu() {
        this.view = 'menu';
        this.subtitulo = 'MODO ONLINE';
        this.ySubtitulo = 280;
        this.setBusy(false);
        this.clearControls();
        this.setStatus();
        this.addButton(335, 'CREAR SALA', COLORS.create, () => this.createRoom());
        this.addButton(410, 'UNIRSE A SALA', COLORS.join, () => this.showJoin());
        this.addButton(485, 'VOLVER', COLORS.back, () => this.scenes.start('MenuScene'));
        this.controls[0].element.focus({ preventScroll: true });
    }

    showJoin(invitationCode = null) {
        this.view = 'join';
        this.subtitulo = 'UNIRSE A SALA';
        this.ySubtitulo = 280;
        this.clearControls();
        this.setStatus();
        this.addCodeInput();
        this.addButton(410, 'UNIRSE A SALA', COLORS.join, () => this.joinRoom());
        this.addButton(485, 'VOLVER', COLORS.back, () => this.showMenu());
        if (invitationCode !== null) {
            try {
                this.codeInput.value = this.scenes.rooms.normalizeCode(invitationCode);
                this.setStatus('Confirma para unirte a la sala.');
            } catch {
                this.setStatus('El enlace contiene un código de sala inválido.', COLORS.error);
            }
        }
        this.codeInput.focus({ preventScroll: true });
    }

    showLobby() {
        this.view = 'result';
        this.subtitulo = 'SALA DE ESPERA';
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
            this.addButton(395, 'COMPARTIR ENLACE', COLORS.create, () => this.shareInvitation());
            this.addButton(465, 'COPIAR CÓDIGO', COLORS.join, () => this.copyRoomCode());
            this.addButton(535, 'CERRAR SALA', COLORS.back, () => this.leaveRoom());
        } else if (layout === 'ready') {
            this.addButton(415, 'INICIAR PARTIDA', COLORS.create, () => {
                if (this.lobby.startMatch()) this.setStatus('Iniciando partida...');
                else this.setStatus('No se puede iniciar la partida.', COLORS.error);
            });
            this.addButton(500, 'CERRAR SALA', COLORS.back, () => this.leaveRoom());
        } else {
            this.addButton(465, host ? 'CERRAR SALA' : 'ABANDONAR SALA',
                COLORS.back, () => this.leaveRoom());
        }
        if (oldActive && !this.busy) {
            (this.controls.find(c => c.button.texto === oldLabel) || this.controls[0])?.element
                .focus({ preventScroll: true });
        }
    }

    lobbyStatus() {
        if (this.lobby.state === 'connecting') return 'Conectando con la sala...';
        if (this.lobby.state === 'reconnecting') return 'Reconectando con el servidor...';
        if (this.lobby.room?.ready) return this.lobby.session?.slot === 1
            ? 'Todo listo para iniciar la partida.'
            : 'Esperando que el anfitrión inicie la partida.';
        if (this.lobby.session?.slot === 2 &&
            this.lobby.room?.slots?.some(player => player.slot === 1 && !player.connected)) {
            return 'Esperando conexión del anfitrión...';
        }
        if (this.lobby.room?.playerCount === 2) return 'Esperando conexión del otro jugador...';
        return 'Esperando al otro jugador...';
    }

    announceLobby() {
        if (!this.lobby.session) return;
        const { code, slot } = this.lobby.session;
        const count = this.lobby.state === 'connected' ? this.lobby.room?.connectedCount : null;
        this.live.textContent = 'Sala ' + code + '. Jugador ' + slot + '. ' +
            (count === null ? '' : count + ' de 2 jugadores conectados. ') +
            this.lobbyStatus() + (this.lobby.persistent ? '' : ' No se puede guardar la sesión en este navegador.');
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
        this.setStatus(this.lobby.session.slot === 1 ? 'Cerrando sala...' : 'Abandonando sala...');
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
        const data = { title: 'Rift Pong', text: '¡Únete a mi sala!', url: link };
        this.setBusy(true);
        try {
            // Móvil y navegadores compatibles: selector nativo de aplicaciones.
            if (typeof navigator.share === 'function') {
                try {
                    if (typeof navigator.canShare !== 'function' || navigator.canShare(data)) {
                        await navigator.share(data);
                        if (this.isCurrentSession(session) && this.canInvite()) this.setStatus('Invitación preparada para compartir.', COLORS.text, { transient: true });
                        return;
                    }
                } catch (error) {
                    if (error?.name === 'AbortError') {
                        if (this.isCurrentSession(session) && this.canInvite()) this.setStatus('Se ha cancelado el envío.', COLORS.text, { transient: true });
                        return;
                    }
                    // Si compartir no está disponible, ofrecemos copiar el enlace.
                }
            }
            if (this.isCurrentSession(session) && this.canInvite()) await this.copyOrShow(link, 'enlace', session);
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
                height: '1px', opacity: '0', pointerEvents: 'none'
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
                ? 'Enlace copiado. Ya puedes enviarlo.'
                : 'Código de sala copiado.', COLORS.text, { transient: true });
        } else {
            this.showManualCopy(value, kind);
        }
    }

    showManualCopy(value, kind) {
        this.view = 'manual-copy';
        this.subtitulo = kind === 'enlace' ? 'COPIAR ENLACE' : 'COPIAR CÓDIGO';
        this.ySubtitulo = 280;
        this.clearControls();

        const field = document.createElement('input');
        field.type = 'text';
        field.value = value;
        field.readOnly = true;
        field.setAttribute('aria-label', kind === 'enlace' ? 'Enlace de invitación' : 'Código de sala');
        Object.assign(field.style, {
            position: 'absolute', left: '100px', top: '320px',
            boxSizing: 'border-box', width: '600px', height: '58px',
            borderRadius: '0', border: '2px solid ' + COLORS.join,
            background: '#0D1225', color: '#FFFFFF', font: 'bold 19px Arial',
            textAlign: 'center', pointerEvents: 'auto', padding: '0 12px'
        });
        this.copyField = field;
        this.controlsLayer.append(field);
        this.addButton(485, 'VOLVER', COLORS.back, () =>
            this.showLobby());
        this.setStatus('Copia el texto seleccionado (Ctrl+C o ⌘C).');
        field.focus({ preventScroll: true });
        field.select();
    }

    setBusy(busy) {
        this.busy = busy;
        for (const control of this.controls) control.element.disabled = busy;
        if (this.codeInput) this.codeInput.disabled = busy;
        if (busy) this.overlay.focus({ preventScroll: true });
    }

    activate(control) {
        if (this.busy || this.disposed || !this.controls.includes(control)) return;
        this.scenes.sound.play('click');
        control.button.accion();
    }

    async createRoom() {
        if (this.busy || this.disposed) return;
        await this.performRequest(() => this.scenes.rooms.createRoom(), false);
    }

    async joinRoom() {
        if (this.busy || this.disposed || !this.codeInput) return;
        const code = this.codeInput.value;
        try {
            this.scenes.rooms.normalizeCode(code);
        } catch {
            this.setStatus(ERROR_MESSAGES.INVALID_CODE, COLORS.error);
            this.codeInput.focus({ preventScroll: true });
            return;
        }
        await this.performRequest(() => this.scenes.rooms.joinRoom(code), true);
    }

    async performRequest(operation, joined) {
        this.setBusy(true);
        this.setStatus(joined ? 'Uniéndote a la sala...' : 'Creando sala...');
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
                ERROR_MESSAGES[error?.code] || 'No se ha podido completar la petición.',
                COLORS.error
            );
            (this.codeInput || this.controls[0]?.element)?.focus({ preventScroll: true });
        }
    }

    handleKey(event) {
        // InputManager escucha el teclado en window. Evitamos que cancele
        // las acciones nativas de los controles de esta escena.
        event.stopPropagation();

        if (this.busy) {
            if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
                event.preventDefault();
            }
            return;
        }
        if (event.repeat && ['Enter', ' ', 'Escape'].includes(event.key)) {
            event.preventDefault();
            return;
        }

        if (event.key === 'Escape') {
            event.preventDefault();
            this.activate(this.controls.at(-1));
            return;
        }

        if (event.target === this.copyField) return;

        if (event.target === this.codeInput) {
            if (event.key === 'Enter' && !event.isComposing) {
                event.preventDefault();
                this.activate(this.controls[0]);
            }
            return;
        }

        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const focusable = [
                ...(this.codeInput ? [this.codeInput] : []),
                ...(this.copyField ? [this.copyField] : []),
                ...this.controls.map(control => control.element)
            ];
            const direction = event.key === 'ArrowDown' ? 1 : -1;
            const current = focusable.indexOf(document.activeElement);
            const next = (current + direction + focusable.length) % focusable.length;
            focusable[next]?.focus({ preventScroll: true });
        }
        // Tab, Enter y Espacio conservan su funcionamiento HTML nativo.
    }

    frame(time, delta) {
        const r = this.renderer;
        this.syncOverlay();
        r.begin();
        this.update(time, delta);
        this.advanceStatus(delta);

        // Título, fondo y botones: mismo renderizado que el menú principal.
        r.text(400,105,'RIFT',{size:76,color:'#00E5FF',stroke:'#005A75',thickness:5,glow:22});
        r.text(400,180,'P O N G',{size:52,color:'#FF4F91',stroke:'#792044',thickness:4,glow:20});
        r.text(400,this.ySubtitulo,this.subtitulo,{size:20,color:COLORS.text});

        for (const control of this.controls) {
            const active = !this.busy &&
                (control === this.hovered ||
                    (document.activeElement === control.element && control.element.matches(':focus-visible')));
            this.dibujarBoton(control.button, active);
        }

        if (this.view === 'result') {
            const session = this.lobby.session;
            const room = this.lobby.room;
            if (session) {
                r.text(400,258,'CÓDIGO DE SALA',{size:16,color:COLORS.text});
                r.text(400,287,session.code,{size:31,color:'#FFFFFF',letterSpacing:5});
                r.text(400,318,'TÚ: JUGADOR ' + session.slot + ' · ' +
                    (session.slot === 1 ? 'CIAN' : 'ROSA'),{
                    size:15,color:session.slot === 1 ? '#00E5FF' : '#FF4F91'
                });
                const connected = this.lobby.state === 'connected' && room;
                const line = connected ? room.connectedCount + ' / 2 CONECTADOS · ' +
                    room.playerCount + ' / 2 PLAZAS' : 'CONTACTANDO CON LA SALA...';
                r.text(400,342,line,{size:16,color:connected && room.ready ? COLORS.create : COLORS.text});
            }
            const notice = this.status || (this.lobby.session && !this.lobby.persistent
                ? 'La sesión no se puede guardar en este navegador.' : this.lobbyStatus());
            if (notice) {
                const statusY = this.lobbyLayout === 'invite' ? 583 : this.lobbyLayout === 'ready' ? 369 : 390;
                this.drawNotice(400, statusY, notice, 15, this.status ? this.statusColor : COLORS.text,
                    this.status ? this.statusOpacity : 1);
            }
        } else if (this.status) {
            this.drawNotice(400, 545, this.status, 17, this.statusColor, this.statusOpacity);
        }

        r.canvas.style.cursor = this.busy ? 'wait' : 'default';
    }

    press(point) {
        // Los botones HTML reciben normalmente los clics. Este respaldo
        // conserva la interacción mediante Canvas en los bordes.
        if (this.busy || !point) return;
        const control = this.controls.find(item => this.contiene(item.button, point));
        if (control) this.activate(control);
    }

    destroy() {
        this.disposed = true;
        this.overlay?.remove();
        this.renderer.canvas.style.cursor = 'default';
        this.controls = [];
        this.lobby?.removeEventListener('change', this.lobbyListener);
        this.lobby?.removeEventListener('matchchange', this.matchListener);
        this.lobby?.removeEventListener('matcherror', this.matchErrorListener);
    }
}
