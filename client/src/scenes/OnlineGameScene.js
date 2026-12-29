import { consumePause,controlsText } from '../accessibility/Preferences.mjs';
import { language, t } from '../i18n/LanguageManager.mjs';
import { GameScene } from './GameScene.js';
import { playerName, fitLabel } from '../rendering/PlayerLabels.mjs';
import { PaddlePrediction } from '../network/PaddlePrediction.mjs';
import { SnapshotInterpolator, lerp, interpolateBall } from '../network/SnapshotInterpolator.mjs';

const color = slot => slot === 1 ? 0x00e5ff : 0xff4f91;
const CSS = slot => slot === 1 ? '#00E5FF' : '#FF4F91';

// Se reutiliza la arena local. El servidor es autoritativo; el cliente
// únicamente predice la representación de su propia pala.
export class OnlineGameScene extends GameScene {
    create() {
        this.lobby = this.scenes.lobby;
        if (!this.lobby.session || !this.lobby.match) {
            this.scenes.start('OnlineScene');
            return;
        }
        if (this.lobby.match.phase === 'finished') {
            this.scenes.start('OnlineResultScene');
            return;
        }
        super.create({ numeroJugadores: 2, modoJuego: 'online' });
        this.slot = this.lobby.session.slot;
        this.prediction = new PaddlePrediction();
        this.resetPredictionOnSnapshot = true;
        this.pauseHeld = this.pausePressed();
        this.timeline = new SnapshotInterpolator();
        this.lastVisualSnapshot = null;
        this.lastInput = null;
        this.lastSent = -Infinity;
        this.lastSnapshot = null;
        this.connected = this.lobby.state === 'connected';
        this.leaving = false;
        this.playerLabels = [];
        for (const slot of [1, 2]) {
            const name = playerName(this.lobby.room, slot);
            this.playerLabels.push(this.label(slot === 1 ? 310 : 490, 12, name,
                fitLabel(this.renderer, name, 15, 166), CSS(slot)).setDepth(16));
        }
        this.info = this.label(400, 578, this.controlsHint(), 15, CSS(this.slot)).setDepth(16);
        this.info.args[1].maxWidth=730;
        this.playerLabels.forEach(node=>node.args[1].maxWidth=166);
        this.createStatusPanel();
        this.matchListener = e => {
            if (e.detail) this.receive(e.detail);
            else this.scenes.start('OnlineScene', { notice: this.lobby.matchNotice });
        };
        this.roomListener = () => {
            if (this.leaving) return;
            if (!this.lobby.session) {
                this.scenes.start('OnlineScene', { notice: this.lobby.notice });
                return;
            }
            const connected = this.lobby.state === 'connected';
            if (connected !== this.connected) {
                this.connected = connected;
                this.timeline.reset();
                this.lastInput = null;
                this.resetPredictionOnSnapshot = true;
                if (connected) this.lastSent = -Infinity;
            }
            this.syncPausePanel();
        };
        this.errorListener = e => { this.infoError = true; this.info.setText(e.detail); };
        this.lobby.addEventListener('matchchange', this.matchListener);
        this.lobby.addEventListener('change', this.roomListener);
        this.lobby.addEventListener('matcherror', this.errorListener);
        this.receive(this.lobby.match, false);
    }

    controlsHint() {
        const name=playerName(this.lobby.room,this.slot);
        return this.scenes.accessibility ? t('access.controls',{name,keys:controlsText(this.scenes.accessibility,'online')}) : t('player.controls',{name});
    }
    label(x, y, text, size, tint = '#FFFFFF') {
        return this.add.text(x, y, text, {
            fontFamily: 'Arial', fontSize: size + 'px', fontStyle: 'bold', color: tint
        }).setResolution(2).setOrigin(0.5);
    }

    panel(width, height, depth, tint = 0x8FAEFF) {
        const panel = this.add.container(400, 300).setDepth(depth);
        const bg = this.add.rectangle(0, 0, width, height, 0x0D1225, 0.97);
        const frame = this.add.graphics();
        frame.lineStyle(6, tint, 0.10).strokeRect(-width / 2, -height / 2, width, height);
        frame.lineStyle(2, tint, 0.85).strokeRect(-width / 2, -height / 2, width, height);
        panel.add([bg, frame]);
        return panel.setVisible(false);
    }

