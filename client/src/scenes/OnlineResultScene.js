import { VictoryScene } from './VictoryScene.js';
import { advanceNoticeFade } from '../rendering/NoticeFade.mjs';

const color = slot => slot === 1 ? '#00E5FF' : '#FF4F91';
const COLORS = Object.freeze({ next: '#66E8A5', lobby: '#C86BFF', leave: '#FFB454', text: '#B6A6C5' });

// Pantalla individual online. Reutiliza el fondo y los botones de la
// victoria local, sin modificar aquella escena ni ejecutar sus acciones.
export class OnlineResultScene extends VictoryScene {
    create() {
        this.lobby = this.scenes.lobby;
        const s = this.lobby.match;
        this.disposed = false;
        this.leaving = false;
        this.pending = null;
        this.controls = [];
        this.reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
        this.statusElapsed = null;
        this.status = '';
        if (!this.lobby.session || !s) {
            this.scenes.start('OnlineScene');
            return;
        }
        if (s.phase !== 'finished') {
            this.scenes.start('OnlineGameScene');
            return;
        }
        this.matchId = s.id;
        this.slot = this.lobby.session.slot;
        this.won = s.winner === this.slot;
        this.resultText = this.won ? 'VICTORIA' : 'DERROTA';
        this.score = [s.scores[this.slot - 1], s.scores[2 - this.slot]];
        this.tint = color(this.slot);
        this.tiempoVisual = 0;
        this.crearFondo();
        this.createResult();
        this.createOverlay();
        this.rematchButton = this.addAction(376, 'REVANCHA', COLORS.next, () => this.requestRematch());
        this.backButton = this.addAction(453, 'VOLVER A LA SALA', COLORS.lobby, () => this.backToLobby());
        this.leaveButton = this.addAction(530, this.slot === 1 ? 'CERRAR SALA' : 'ABANDONAR SALA',
            COLORS.leave, () => this.leaveRoom());

        this.matchListener = e => {
            if (this.disposed || this.leaving) return;
            if (!e.detail) {
                this.scenes.start('OnlineScene', { notice: this.lobby.matchNotice });
            } else if (e.detail.id !== this.matchId || e.detail.phase !== 'finished') {
                this.scenes.start(e.detail.phase === 'finished' ? 'OnlineResultScene' : 'OnlineGameScene');
            } else {
                this.pending = null;
                this.refresh();
            }
        };
        this.roomListener = () => {
            if (this.disposed || this.leaving) return;
            if (!this.lobby.session) {
                this.scenes.start('OnlineScene', { notice: this.lobby.notice });
                return;
            }
            if (this.lobby.state !== 'connected' || !this.lobby.room?.ready) this.pending = null;
            this.refresh();
        };
        this.errorListener = e => {
            this.pending = null;
            this.refresh(e.detail);
        };
        this.lobby.addEventListener('matchchange', this.matchListener);
        this.lobby.addEventListener('change', this.roomListener);
        this.lobby.addEventListener('matcherror', this.errorListener);

        this.refresh();
        this.focusFirst();
    }

    label(x, y, value, size, tint = '#FFFFFF', weight = 'bold') {
        return this.add.text(x, y, value, {
            fontFamily: 'Arial', fontSize: size + 'px', fontStyle: weight, color: tint
        }).setResolution(2).setOrigin(0.5).setDepth(5);
    }

    createResult() {
        this.label(400, 45, 'PARTIDA FINALIZADA', 23, COLORS.text);
        const line = this.add.graphics().setDepth(3);
        line.lineStyle(6, 0xC86BFF, 0.08).lineBetween(350, 70, 450, 70);
        line.lineStyle(2, 0xC86BFF, 0.8).lineBetween(350, 70, 450, 70);

        const w = 450, h = 223, top = 87, left = 400 - w / 2;
        const right = left + w, bottom = top + h;
        const tint = parseInt(this.tint.slice(1), 16);
        this.add.rectangle(400, top + h / 2, w, h, 0x0D1225, 0.97).setDepth(2);
        const frame = this.add.graphics().setDepth(3);
        frame.lineStyle(10, tint, 0.07).strokeRect(left, top, w, h);
        frame.lineStyle(2, tint, 0.7).strokeRect(left, top, w, h);
        frame.lineStyle(4, tint, 1);
        for (const [x, y, sx, sy] of [
            [left, top, 1, 1], [right, top, -1, 1], [left, bottom, 1, -1], [right, bottom, -1, -1]
        ]) {
            frame.lineBetween(x, y, x + sx * 42, y);
            frame.lineBetween(x, y, x, y + sy * 30);
        }

        // Emojis nativos, igual que el trofeo de VictoryScene.
        this.icon = this.label(400, 135, this.won ? '🏆' : '🥈', 49, '#FFFFFF', 'normal')
            .setShadow(0, 0, this.tint, 12);
        this.title = this.label(400, 193, this.resultText, 41, this.tint)
            .setShadow(0, 0, this.tint, 9);
        // Marcador desde la perspectiva de cada jugador, con etiquetas.
        this.label(338, 254, String(this.score[0]), 34, this.tint);
        this.label(400, 254, '–', 24, COLORS.text);
        this.label(462, 254, String(this.score[1]), 34, color(3 - this.slot));
        this.label(338, 285, 'TÚ', 15, this.tint);
        this.label(462, 285, 'RIVAL', 15, color(3 - this.slot));
        this.statusLabel = this.label(400, 330, '', 16, COLORS.text);
    }

    createOverlay() {
        // Controles HTML reales, como los de la sala de espera; el
        // aspecto de los botones sigue siendo el Canvas original.
        this.overlay = document.createElement('section');
        this.overlay.tabIndex = -1;
        this.overlay.setAttribute('aria-label', this.resultText + '. Marcador: ' +
            this.score[0] + ' a ' + this.score[1] + '.');
        Object.assign(this.overlay.style, {
            position: 'fixed', width: '800px', height: '600px', transformOrigin: 'top left',
            pointerEvents: 'none', outline: 'none', zIndex: '10'
        });
        this.live = document.createElement('div');
        this.live.setAttribute('role', 'status');
        this.live.setAttribute('aria-live', 'polite');
        this.live.setAttribute('aria-atomic', 'true');
        Object.assign(this.live.style, {
            position: 'absolute', width: '1px', height: '1px', overflow: 'hidden',
            clipPath: 'inset(50%)', whiteSpace: 'nowrap'
        });
        this.overlay.append(this.live);
        this.overlay.addEventListener('keydown', e => this.handleKey(e));
        document.body.append(this.overlay);
        this.syncOverlay();
    }

    syncOverlay() {
        const rect = this.renderer.canvas.getBoundingClientRect();
        const key = [rect.left, rect.top, rect.width, rect.height].join(':');
        if (key === this.overlayRect) return;
        this.overlayRect = key;
        Object.assign(this.overlay.style, {
            left: rect.left + 'px', top: rect.top + 'px',
            transform: 'scale(' + rect.width / 800 + ', ' + rect.height / 600 + ')'
        });
    }

    addAction(y, text, tint, action) {
        const node = this.crearBoton(400, y, text, tint, action);
        const bg = node.children[0];
        const element = document.createElement('button');
        element.type = 'button';
        element.textContent = text;
        Object.assign(element.style, {
            position: 'absolute', left: '245px', top: (y - 29) + 'px',
            width: '310px', height: '58px', opacity: '0',
            pointerEvents: 'auto', cursor: 'pointer', padding: '0', margin: '0'
        });
        const control = { node, bg, element, action };
        const activate = () => {
            if (!this.disposed && !element.disabled) {
                this.scenes.sound.play('click');
                action();
            }
        };
        bg.on('pointerdown', activate);
        element.addEventListener('click', activate);
        element.addEventListener('pointerenter', () => { if (!element.disabled) bg.handlers.pointerover?.(); });
        element.addEventListener('pointerleave', () => {
            if (document.activeElement !== element) bg.handlers.pointerout?.();
        });
        element.addEventListener('focus', () => { if (!element.disabled) bg.handlers.pointerover?.(); });
        element.addEventListener('blur', () => bg.handlers.pointerout?.());
        this.overlay.append(element);
        this.controls.push(control);
        return control;
    }