    crearMenuPausa() {
        // Mismo fondo, azul acero y esquinas reforzadas que la pausa local.
        this.menuPausa = this.add.container(400, 300).setDepth(100);
        const shade = this.add.rectangle(0, 0, 800, 600, 0x000000, 0.8).setInteractive();
        const width = 430, height = 410, tint = 0x8FAEFF;
        const left = -width / 2, right = width / 2, top = -height / 2, bottom = height / 2;
        const bg = this.add.rectangle(0, 0, width, height, 0x0D1225, 0.97);
        const frame = this.add.graphics();
        frame.lineStyle(10, tint, 0.08).strokeRect(left, top, width, height);
        frame.lineStyle(2, tint, 0.85).strokeRect(left, top, width, height);
        frame.lineStyle(4, tint, 1);
        for (const [x, y, sx, sy] of [
            [left, top, 1, 1], [right, top, -1, 1],
            [left, bottom, 1, -1], [right, bottom, -1, -1]
        ]) {
            frame.lineBetween(x, y, x + sx * 42, y);
            frame.lineBetween(x, y, x, y + sy * 32);
        }

        this.pauseTitle = this.label(0, -145, t('button.pause'), 48, '#8FAEFF')
            .setShadow(0, 0, '#8FAEFF', 15);
        this.pauseText = this.label(0, -87, '', 18);
        this.pauseHint = this.label(0, -61, '', 15, '#AABBDD');
        this.continueButton = this.crearBoton(0, -5, t('button.continue'),
            '#66E8A5', '#66E8A5', () => this.resumeMatch(), 310);
        this.settingsButton = this.crearBoton(0, 70, t('button.settings'),
            '#8FAEFF', '#8FAEFF', () => this.openSettings(), 310);
        this.leaveButton = this.crearBoton(0, 145,
            this.lobby.session.slot === 1 ? t('button.closeRoom') : t('button.leaveRoom'),
            '#FFB454', '#FFB454', () => this.leaveMatch(), 310);
        this.menuPausa.add([
            shade, bg, frame, this.pauseTitle, this.pauseText, this.pauseHint,
            this.continueButton, this.settingsButton, this.leaveButton
        ]);
        this.menuPausa.setVisible(false);
    }

    waitingForPlayers() {
        return !this.connected || !this.lobby.room?.ready || this.lastSnapshot?.phase === 'waiting';
    }

    syncPausePanel() {
        const s = this.lastSnapshot;
        if (!s) return;
        const waiting = s.phase !== 'finished' && this.waitingForPlayers();
        const paused = s.phase === 'paused';
        const show = waiting || paused;
        // La pausa es un estado confirmado por el servidor, no local.
        this.enPausa = show;
        this.menuPausa.setVisible(show);
        this.botonPausa.setVisible(!show && s.phase !== 'finished');
        if (!show) {
            // Si el rival continúa, la cuenta atrás de servidor nos devuelve
            // automáticamente a la arena, incluso desde configuración.
            if (this.scenes.suspended === this) this.scenes.closeTemporary();
            this.syncKeyboardPause();
            return;
        }

        this.pauseText.setText(waiting
            ? (!this.connected ? t('lobby.reconnectingShort') : t('lobby.waitPlayerShort'))
            : (s.pausedBy === this.slot ? t('game.pausedSelf') : t('game.pausedOther', { name: playerName(this.lobby.room, s.pausedBy) })));
        this.pauseHint.setText(waiting
            ? (s.pausedBy !== null ? t('game.pausePreserved') : t('game.suspended'))
            : t('game.resumeHint'));
        this.continueButton.setVisible(!waiting);
        this.settingsButton.y = waiting ? 15 : 70;
        this.leaveButton.y = waiting ? 90 : 145;
        this.syncKeyboardPause();
    }

    createStatusPanel() {
        this.statusPanel = this.panel(470, 160, 70);
        this.statusTitle = this.label(0, -25, '', 30, '#8FAEFF');
        this.statusText = this.label(0, 28, '', 18);
        this.statusPanel.add([this.statusTitle, this.statusText]);
    }

    pausePressed() {
        return consumePause(this.input,this.scenes.accessibility,['online']);
    }

    alternarPausa() {
        if (this.leaving || this.waitingForPlayers()) return;
        if (this.lastSnapshot?.phase === 'paused') this.resumeMatch();
        else if (['playing', 'countdown'].includes(this.lastSnapshot?.phase)) this.lobby.requestPause();
    }

    openSettings() {
        if (this.leaving || !this.enPausa || this.scenes.current !== this) return;
        this.scenes.openTemporary('SettingsScene');
    }