    setControl(control, enabled, text = null) {
        // Habilitación idéntica en la capa HTML y el respaldo Canvas.
        control.element.disabled = !enabled;
        control.bg.input.enabled = enabled;
        if (!enabled) control.bg.handlers.pointerout?.();
        const label = control.node.children.at(-1);
        label.setAlpha(enabled ? 1 : 0.6);
        if (text !== null && text !== control.element.textContent) {
            control.element.textContent = text;
            label.setText(text);
        }
    }

    refresh(error = '') {
        const s = this.lobby.match;
        if (this.disposed || !s || s.id !== this.matchId) return;
        const active = this.lobby.state === 'connected';
        const ready = active && this.lobby.room?.ready;
        const voted = s.rematchReady[this.slot - 1];
        const other = s.rematchReady[2 - this.slot];
        const blocked = this.leaving || this.pending === 'back';
        const previousFocus = this.controls.find(c => c.element === document.activeElement);
        this.setControl(this.rematchButton, ready && !blocked && !voted && this.pending !== 'rematch',
            voted || this.pending === 'rematch' ? 'REVANCHA SOLICITADA' : 'REVANCHA');
        this.setControl(this.backButton, active && !blocked);
        this.setControl(this.leaveButton, !this.leaving);
        let status = '';
        if (this.leaving) status = this.slot === 1 ? 'Cerrando sala...' : 'Abandonando sala...';
        else if (error) status = error;
        else if (this.pending === 'back') status = 'Volviendo a la sala de espera...';
        else if (!ready) status = active ? 'Esperando conexión del otro jugador...' : 'Reconectando con el servidor...';
        else if (voted || this.pending === 'rematch') status = 'Esperando a que el otro jugador acepte…';
        else if (other) status = 'El otro jugador solicita revancha.';
        else status = '¿Otra partida?';
        if (this.status !== status) {
            this.status = status;
            this.statusElapsed = status === '¿Otra partida?' ? 0 : null;
            this.statusLabel.setText(status).setAlpha(1);
            this.live.textContent = status;
        }
        if (previousFocus?.element.disabled) this.focusFirst();
    }

    advanceStatus(delta) {
        if (this.statusElapsed === null) return;
        const next = advanceNoticeFade(this.statusElapsed, delta, this.reduceMotion);
        this.statusElapsed = next.done ? null : next.elapsed;
        this.statusLabel.setAlpha(next.opacity);
        // No borrar this.status: si llega otro estado idéntico, no reaparece.
        if (next.done) this.live.textContent = '';
    }

    focusFirst() {
        const control = this.controls.find(c => !c.element.disabled);
        (control?.element || this.overlay)?.focus({ preventScroll: true });
    }

    requestRematch() {
        if (this.rematchButton.element.disabled) return;
        if (this.lobby.requestRematch()) {
            this.pending = 'rematch';
            this.refresh();
        } else this.refresh('No se ha podido solicitar la revancha.');
    }

    backToLobby() {
        if (this.backButton.element.disabled) return;
        if (this.lobby.returnToLobby()) {
            this.pending = 'back';
            this.refresh();
        } else this.refresh('No se ha podido volver a la sala.');
    }

    async leaveRoom() {
        if (this.leaving || this.disposed) return;
        this.leaving = true;
        this.refresh();
        await this.lobby.leave();
        if (this.scenes.current === this) this.scenes.start('OnlineScene', { notice: this.lobby.notice });
    }

    handleKey(event) {
        event.stopPropagation();
        if (event.repeat && ['Enter', ' ', 'Escape'].includes(event.key)) {
            event.preventDefault();
            return;
        }
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const list = this.controls.filter(c => !c.element.disabled);
            if (!list.length) return;
            const i = list.findIndex(c => c.element === document.activeElement);
            const next = i < 0 ? 0 : (i + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
            list[next].element.focus({ preventScroll: true });
        }
    }

    frame(time, delta, pointer) {
        this.syncOverlay();
        this.advanceStatus(delta);
        super.frame(time, delta, pointer);
    }

    destroy() {
        this.disposed = true;
        this.overlay?.remove();
        this.renderer.canvas.style.cursor = 'default';
        this.lobby?.removeEventListener('matchchange', this.matchListener);
        this.lobby?.removeEventListener('change', this.roomListener);
        this.lobby?.removeEventListener('matcherror', this.errorListener);
    }
}