    onReturn() {
        if (this.renderedLanguage !== language.current) {
            this.refreshLanguage();
            this.pauseTitle.setText(t('button.pause'));
            for (const [button, key] of [[this.continueButton, 'button.continue'],
                [this.settingsButton, 'button.settings'],
                [this.leaveButton, this.slot === 1 ? 'button.closeRoom' : 'button.leaveRoom']])
                button.children.at(-1).setText(t(key));
            this.playerLabels.forEach((label, index) => {
                const name = playerName(this.lobby.room, index + 1);
                label.setText(name);
                label.args[1].fontSize = fitLabel(this.renderer, name, 15, 166) + 'px';
            });
            this.info.setText(this.infoError && this.lobby.matchNotice ? this.lobby.matchNotice :
                this.controlsHint());
            this.statusText.setText(t('game.prepare'));
            this.syncPausePanel();
        }
        // Consumir ambas teclas si están pulsadas al volver de configuración.
        this.pauseHeld = this.pausePressed();
        if(!this.infoError)this.info.setText(this.controlsHint());
        this.lastInput = null;
        this.lastSent = -Infinity;
    }

    resumeMatch() {
        if (this.leaving || this.waitingForPlayers()) return;
        this.lobby.resumeMatch();
    }

    async leaveMatch() {
        if (this.leaving) return;
        this.leaving = true;
        this.lobby.sendInput(0);
        await this.lobby.leave();
        if (this.scenes.current === this) this.scenes.start('OnlineScene', { notice: this.lobby.notice });
    }

    receive(snapshot, effects = true) {
        const previous = this.lastSnapshot;
        const phaseChanged = !previous || previous.id !== snapshot.id || previous.phase !== snapshot.phase;
        const reset = phaseChanged || this.resetPredictionOnSnapshot;
        if (reset) {
            if (this.resetPredictionOnSnapshot || !previous || previous.id !== snapshot.id ||
                this.lastVisualSnapshot?.ball.version !== snapshot.ball.version)
                this.historialPelota = [];
            this.prediction.reset(snapshot.paddles[this.slot - 1]);
            this.resetPredictionOnSnapshot = false;
            this.lastInput = null;
            this.lastSent = -Infinity;
        }
        this.lastSnapshot = snapshot;
        // Mantener los cambios de fase inmediatos. Durante el juego no
        // mover la pelota ni la pala rival al recibir cada paquete: el
        // reloj de reproducción decidirá cuándo mostrar esos estados.
        const immediate = reset || snapshot.phase !== 'playing';
        if (immediate) {
            this.timeline.reset(snapshot);
            this.apply(snapshot);
        } else {
            this.timeline.push(snapshot, effects);
        }
        this.syncPausePanel();
        if (effects) {
            if (previous && ['playing', 'countdown'].includes(previous.phase) && snapshot.phase === 'paused') {
                this.scenes.sound.play('pause');
            } else if (previous?.phase === 'paused' && snapshot.phase === 'countdown') {
                this.scenes.sound.play('resume');
            }
            if (immediate) for (const e of snapshot.events) this.playEvent(e, snapshot);
            if (previous?.phase !== 'finished' && snapshot.phase === 'finished' && snapshot.winner === this.slot)
                this.scenes.sound.play('victory');
        }
        // La pausa y reconexión no esperan al búfer y congelan efectos.
        if (reset && snapshot.phase !== 'playing') {
            this.dibujarPortales();
            this.actualizarDestellos(0);
            this.actualizarVisuales(0);
        }
        if (snapshot.phase === 'finished') this.scenes.start('OnlineResultScene');
    }

    playEvent(e, snapshot) {
        switch (e.type) {
            case 'wall': this.scenes.sound.play('wall'); break;
            case 'paddle':
                this.scenes.sound.play('paddle');
                if (e.slot === 1) this.brilloPala1 = 1;
                else this.brilloPala2 = 1;
                this.crearParticulas(e.x, e.y, color(e.slot), 10);
                break;
            case 'point':
                if (snapshot.scores[e.slot - 1] < 10) this.scenes.sound.play('point');
                if (e.slot === 1) this.brilloPuntos1 = 1;
                else this.brilloPuntos2 = 1;
                this.crearParticulas(e.slot === 1 ? 780 : 20, e.y, color(e.slot), 25);
                break;
            case 'portalOpen': this.scenes.sound.play('portalOpen'); break;
            case 'portalClose': this.scenes.sound.play('portalClose'); break;
            case 'teleport':
                this.scenes.sound.play('teleport');
                for (const p of [e.entry, e.exit]) {
                    this.crearDestello(p.x, p.y, color(p.owner));
                    this.crearParticulas(p.x, p.y, color(p.owner), 18);
                }
                break;
        }
    }

    apply(snapshot) {
        // Solo cuando comienza, se suspende, finaliza o recupera.
        this.pala.y = snapshot.paddles[0];
        this.pala2.y = snapshot.paddles[1];
        this.pelota.x = snapshot.ball.x;
        this.pelota.y = snapshot.ball.y;
        this.applyVisualState(snapshot);
    }

    samePortals(a, b) {
        return a.length === b.length && a.every((p, i) =>
            p.owner === b[i].owner && p.x === b[i].x && p.y === b[i].y);
    }

    applyVisualState(snapshot) {
        if (this.lastVisualSnapshot?.ball.version !== snapshot.ball.version)
            this.historialPelota = [];
        [this.puntos1, this.puntos2] = snapshot.scores;
        this.textoPuntos1.setText(this.puntos1);
        this.textoPuntos2.setText(this.puntos2);
        if (this.portales.length !== snapshot.portals.length || this.portales.some((p, i) =>
            p.propietario !== snapshot.portals[i].owner ||
            p.x !== snapshot.portals[i].x || p.y !== snapshot.portals[i].y)) {
            for (const p of this.portales) p.grafico.destroy();
            this.portales = snapshot.portals.map(p => ({
                x: p.x, y: p.y, propietario: p.owner, color: color(p.owner),
                grafico: this.add.graphics().setDepth(5)
            }));
        }
        this.animacionPortales = snapshot.portalAge / 1000;
        this.lastVisualSnapshot = snapshot;
    }

    interpolate(delta) {
        const render = this.timeline.advance(delta);
        if (!render) return;
        const { from, to, alpha, crossed, skipped } = render;
        if (skipped) this.historialPelota = [];
        if (this.lastVisualSnapshot !== from) this.applyVisualState(from);

        // Reproducir cambios discretos y sonidos al mostrar su tick,
        // manteniendo el marcador y el teletransporte coherentes.
        for (const item of crossed) {
            if (item.effects)
                for (const event of item.snapshot.events) this.playEvent(event, item.snapshot);
        }

        if (this.slot !== 1) this.pala.y = lerp(from.paddles[0], to.paddles[0], alpha);
        if (this.slot !== 2) this.pala2.y = lerp(from.paddles[1], to.paddles[1], alpha);
        const ball = interpolateBall(from, to, alpha);
        this.pelota.x = ball.x;
        this.pelota.y = ball.y;
        // La animación de portal también avanza a ritmo de renderizado,
        // no en pequeñas sacudidas de una instantánea a otra.
        this.animacionPortales = (this.samePortals(from.portals, to.portals)
            ? lerp(from.portalAge, to.portalAge, alpha) : from.portalAge) / 1000;
    }

    update(time, delta) {
        if (!this.lastSnapshot) return;
        const s = this.lastSnapshot;
        const pause = this.pausePressed();
        if (pause && !this.pauseHeld) this.alternarPausa();
        this.pauseHeld = pause;

        const playing = !this.resetPredictionOnSnapshot && !this.enPausa && !this.leaving && !this.waitingForPlayers() && s.phase === 'playing';
        if (playing) {
            const direction = this.direction('online',this.slot===1?this.pala:this.pala2);
            if (direction !== this.lastInput || time - this.lastSent >= 50) {
                if (this.lobby.sendInput(direction)) {
                    this.lastInput = direction;
                    this.lastSent = time;
                }
            }
            this.interpolate(delta);
            const own = this.slot === 1 ? this.pala : this.pala2;
            own.y = this.prediction.advance(s.paddles[this.slot - 1],
                this.lastInput === direction ? direction : 0, delta);
        } else {
            this.lastInput = null;
        }

        this.statusPanel.setVisible(!this.enPausa && s.phase === 'countdown');
        this.statusTitle.setText(String(Math.max(1, Math.ceil(s.countdown / 1000))));
        this.statusText.setText(t('game.prepare'));
        // Como en local, durante pausa, reconexión y cuenta atrás se
        // mantienen congelados el rastro, partículas y animación de arena.
        if (!playing) return;
        this.dibujarPortales();
        this.actualizarDestellos(delta);
        this.actualizarVisuales(delta);
    }

    destroy() {
        super.destroy();
        this.lobby?.sendInput(0);
        this.lobby?.removeEventListener('matchchange', this.matchListener);
        this.lobby?.removeEventListener('change', this.roomListener);
        this.lobby?.removeEventListener('matcherror', this.errorListener);
    }
}
