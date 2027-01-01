import { AccessibilityPreferences } from '../src/accessibility/Preferences.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { language } from '../src/i18n/LanguageManager.mjs';
import { readFile } from 'node:fs/promises';
import { PaddlePrediction } from '../src/network/PaddlePrediction.mjs';
import { SnapshotInterpolator, interpolateBall } from '../src/network/SnapshotInterpolator.mjs';

// El frontend .js es ESM para Webpack; esta carga permite probar las clases
// reales de las escenas en Node sin instalar un navegador o dependencias.
const read = file => readFile(new URL(file, import.meta.url), 'utf8');
const dataURL = source => 'data:text/javascript;base64,' + Buffer.from(source.replaceAll(
    "'../i18n/LanguageManager.mjs'", JSON.stringify(new URL('../src/i18n/LanguageManager.mjs', import.meta.url).href)
).replaceAll("'../ui/KeyboardControls.mjs'", JSON.stringify(new URL('../src/ui/KeyboardControls.mjs', import.meta.url).href)).replaceAll("'../accessibility/Preferences.mjs'", JSON.stringify(new URL('../src/accessibility/Preferences.mjs', import.meta.url).href)).replaceAll("'../accessibility/AccessibilityPanel.mjs'", JSON.stringify(new URL('../src/accessibility/AccessibilityPanel.mjs', import.meta.url).href)).replaceAll("'../rendering/PlayerLabels.mjs'", JSON.stringify(new URL('../src/rendering/PlayerLabels.mjs', import.meta.url).href))).toString('base64');
const canvasURL = dataURL(await read('../src/rendering/CanvasScene.js'));
const gameURL = dataURL((await read('../src/scenes/GameScene.js'))
    .replace("'../rendering/CanvasScene.js'", JSON.stringify(canvasURL))
    .replace("'../core/ObjectPool.mjs'", JSON.stringify(new URL('../src/core/ObjectPool.mjs', import.meta.url).href))
    .replace("'../../../shared/PongPhysics.cjs'", JSON.stringify(new URL('../../shared/PongPhysics.cjs', import.meta.url).href))
    .replace("'../../../shared/PortalPhysics.cjs'", JSON.stringify(new URL('../../shared/PortalPhysics.cjs', import.meta.url).href))
    .replace("import modeloV4 from './RiftPongAI_v4_3.json';", 'const modeloV4 = ' + await read('../src/scenes/RiftPongAI_v4_3.json') + ';'));
const { GameScene } = await import(gameURL);
const labelsURL = JSON.stringify(new URL('../src/rendering/PlayerLabels.mjs', import.meta.url).href);
const { OnlineGameScene } = await import(dataURL((await read('../src/scenes/OnlineGameScene.js'))
    .replace("'./GameScene.js'", JSON.stringify(gameURL))
    .replace("'../rendering/PlayerLabels.mjs'", labelsURL)
    .replace("'../network/PaddlePrediction.mjs'", JSON.stringify(new URL('../src/network/PaddlePrediction.mjs', import.meta.url).href))
    .replace("'../network/SnapshotInterpolator.mjs'", JSON.stringify(new URL('../src/network/SnapshotInterpolator.mjs', import.meta.url).href))));
const victoryURL = dataURL((await read('../src/scenes/VictoryScene.js'))
    .replace("'../rendering/CanvasScene.js'", JSON.stringify(canvasURL)));
const { VictoryScene } = await import(victoryURL);
const noticeURL = JSON.stringify(new URL('../src/rendering/NoticeFade.mjs', import.meta.url).href);
const { OnlineResultScene } = await import(dataURL((await read('../src/scenes/OnlineResultScene.js'))
    .replace("'./VictoryScene.js'", JSON.stringify(victoryURL))
    .replace("'../rendering/PlayerLabels.mjs'", labelsURL)
    .replace("'../rendering/NoticeFade.mjs'", noticeURL)
    .replace("'../rendering/PlayerLabels.mjs'", labelsURL)));
const { SceneManager } = await import(dataURL(await read('../src/core/SceneManager.js')));
const menuURL = dataURL(await read('../src/scenes/MenuScene.js'));
const { MenuScene } = await import(menuURL);
const { SettingsScene } = await import(dataURL((await read('../src/scenes/SettingsScene.js'))
    .replace("'./MenuScene.js'", JSON.stringify(menuURL))));
const entryURL = dataURL((await read('../src/scenes/EntryScene.js'))
    .replace("'./MenuScene.js'", JSON.stringify(menuURL)));
const { LocalSetupScene } = await import(dataURL((await read('../src/scenes/LocalSetupScene.js'))
    .replace("'./EntryScene.js'", JSON.stringify(entryURL))));
const { OnlineScene } = await import(dataURL((await read('../src/scenes/OnlineScene.js'))
    .replace("'./EntryScene.js'", JSON.stringify(entryURL))
    .replace("'../rendering/NoticeFade.mjs'", noticeURL)
    .replace("'../rendering/PlayerLabels.mjs'", labelsURL)));

function snapshot(phase = 'playing', change = {}) {
    return {
        id: 'm1', tick: 0, phase, countdown: phase === 'countdown' ? 3000 : 0,
        pausedBy: phase === 'paused' ? 2 : null,
        scores: [0, 0], paddles: [300, 300],
        ball: { x: 400, y: 300, version: 0 },
        portals: [], portalAge: 0, events: [], ...change
    };
}

function setup(slot = 1, phase = 'playing') {
    // Solo se simulan las fronteras de navegador/transporte; las escenas y
    // el gestor de navegación son los reales.
    globalThis.window = new EventTarget();
    const renderer = { canvas: { style: {} }, graphics: () => ({}) };
    const manager = new SceneManager(renderer);
    const lobby = new EventTarget();
    const inputs = [];
    const keys = new Set();
    Object.assign(lobby, {
        state: 'connected', session: { slot }, room: { ready: true },
        match: snapshot(phase),
        sendInput(direction) { inputs.push(direction); return true; },
        requestPause() { return true; }, resumeMatch() { return true; }
    });
    const input = { isDown: key => keys.has(key) };
    manager.lobby = lobby;
    manager.sound = { play() {} };
    manager.settings = {
        volume: 50, enabled: true, chatEnabled: true,
        setVolume(value) { this.volume = Math.round(value); this.enabled = this.volume > 0; },
        setEnabled(value) { this.enabled = value; },
        setChatEnabled(value) { this.chatEnabled = value; }
    };
    manager.register('GameScene', () => new GameScene(renderer, manager, input));
    manager.register('OnlineGameScene', () => new OnlineGameScene(renderer, manager, input));
    manager.register('VictoryScene', () => new VictoryScene(renderer, manager, input));
    manager.register('SettingsScene', () => new SettingsScene(renderer, manager));
    manager.register('OnlineScene', () => ({ create() {} }));
    const push = value => {
        lobby.match = value;
        lobby.dispatchEvent(new CustomEvent('matchchange', { detail: value }));
    };
    return { manager, lobby, inputs, keys, push };
}

test('Predicción de pala: inmediata, limitada, frenado y reconciliación', () => {
    const p = new PaddlePrediction(300);
    assert.equal(p.advance(300, -1, 16), 295.2);
    for (let i = 0; i < 40; i++) p.advance(300, -1, 16);
    assert.equal(p.y, 255);
    assert.equal(p.advance(275, 0, 16), 255);
    for (let i = 0; i < 50; i++) p.advance(275, 0, 16);
    assert.equal(p.y, 275);
    p.reset(50);
    assert.equal(p.advance(50, -1, 50), 50);
    p.reset(550);
    assert.equal(p.advance(550, 1, 50), 550);
});

test('Online: la pala propia responde sin esperar el paquete; la rival no se predice', () => {
    for (const slot of [1, 2]) {
        const { manager, keys, inputs, push } = setup(slot);
        manager.start('OnlineGameScene');
        const game = manager.current;
        const own = slot === 1 ? game.pala : game.pala2;
        const rival = slot === 1 ? game.pala2 : game.pala;
        keys.add('KeyW');
        game.update(performance.now(), 16);
        assert.equal(own.y, 295.2);
        assert.equal(rival.y, 300);
        assert.equal(inputs.at(-1), -1);
        push(snapshot());
        assert.equal(own.y, 295.2); // no saltar a un estado anterior
        push(snapshot('paused', { paddles: [302, 298] }));
        assert.equal(own.y, slot === 1 ? 302 : 298);
        manager.current.destroy();
    }
});

test('Online: pausa congela visuales, configuración es local y el rival puede reanudar', () => {
    const { manager, lobby, keys, push } = setup();
    manager.start('OnlineGameScene');
    const game = manager.current;
    game.crearParticulas(400, 300, 0xffffff, 3);
    game.update(performance.now(), 16);
    push(snapshot('paused', { paddles: [301, 302] }));
    const before = JSON.stringify([game.tiempoVisual, game.particulas, game.historialPelota,
        game.animacionPortales, game.pelota.x, game.pelota.y]);
    for (let i = 0; i < 20; i++) game.update(performance.now(), 50);
    assert.equal(JSON.stringify([game.tiempoVisual, game.particulas, game.historialPelota,
        game.animacionPortales, game.pelota.x, game.pelota.y]), before);
    assert.equal(game.settingsButton.children.at(-1).args[0], 'CONFIGURACIÓN');
    game.press({ x: 400, y: 370 });
    assert(manager.current instanceof SettingsScene);
    assert.equal(manager.suspended, game);
    manager.current.setFromX(245 + 310 * 0.35);
    assert.equal(lobby.match.phase, 'paused');
    keys.add('Escape');
    manager.current.back.accion();
    assert.equal(manager.current, game);
    assert.equal(game.pauseHeld, true);
    game.openSettings();
    push(snapshot('countdown'));
    assert.equal(manager.current, game);
    assert.equal(manager.suspended, null);
    assert.equal(manager.settings.volume, 35);
    assert.equal(game.enPausa, false);
    game.update(performance.now(), 16);
    assert.equal(game.statusPanel.visible, true);
    assert.equal(game.tiempoVisual, JSON.parse(before)[0]);
    // Si termina la sala mientras se ajusta el volumen, no queda una
    // configuración huérfana ni una escena suspendida.
    push(snapshot('paused'));
    game.openSettings();
    lobby.session = null;
    lobby.dispatchEvent(new Event('change'));
    assert.equal(manager.suspended, null);
    assert(!(manager.current instanceof SettingsScene));
});

test('Local: un punto final transmite el marcador real y la IA se identifica', () => {
    for (const [players, scores, winner] of [[2,[10,7],'Jugador 1'],[1,[6,10],'Jugador 2']]) {
        const { manager } = setup();
        manager.start('GameScene', { numeroJugadores: players, modoJuego: 'local' });
        const game = manager.current;
        assert(game.menuPausa.children.some(node => node.children?.some(n => n.kind === 'text' && n.args[0] === 'REINICIAR')));
        [game.puntos1, game.puntos2] = scores;
        game.comprobarVictoria();
        const result = manager.current;
        assert(result instanceof VictoryScene);
        assert.equal(result.ganador, winner);
        assert.deepEqual(result.puntuaciones, scores);
        const texts = result.nodes.filter(node => node.kind === 'text');
        assert(texts.some(node => node.args[0] === String(scores[0]) && node.args[1].color === '#00E5FF'));
        assert(texts.some(node => node.args[0] === String(scores[1]) && node.args[1].color === '#FF4F91'));
        if (players === 1) assert(texts.some(node => node.args[0] === 'IA'));
    }
});

test('Local: el módulo común actualiza los portales visibles y la IA mantiene el temporizador', () => {
    const { manager } = setup();
    manager.start('GameScene', { numeroJugadores: 2 });
    const game = manager.current;
    game.actualizarPortales(10000);
    assert.equal(game.portales.length, 2);
    assert.equal(game.tiempoVidaPortales, 8000);
    const [entry, exit] = game.portales;
    game.pelota.x = entry.x;
    game.pelota.y = entry.y;
    game.velocidadX = 250;
    game.ultimoJugador = 1;
    game.actualizarPortales(16);
    assert.equal(game.pelota.x, exit.x + 48);
    assert.equal(game.pelota.y, exit.y);
    assert.equal(game.portales.length, 0);
    assert.equal(game.tiempoVidaPortales, 0);
    assert(entry.grafico.dead && exit.grafico.dead);
});


test('Online: ambos jugadores pueden pausar y continuar con Esc o Enter sin repetir', () => {
    for (const slot of [1, 2]) {
        const { manager, lobby, keys, push } = setup(slot);
        let pauses = 0, resumes = 0;
        lobby.requestPause = () => { pauses++; return true; };
        lobby.resumeMatch = () => { resumes++; return true; };
        manager.start('OnlineGameScene');
        const game = manager.current;
        const frame = () => game.update(performance.now(), 16);
        keys.add('Enter');
        frame();
        frame();
        assert.equal(pauses, 1);
        push(snapshot('paused', { pausedBy: slot }));
        // No reanudar al mantener Enter, ni al pulsar Esc al mismo tiempo.
        keys.add('Escape');
        frame();
        assert.equal(resumes, 0);
        keys.clear();
        frame();
        keys.add('Escape');
        frame();
        frame();
        assert.equal(resumes, 1);
        keys.clear();
        frame();
        push(snapshot('playing'));
        // También se admite pausar con Esc y reanudar con Enter.
        keys.add('Escape');
        frame();
        assert.equal(pauses, 2);
        push(snapshot('paused', { pausedBy: slot }));
        keys.clear();
        frame();
        keys.add('Enter');
        frame();
        assert.equal(resumes, 2);
        // No reanudar al volver de configuración con Enter mantenido.
        keys.clear();
        frame();
        keys.add('Enter');
        game.onReturn();
        frame();
        assert.equal(resumes, 2);
        manager.current.destroy();
    }
});

test('Interpolación: movimiento regular aunque los paquetes lleguen agrupados', () => {
    const timeline = new SnapshotInterpolator();
    const step = 1000 / 60;
    const make = tick => snapshot('playing', {
        tick, ball: { x: 100 + tick * 4, y: 200, version: 0 }
    });
    timeline.reset(make(0));
    // Entregas agrupadas cada 3 ticks, con pequeñas variaciones;
    // los ticks conservan la separación temporal de la simulación.
    const arrival = tick => {
        const batch = Math.ceil(tick / 3) * 3;
        return batch + (Math.floor(batch / 3) % 4 === 2 ? 1 : 0);
    };
    let next = 1, previousX = null, maxStep = 0, minStep = Infinity;
    const presented = [];
    for (let frame = 1; frame < 240; frame++) {
        while (arrival(next) <= frame) {
            timeline.push(make(next));
            next++;
        }
        const render = timeline.advance(step);
        const point = interpolateBall(render.from, render.to, render.alpha);
        presented.push(...render.crossed.map(item => item.snapshot.tick));
        if (frame > 20) {
            const distance = point.x - previousX;
            maxStep = Math.max(maxStep, distance);
            minStep = Math.min(minStep, distance);
            assert(distance > 0, 'No debe quedarse inmóvil entre paquetes en este escenario');
        }
        previousX = point.x;
    }
    assert(maxStep <= 4.5, 'Sin saltos mayores que un tick más la pequeña corrección');
    assert(minStep >= 3.5, 'Sin frenazos entre entregas');
    assert.equal(new Set(presented).size, presented.length, 'Eventos presentados una sola vez');
    assert(presented.length > 200);
});

test('Interpolación: no extrapola si falta red y descarta estados obsoletos al volver', () => {
    const timeline = new SnapshotInterpolator();
    const make = tick => snapshot('playing', { tick, ball: { x: tick, y: 200, version: 0 } });
    timeline.reset(make(0));
    for (let i = 1; i <= 6; i++) timeline.push(make(i));
    for (let i = 0; i < 30; i++) timeline.advance(1000/60);
    const stalled = timeline.advance(16);
    assert.equal(interpolateBall(stalled.from, stalled.to, stalled.alpha).x, 6);
    for (let i = 7; i <= 120; i++) timeline.push(make(i));
    const resumed = timeline.advance(16);
    assert(resumed.skipped);
    assert.equal(interpolateBall(resumed.from, resumed.to, resumed.alpha).x, 116);
    assert.deepEqual(resumed.crossed, []);
    assert(timeline.samples.length <= 64);
});

test('Interpolación: un teletransporte no cruza la arena ficticiamente', () => {
    const a = snapshot('playing', { tick: 3, ball: { x: 250, y: 250, version: 0 } });
    const b = snapshot('playing', { tick: 4, ball: { x: 598, y: 450, version: 1 } });
    assert.deepEqual(interpolateBall(a, b, 0.5), a.ball);
    assert.deepEqual(interpolateBall(a, b, 1), b.ball);
});

test('Online: marcador y efectos se presentan junto con el estado interpolado', () => {
    const { manager, push } = setup(1);
    const played = [];
    manager.sound.play = name => played.push(name);
    manager.start('OnlineGameScene');
    const game = manager.current;
    for (let tick = 1; tick <= 5; tick++) {
        const point = tick === 4;
        push(snapshot('playing', {
            tick,
            scores: [tick >= 4 ? 1 : 0, 0],
            ball: { x: tick >= 4 ? 400 : 800 + tick, y: 300, version: tick >= 4 ? 1 : 0 },
            events: point ? [{ type: 'point', slot: 1, y: 300 }] : []
        }));
    }
    // El receptor no mueve directamente la pelota ni cambia el marcador.
    assert.equal(game.puntos1, 0);
    assert.equal(game.pelota.x, 400);
    assert(!played.includes('point'));
    for (let i = 0; i < 10; i++) game.update(performance.now(), 1000 / 60);
    assert.equal(game.puntos1, 1);
    assert.equal(game.pelota.x, 400);
    assert.equal(played.filter(e => e === 'point').length, 1);
    push(snapshot('paused', { tick: 5, scores: [1, 0], ball: { x: 400, y: 300, version: 1 } }));
    assert(game.enPausa);
    assert.equal(game.puntos1, 1);
});

test('Avisos online: cuatro segundos de lectura, fade out y regreso al estado persistente', () => {
    const scene = new OnlineScene({}, {});
    scene.live = { textContent: '' };
    scene.view = 'result';
    scene.lobby = {
        session: { code: 'AAAAAA', slot: 1 }, state: 'connected', persistent: true,
        room: { connectedCount: 2, playerCount: 2, ready: true }
    };
    scene.updateLobbyControls = () => {};
    scene.setStatus('Partida finalizada. Podéis iniciar otra.', '#D9DFFB', { transient: true });
    const advance = ms => { for (let i = 0; i < ms / 50; i++) scene.advanceStatus(50); };
    advance(4000);
    assert.equal(scene.statusOpacity, 1);
    // El servidor puede actualizar el estado de sala sin borrar el aviso.
    scene.onLobbyChange();
    assert.equal(scene.status, 'Partida finalizada. Podéis iniciar otra.');
    advance(350);
    assert(scene.statusOpacity > 0 && scene.statusOpacity < 1);
    assert.equal(scene.live.textContent, scene.status);
    advance(400);
    assert.equal(scene.status, '');
    assert.equal(scene.statusOpacity, 1);
    assert(scene.live.textContent.includes('Todo listo para iniciar la partida.'));
    // Los mensajes de espera no son avisos que puedan desaparecer.
    scene.setStatus('Reconectando con el servidor...');
    advance(10000);
    assert.equal(scene.status, 'Reconectando con el servidor...');
    assert.equal(scene.statusOpacity, 1);
});

test('Avisos online: una desconexión reemplaza el aviso temporal y no se desvanece', () => {
    const scene = new OnlineScene({}, {});
    scene.live = { textContent: '' };
    scene.view = 'result';
    scene.lobby = {
        session: { code: 'AAAAAA', slot: 1 }, state: 'connected', persistent: true,
        room: { connectedCount: 2, playerCount: 2, ready: true }
    };
    scene.updateLobbyControls = () => {};
    scene.setStatus('Partida finalizada.', '#D9DFFB', { transient: true });
    scene.lobby.state = 'reconnecting';
    scene.onLobbyChange();
    assert.equal(scene.status, '');
    assert.equal(scene.statusElapsed, null);
    assert(scene.live.textContent.includes('Reconectando con el servidor'));
    // La preferencia de movimiento reducido conserva el aviso sin animación.
    scene.reduceMotion = true;
    scene.setStatus('El anfitrión ha cerrado la sala.', '#D9DFFB', { transient: true });
    for (let i = 0; i < 90; i++) scene.advanceStatus(50);
    assert.equal(scene.statusOpacity, 1);
    for (let i = 0; i < 5; i++) scene.advanceStatus(50);
    assert.equal(scene.status, '');
});

test('Avisos online: la opacidad no altera el resto del dibujo', () => {
    let saved = null, seenAlpha = null;
    const ctx = {
        globalAlpha: 1,
        save() { saved = this.globalAlpha; },
        restore() { this.globalAlpha = saved; }
    };
    const scene = new OnlineScene({ ctx, text() { seenAlpha = ctx.globalAlpha; } }, {});
    scene.drawNotice(400, 545, 'Partida finalizada.', 17, '#D9DFFB', 0.4);
    assert.equal(seenAlpha, 0.4);
    assert.equal(ctx.globalAlpha, 1);
});

test('Invitaciones: compartir copia directamente y nunca abre el selector nativo', async () => {
    const scene = new OnlineScene({}, {});
    scene.live = { textContent: '' };
    scene.view = 'result';
    scene.lobby = {
        session: { code: 'AAAAAA', slot: 1 }, state: 'connected', persistent: true,
        room: { connectedCount: 1, playerCount: 1, ready: false }
    };
    scene.setBusy = busy => { scene.busy = busy; };
    scene.finishSharing = () => scene.setBusy(false);
    const previousWindow = globalThis.window;
    const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    globalThis.window = { location: { href: 'https://rift.example/?other=value#inicio' } };
    let copied;
    let shareCalls = 0;
    const nav = {
        clipboard: { async writeText(value) { copied = value; } },
        async share() { shareCalls++; },
        canShare() { shareCalls++; return true; }
    };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: nav });
    const check = message => {
        assert.equal(scene.status, message);
        assert.equal(scene.statusElapsed, 0);
        for (let i = 0; i < 95; i++) scene.advanceStatus(50);
        assert.equal(scene.status, '');
        assert(scene.live.textContent.includes('Esperando al otro jugador...'));
    };
    try {
        await scene.copyRoomCode();
        assert.equal(copied, 'AAAAAA');
        check('Código de sala copiado.');
        await scene.shareInvitation();
        assert.equal(copied, 'https://rift.example/?room=AAAAAA');
        check('Enlace copiado. Ya puedes enviarlo.');
        assert.equal(shareCalls, 0);
        assert.equal(scene.view, 'result');
        assert.equal(scene.busy, false);
    } finally {
        globalThis.window = previousWindow;
        if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator);
        else delete globalThis.navigator;
    }
});


test('Invitaciones: copia automática alternativa en HTTP y aviso si el portapapeles está bloqueado', async () => {
    const scene = new OnlineScene({}, {});
    scene.live = { textContent: '' };
    scene.view = 'result';
    scene.lobby = {
        session: { code: 'AAAAAA', slot: 1 }, state: 'connected', persistent: true,
        room: { connectedCount: 1, playerCount: 1, ready: false }
    };
    scene.setBusy = busy => { scene.busy = busy; };
    scene.finishSharing = () => scene.setBusy(false);
    const previousWindow = globalThis.window;
    const previousDocument = globalThis.document;
    const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    globalThis.window = { location: { href: 'http://192.168.1.41:3000/' } };
    let shareCalls = 0;
    const nav = { async share() { shareCalls++; } };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: nav });
    const copied = [];
    const manual = [];
    let field;
    let allowed = true;
    globalThis.document = {
        createElement(tag) {
            assert.equal(tag, 'textarea');
            field = {
                style: {}, value: '', focus() {},
                select() { this.selected = true; },
                remove() { this.removed = true; }
            };
            return field;
        },
        body: { append(node) { assert.equal(node, field); } },
        execCommand(command) {
            assert.equal(command, 'copy');
            assert(field.selected);
            if (allowed) copied.push(field.value);
            return allowed;
        }
    };
    scene.showManualCopy = (value, kind) => manual.push({ value, kind });
    try {
        await scene.shareInvitation();
        assert.equal(copied.at(-1), 'http://192.168.1.41:3000/?room=AAAAAA');
        assert.equal(scene.status, 'Enlace copiado. Ya puedes enviarlo.');
        assert(field.removed);
        // API moderna rechazada: vuelve a intentar por el método alternativo.
        nav.clipboard = { async writeText() { throw new Error('denied'); } };
        await scene.shareInvitation();
        assert.equal(copied.length, 2);
        assert(field.removed);
        // Ambos métodos bloqueados: aviso sin cambiar de vista ni abrir panel.
        allowed = false;
        await scene.shareInvitation();
        assert.match(scene.status, /No se pudo copiar el enlace/);
        assert.equal(scene.statusElapsed, 0);
        assert.equal(scene.view, 'result');
        assert.equal(scene.busy, false);
        assert.equal(manual.length, 0);
        assert.equal(shareCalls, 0);
        assert(field.removed);
        // El comportamiento habitual de COPIAR CÓDIGO se conserva.
        await scene.copyRoomCode();
        assert.deepEqual(manual, [{ value: 'AAAAAA', kind: 'código' }]);
    } finally {
        globalThis.window = previousWindow;
        if (previousDocument === undefined) delete globalThis.document;
        else globalThis.document = previousDocument;
        if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator);
        else delete globalThis.navigator;
    }
});

test('Resultado online: solo la invitación genérica a otra partida desaparece', () => {
    const scene = new OnlineResultScene({}, {});
    const previousDocument = globalThis.document;
    globalThis.document = { activeElement: null };
    scene.lobby = {
        match: { id: 'm1', rematchReady: [false, false] },
        state: 'connected', room: { ready: true }
    };
    scene.matchId = 'm1';
    scene.slot = 1;
    scene.controls = [];
    scene.live = { textContent: '' };
    scene.setControl = () => {};
    scene.statusLabel = {
        setText(value) { this.text = value; return this; },
        setAlpha(value) { this.alpha = value; return this; }
    };
    const advance = ms => { for (let i = 0; i < ms / 50; i++) scene.advanceStatus(50); };
    try {
        scene.refresh();
        assert.equal(scene.statusLabel.text, '¿Otra partida?');
        advance(4000);
        assert.equal(scene.statusLabel.alpha, 1);
        advance(350);
        assert(scene.statusLabel.alpha > 0 && scene.statusLabel.alpha < 1);
        advance(400);
        assert.equal(scene.statusLabel.alpha, 0);
        scene.refresh();
        assert.equal(scene.statusLabel.alpha, 0); // No reaparece con actualizaciones idénticas.
        scene.lobby.match.rematchReady[1] = true;
        scene.refresh();
        advance(10000);
        assert.equal(scene.statusLabel.text, 'El otro jugador solicita revancha.');
        assert.equal(scene.statusLabel.alpha, 1);
        scene.lobby.match.rematchReady[0] = true;
        scene.refresh();
        advance(10000);
        assert.equal(scene.statusLabel.text, 'Esperando a que el otro jugador acepte…');
        assert.equal(scene.statusLabel.alpha, 1);
        scene.lobby.state = 'reconnecting';
        scene.refresh();
        advance(10000);
        assert.equal(scene.statusLabel.text, 'Reconectando con el servidor...');
        assert.equal(scene.statusLabel.alpha, 1);
        scene.refresh('No se ha podido solicitar la revancha.');
        advance(10000);
        assert.equal(scene.statusLabel.alpha, 1);
        scene.lobby.state = 'connected';
        scene.lobby.match.rematchReady = [false, false];
        scene.reduceMotion = true;
        scene.refresh();
        advance(4500);
        assert.equal(scene.statusLabel.alpha, 1);
        advance(250);
        assert.equal(scene.statusLabel.alpha, 0);
    } finally {
        if (previousDocument === undefined) delete globalThis.document;
        else globalThis.document = previousDocument;
    }
});

test('Alias: la escena envía el nombre elegido, permite vacío y rechaza el inválido', async () => {
    const scene = new OnlineScene({}, {});
    scene.live = { textContent: '' };
    scene.nameInput = { value: '  Martín  ', focus() {} };
    scene.scenes.rooms = {
        createRoom: async name => name,
        joinRoom: async (code, name) => [code, name],
        normalizeCode: code => code
    };
    let sent;
    scene.performRequest = async operation => { sent = await operation(); };
    await scene.createRoom();
    assert.equal(sent, 'Martín');
    scene.nameInput.value = 'Lucía';
    scene.codeInput = { value: 'AAAAAA' };
    await scene.joinRoom();
    assert.deepEqual(sent, ['AAAAAA', 'Lucía']);
    scene.nameInput.value = '';
    await scene.createRoom();
    assert.equal(sent, undefined);
    scene.nameInput.value = '<script>';
    sent = 'no solicitado';
    await scene.createRoom();
    assert.equal(sent, 'no solicitado');
    assert.match(scene.status, /Nombre/);
});

test('Alias: aparecen en los marcadores online sin modificar la escena local', () => {
    const { manager, lobby } = setup(1);
    lobby.room.slots = [{ slot: 1, name: 'Martín' }, { slot: 2, name: 'Lucía' }];
    manager.start('OnlineGameScene');
    const game = manager.current;
    const labels = game.nodes.filter(n => n.kind === 'text').map(n => n.args[0]);
    assert(labels.includes('Martín'));
    assert(labels.includes('Lucía'));
    assert(labels.some(label => label.startsWith('TÚ: Martín')));
    manager.current.destroy();
    const result = new OnlineResultScene({}, {});
    result.lobby = lobby;
    result.slot = 1;
    result.won = true;
    result.resultText = 'VICTORIA';
    result.score = [10, 5];
    result.tint = '#00E5FF';
    result.createResult();
    const resultLabels = result.nodes.filter(n => n.kind === 'text').map(n => n.args[0]);
    assert(resultLabels.includes('Martín (tú)'));
    assert(resultLabels.includes('Lucía'));
});

test('Chat: la sala de espera y Configuración usan el mismo estado local; Esc conserva la salida de sala', () => {
    const { manager, lobby } = setup();
    const oldDocument = globalThis.document;
    const doc = { activeElement: null };
    class Element extends EventTarget {
        constructor() { super(); this.style = {}; this.attributes = {}; this.textContent = ''; this.children = []; }
        setAttribute(name, value) { this.attributes[name] = value; }
        append(node) { this.children.push(node); }
        replaceChildren() { this.children = []; }
        focus() { doc.activeElement = this; }
        remove() { this.removed = true; }
        matches() { return false; }
    }
    doc.createElement = () => new Element();
    doc.body = new Element();
    globalThis.document = doc;
    const canvas = { style: {}, getBoundingClientRect: () => ({ left: 80, top: 0, width: 800, height: 600 }) };
    const renderer = { canvas, graphics: () => ({}) };
    const online = new OnlineScene(renderer, manager);
    online.lobby = lobby;
    online.view = 'result';
    online.busy = false;
    online.controls = [];
    online.controlsLayer = new Element();
    lobby.session = { code: 'AAAAAA', slot: 1 };
    lobby.room = { playerCount: 1, ready: false };
    let leaves = 0;
    online.leaveRoom = () => leaves++;
    try {
        online.updateLobbyControls();
        assert.equal(online.chatControl.element.attributes['aria-pressed'], 'true');
        assert.equal(online.controls[0].button.texto, 'COMPARTIR ENLACE');
        assert.equal(online.controls[1].button.texto, 'COPIAR CÓDIGO');
        assert(online.contiene(online.chatControl.button, { x: 680, y: 445 }));
        assert(!online.contiene(online.chatControl.button, { x: 400, y: 445 }));
        online.chatControl.element.dispatchEvent(new Event('click'));
        assert.equal(manager.settings.chatEnabled, false);
        assert.equal(online.chatControl.element.attributes['aria-pressed'], 'false');
        const settings = new SettingsScene(renderer, manager);
        settings.create();
        assert.equal(settings.chatToggle.texto, 'CHAT: DESACTIVADO');
        assert.equal(settings.chatElement.attributes['aria-pressed'], 'false');
        settings.chatElement.dispatchEvent(new Event('click'));
        assert.equal(manager.settings.chatEnabled, true);
        online.updateChatControl();
        assert.equal(online.chatControl.button.texto, 'CHAT: ACTIVADO');
        assert.equal(settings.chatElement.attributes['aria-pressed'], 'true');
        assert.equal(manager.settings.volume, 50);
        const esControl = settings.nativeControls.find(c => c.button.code === 'es').element;
        const enControl = settings.nativeControls.find(c => c.button.code === 'en').element;
        try {
            assert.equal(esControl.attributes['aria-pressed'], 'true');
            enControl.dispatchEvent(new Event('click'));
            assert.equal(enControl.attributes['aria-pressed'], 'true');
            assert.equal(esControl.attributes['aria-pressed'], 'false');
            assert.equal(settings.chatElement.attributes['aria-label'], 'Show online chat');
            assert.equal(settings.back.texto, 'BACK');
            esControl.dispatchEvent(new Event('click'));
            assert.equal(esControl.attributes['aria-pressed'], 'true');
        } finally { language.setLanguage('es'); }
        settings.destroy();
        assert(settings.chatElement.removed);
        for (const [slot, ready, connected] of [[1,true,true],[1,false,false],[2,true,true]]) {
            lobby.session.slot = slot;
            lobby.room = { playerCount: 2, ready };
            lobby.state = connected ? 'connected' : 'reconnecting';
            online.updateLobbyControls();
            assert(online.chatControl);
            assert.equal(online.chatControl.element.attributes['aria-pressed'], 'true');
            assert.match(online.controls.at(-1).button.texto, /CERRAR SALA|ABANDONAR SALA/);
            online.handleKey({ key: 'Escape', stopPropagation() {}, preventDefault() {} });
        }
        assert.equal(leaves, 3);
    } finally {
        if (oldDocument === undefined) delete globalThis.document;
        else globalThis.document = oldDocument;
    }
});


test('i18n: cambiar el idioma en Configuración traduce el menú y la pausa local sin reiniciar', () => {
    const { manager } = setup();
    manager.register('MenuScene', () => new MenuScene(manager.renderer, manager));
    try {
        manager.start('MenuScene');
        const menu = manager.current;
        assert.equal(menu.botones[0].texto, 'JUGAR LOCAL');
        menu.botones[2].accion();
        manager.current.langButtons[1].accion();
        assert.equal(manager.current.back.texto, 'BACK');
        assert.equal(manager.settings.volume, 50);
        manager.closeTemporary();
        assert.equal(manager.current, menu);
        assert.equal(menu.botones[0].texto, 'PLAY LOCAL');
        manager.start('GameScene', { numeroJugadores: 2 });
        const game = manager.current;
        game.puntos1 = 4;
        game.pelota.x = 275;
        game.alternarPausa();
        manager.openTemporary('SettingsScene');
        manager.current.langButtons[0].accion();
        manager.closeTemporary();
        assert.equal(manager.current, game);
        assert.equal(game.puntos1, 4);
        assert.equal(game.pelota.x, 275);
        assert.equal(game.enPausa, true);
        assert.equal(game.botonPausa.children.at(-1).args[0], 'PAUSA');
        assert.equal(game.localPauseLabels.continuar.children.at(-1).args[0], 'CONTINUAR');
    } finally { language.setLanguage('es'); }
});

test('i18n: pausa online congelada, nombres y panel de resultado en inglés', () => {
    const { manager, lobby } = setup(1, 'paused');
    lobby.room.slots = [{ slot: 1, name: 'Jugador 1' }, { slot: 2, name: 'Lucía' }];
    try {
        manager.start('OnlineGameScene');
        const game = manager.current;
        const before = [game.pala.y, game.pelota.x, game.puntos1, game.portales.length];
        game.openSettings();
        manager.current.langButtons[1].accion();
        manager.closeTemporary();
        assert.equal(manager.current, game);
        assert.deepEqual([game.pala.y, game.pelota.x, game.puntos1, game.portales.length], before);
        assert.equal(lobby.match.phase, 'paused');
        assert.equal(game.pauseTitle.args[0], 'PAUSE');
        assert.equal(game.continueButton.children.at(-1).args[0], 'CONTINUE');
        assert.equal(game.pauseText.args[0], 'Lucía paused the match.');
        assert.equal(game.playerLabels[0].args[0], 'Player 1');
        assert.match(game.info.args[0], /^YOU: Player 1/);
        game.destroy();
        const result = new OnlineResultScene({}, {});
        result.lobby = lobby; result.slot = 1; result.won = true;
        result.resultText = 'VICTORY'; result.score = [10, 5]; result.tint = '#00E5FF';
        result.createResult();
        const labels = result.nodes.filter(n => n.kind === 'text').map(n => n.args[0]);
        assert(labels.includes('MATCH FINISHED'));
        assert(labels.includes('Player 1 (you)'));
        assert(labels.includes('Lucía'));
        const online = new OnlineScene({}, {});
        online.lobby = { state: 'reconnecting' };
        assert.equal(online.lobbyStatus(), 'Reconnecting to the server...');
    } finally { language.setLanguage('es'); }
});

function keyboardHarness() {
    const { manager, lobby, keys } = setup();
    const previousDocument = globalThis.document;
    const doc = { activeElement: null };
    class Element extends EventTarget {
        constructor() { super(); this.style = {}; this.children = []; this.attributes = {}; this.hidden = false; }
        append(node) { this.children.push(node); node.parentNode = this; }
        replaceChildren() { this.children = []; }
        contains(node) { return this === node || this.children.some(child=>child.contains?.(node)); }
        removeAttribute(name) { delete this.attributes[name]; }
        remove() {
            if (doc.activeElement === this) doc.activeElement = null;
            if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this);
        }
        focus() { doc.activeElement = this; this.dispatchEvent(new Event('focus')); }
        matches() { return doc.activeElement === this; }
        setAttribute(name, value) { this.attributes[name] = value; }
        getBoundingClientRect() { return { left: 80, top: 20, width: 800, height: 600 }; }
    }
    doc.createElement = () => new Element();
    doc.body = new Element();
    globalThis.document = doc;
    const canvas = new Element();
    manager.renderer.canvas = canvas;
    const suppressed = new Set();
    manager.input = {
        releaseAll() { keys.clear(); },
        suppressUntilRelease(code) { suppressed.add(code); keys.delete(code); }
    };
    manager.register('MenuScene', () => new MenuScene(manager.renderer, manager));
    const key = (element, name, code, repeat = false) => {
        const event = new Event('keydown', { cancelable: true });
        Object.assign(event, { key: name, code, repeat });
        element.dispatchEvent(event);
        return event;
    };
    const control = (scene, id) => scene.focusLayer.items.find(i => i.key === id).element;
    return { manager, lobby, doc, canvas, keys, suppressed, key, control,
        restore() { manager.current?.destroy?.(); manager.suspended?.destroy?.();
            if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument; }
    };
}

test('Teclado: menú y configuración restauran el foco, volumen y Tab conservan su función', () => {
    const h = keyboardHarness();
    try {
        const { manager, doc, key, control, suppressed } = h;
        manager.start('MenuScene');
        const menu = manager.current;
        assert.deepEqual(menu.focusLayer.items.filter(i => !i.element.hidden).map(i => i.key), ['local','online','settings','exit']);
        control(menu, 'local').focus();
        assert.equal(key(control(menu, 'local'), 'Tab', 'Tab').defaultPrevented, false);
        assert.equal(key(control(menu, 'local'), 'Enter', 'Enter', true).defaultPrevented, true);
        assert(suppressed.has('Enter'));
        control(menu, 'local').dispatchEvent(new Event('click'));
        assert.equal(doc.activeElement, control(menu, 'one'));
        key(control(menu, 'one'), 'Escape', 'Escape');
        assert.equal(doc.activeElement, control(menu, 'local'));
        control(menu, 'settings').focus();
        control(menu, 'settings').dispatchEvent(new Event('click'));
        const settings = manager.current;
        assert(menu.focusLayer.root.hidden);
        assert.equal(doc.activeElement, control(settings, 'sound'));
        const volume = control(settings, 'volume');
        volume.focus();
        key(volume, 'ArrowRight', 'ArrowRight');
        assert.equal(manager.settings.volume, 55);
        key(volume, 'ArrowLeft', 'ArrowLeft');
        assert.equal(manager.settings.volume, 50);
        key(volume, 'Escape', 'Escape');
        assert.equal(manager.current, menu);
        assert(!menu.focusLayer.root.hidden);
        assert.equal(doc.activeElement, control(menu, 'settings'));
        assert.equal(doc.body.children.length, 1);
    } finally { h.restore(); }
});

test('Teclado: pausa local, acciones visibles y retorno seguro a la arena', () => {
    const h = keyboardHarness();
    try {
        const { manager, canvas, doc, control, key } = h;
        manager.start('GameScene', { numeroJugadores: 2 });
        const game = manager.current;
        assert.equal(canvas.tabIndex, 0);
        assert(!control(game, 'pause').hidden);
        assert(control(game, 'continue').hidden);
        control(game, 'pause').focus();
        control(game, 'pause').dispatchEvent(new Event('click'));
        assert(game.enPausa);
        assert.equal(canvas.tabIndex, -1);
        assert(control(game, 'pause').hidden);
        assert.equal(doc.activeElement, control(game, 'continue'));
        control(game, 'settings').focus();
        control(game, 'settings').dispatchEvent(new Event('click'));
        assert(game.focusLayer.root.hidden);
        key(control(manager.current, 'sound'), 'Escape', 'Escape');
        assert.equal(doc.activeElement, control(game, 'settings'));
        key(control(game, 'settings'), 'Escape', 'Escape');
        assert(!game.enPausa);
        assert.equal(doc.activeElement, canvas);
        assert(control(game, 'settings').hidden);
        assert.equal(canvas.tabIndex, 0);
        manager.start('VictoryScene', { ganador: 'Jugador 1', puntuaciones: [10, 4] });
        assert.equal(doc.activeElement, control(manager.current, 'again'));
        assert.equal(doc.body.children.length, 1);
    } finally { h.restore(); }
});

test('Teclado: pausa online no roba el foco del chat y una reanudación remota cierra configuración', () => {
    const h = keyboardHarness();
    try {
        const { manager, lobby, canvas, doc, control } = h;
        manager.start('OnlineGameScene');
        const game = manager.current;
        const chatField = doc.createElement('input');
        chatField.focus();
        const push = value => {
            lobby.match = value;
            lobby.dispatchEvent(new CustomEvent('matchchange', { detail: value }));
        };
        push(snapshot('paused'));
        assert.equal(doc.activeElement, chatField);
        assert(game.enPausa);
        assert(control(game, 'pause').hidden);
        assert(!control(game, 'continue').hidden);
        control(game, 'settings').focus();
        control(game, 'settings').dispatchEvent(new Event('click'));
        assert.equal(manager.suspended, game);
        push(snapshot('playing'));
        assert.equal(manager.current, game);
        assert.equal(doc.activeElement, canvas);
        assert.equal(canvas.tabIndex, 0);
        assert(control(game, 'settings').hidden);
        assert(!control(game, 'pause').hidden);
    } finally { h.restore(); }
});

test('Flechas: selección inicial sin Tab, navegación circular y volumen sin alterar las palas', async () => {
    const { InputManager } = await import(dataURL(await read('../src/input/InputManager.js')));
    const h = keyboardHarness();
    try {
        const { manager, doc, canvas, key, control } = h;
        const input = new InputManager(canvas, () => {});
        manager.input = input;
        input.navigate = event => manager.navigate(event);
        const up = () => window.dispatchEvent(Object.assign(new Event('keyup'), { code: 'ArrowDown' }));
        manager.start('MenuScene');
        const menu = manager.current;
        assert.equal(doc.activeElement, null);
        assert(key(window, 'ArrowDown', 'ArrowDown').defaultPrevented);
        assert.equal(doc.activeElement, control(menu, 'local'));
        assert(!input.isDown('ArrowDown'));
        up();
        key(control(menu,'local'), 'ArrowDown', 'ArrowDown');
        assert.equal(doc.activeElement, control(menu, 'online'));
        key(control(menu,'online'), 'ArrowDown', 'ArrowDown', true);
        assert.equal(doc.activeElement, control(menu, 'online'));
        key(control(menu,'online'), 'ArrowDown', 'ArrowDown');
        assert.equal(doc.activeElement, control(menu, 'settings'));
        key(control(menu,'settings'), 'ArrowDown', 'ArrowDown');
        assert.equal(doc.activeElement, control(menu, 'exit'));
        key(control(menu,'exit'), 'ArrowDown', 'ArrowDown');
        assert.equal(doc.activeElement, control(menu, 'local'));
        key(control(menu,'local'), 'ArrowUp', 'ArrowUp');
        assert.equal(doc.activeElement, control(menu, 'exit'));
        control(menu,'settings').focus();
        control(menu,'settings').dispatchEvent(new Event('click'));
        const settings = manager.current;
        key(control(settings,'sound'), 'ArrowDown', 'ArrowDown');
        assert.equal(doc.activeElement, control(settings, 'volume'));
        key(control(settings,'volume'), 'ArrowRight', 'ArrowRight');
        assert.equal(manager.settings.volume, 55);
        key(control(settings,'volume'), 'ArrowDown', 'ArrowDown');
        assert.equal(doc.activeElement, control(settings, 'chat'));
        assert.equal(manager.settings.volume, 55);
        key(control(settings,'chat'), 'ArrowUp', 'ArrowUp');
        assert.equal(doc.activeElement, control(settings, 'volume'));
        key(control(settings,'volume'), 'ArrowLeft', 'ArrowLeft');
        assert.equal(manager.settings.volume, 50);
    } finally { h.restore(); }
});

test('Flechas y Enter: la arena conserva sus teclas y el panel de pausa las interpreta sin repetir', async () => {
    const { InputManager } = await import(dataURL(await read('../src/input/InputManager.js')));
    const h = keyboardHarness();
    try {
        const { manager, doc, canvas, control, key } = h;
        const input = new InputManager(canvas, () => {});
        manager.input = input;
        input.navigate = event => manager.navigate(event);
        const release = code => window.dispatchEvent(Object.assign(new Event('keyup'), { code }));
        manager.register('GameScene', () => new GameScene(manager.renderer, manager, input));
        manager.start('GameScene', { numeroJugadores: 2 });
        const game = manager.current;
        canvas.focus();
        key(window, 'ArrowDown', 'ArrowDown');
        assert(input.isDown('ArrowDown'));
        assert.equal(doc.activeElement, canvas);
        key(window, 'Enter', 'Enter');
        game.update(0, 0);
        assert(game.enPausa);
        assert.equal(doc.activeElement, control(game, 'continue'));
        assert(!input.isDown('ArrowDown'));
        // Las teclas mantenidas antes de pausar no activan ni cambian botones.
        key(control(game,'continue'), 'ArrowDown', 'ArrowDown', true);
        assert.equal(doc.activeElement, control(game, 'continue'));
        assert(key(control(game,'continue'), 'Enter', 'Enter', true).defaultPrevented);
        release('Enter'); release('ArrowDown');
        key(control(game,'continue'), 'ArrowDown', 'ArrowDown');
        assert.equal(doc.activeElement, control(game, 'restart'));
        key(control(game,'restart'), 'ArrowDown', 'ArrowDown');
        assert.equal(doc.activeElement, control(game, 'settings'));
        key(control(game,'settings'), 'Escape', 'Escape');
        assert(!game.enPausa);
        assert.equal(doc.activeElement, canvas);
        key(window, 'Escape', 'Escape', true);
        assert(!input.isDown('Escape'));
        release('Escape'); release('ArrowDown');
        key(window, 'ArrowDown', 'ArrowDown');
        assert(input.isDown('ArrowDown'));
        assert.equal(doc.activeElement, canvas);
    } finally { h.restore(); }
});

test('9.2: local individual acepta Enter y Esc, alias y controles alternativos',()=>{
    const { manager, keys }=setup();
    manager.accessibility=new AccessibilityPreferences();
    manager.start('GameScene',{numeroJugadores:1,nombres:['Martín']});
    const game=manager.current;
    assert.equal(game.localLabels[0].args[0],'Martín');
    assert.equal(game.localLabels[1].args[0],'IA');
    keys.add('Enter');game.update(1,16);assert.equal(game.enPausa,true);
    keys.delete('Enter');game.update(2,16);
    keys.add('Escape');game.update(3,16);assert.equal(game.enPausa,false);
    keys.clear();
    manager.accessibility.set('motion','on');
    game.crearParticulas(100,100,0xFFFFFF,10);
    assert.equal(game.particulas.length,0);
    game.puntos1=10;game.puntos2=5;game.comprobarVictoria();
    assert.deepEqual(manager.current.nombres,['Martín']);
    assert(manager.current.nodes.some(n=>n.kind==='text'&&n.args[0]==='Martín'));
});
test('9.2: remapeo local de dos jugadores y marcadores independientes',()=>{
    const { manager, keys }=setup();
    manager.accessibility=new AccessibilityPreferences();
    const controls=structuredClone(manager.accessibility.keys);
    controls.one.up=['KeyQ'];controls.two.down=['KeyM'];
    assert(manager.accessibility.setKeys(controls));
    manager.start('GameScene',{numeroJugadores:2,nombres:['Ada','Alan']});
    const game=manager.current;
    assert.deepEqual(game.localLabels.map(n=>n.args[0]),['Ada','Alan']);
    const before=[game.pala.y,game.pala2.y];
    keys.add('KeyQ');keys.add('KeyM');game.update(1,16);
    assert(game.pala.y<before[0]);assert(game.pala2.y>before[1]);
    game.puntos2=10;game.comprobarVictoria();
    assert.deepEqual(manager.current.nombres,['Ada','Alan']);
    assert(manager.current.nodes.some(n=>n.kind==='text'&&n.args[0]==='Alan'));
});

test('9.2: A/D ajustan volumen y navegan por filas; al desactivar letras las flechas siguen operativas',()=>{
    const h=keyboardHarness();
    try {
        const {manager,key,control,doc,suppressed}=h;
        manager.accessibility=new AccessibilityPreferences();
        manager.input.accessibility=manager.accessibility;
        manager.start('MenuScene');
        control(manager.current,'settings').dispatchEvent(new Event('click'));
        const settings=manager.current, volume=control(settings,'volume');
        volume.focus();
        assert(key(volume,'d','KeyD').defaultPrevented);
        assert.equal(manager.settings.volume,55);
        assert(key(volume,'A','KeyA').defaultPrevented);
        assert.equal(manager.settings.volume,50);
        assert(suppressed.has('KeyA') && suppressed.has('KeyD'));
        manager.settings.setVolume(100);
        settings.syncControls();
        key(volume,'d','KeyD');assert.equal(manager.settings.volume,100);
        const spanish=control(settings,'es'),english=control(settings,'en');
        spanish.focus();key(spanish,'d','KeyD');assert.equal(doc.activeElement,english);
        key(english,'ArrowLeft','ArrowLeft');assert.equal(doc.activeElement,spanish);
        manager.accessibility.set('menuLetters',false);
        volume.focus();
        assert(!key(volume,'a','KeyA').defaultPrevented);assert.equal(manager.settings.volume,100);
        key(volume,'ArrowLeft','ArrowLeft');assert.equal(manager.settings.volume,95);
    } finally {h.restore();}
});

test('9.2: local individual, dos jugadores y online comparten el formulario y los alias se validan igual',()=>{
    const h=keyboardHarness();
    try {
        const {manager,lobby,doc}=h;
        manager.register('LocalSetupScene',()=>new LocalSetupScene(manager.renderer,manager));
        manager.register('OnlineScene',()=>new OnlineScene(manager.renderer,manager));
        let match;
        manager.register('GameScene',()=>({ create(data){match=data;} }));
        manager.start('LocalSetupScene',{numeroJugadores:1});
        const solo=manager.current;
        assert.equal(solo.fields.length,1);
        assert.equal(doc.activeElement,solo.fields[0]);
        assert.equal(solo.fields[0].placeholder,'TU NOMBRE (OPCIONAL)');
        const geometry={...solo.fields[0].style};
        solo.fields[0].value='<script>';
        solo.startMatch();
        assert.equal(manager.current,solo);
        assert.equal(solo.fields[0].attributes['aria-invalid'],'true');
        assert.equal(solo.status,'Nombre: hasta 16 letras, números, espacios, . _ o -.');
        solo.fields[0].value=' Ada ';
        solo.fields[0].dispatchEvent(new Event('input'));
        assert.equal(solo.fields[0].attributes['aria-invalid'],undefined);
        solo.startMatch();
        assert.deepEqual(match,{modoJuego:'local',numeroJugadores:1,nombres:['Ada']});
        manager.start('LocalSetupScene',{numeroJugadores:2});
        const duo=manager.current;
        assert.equal(duo.fields.length,2);
        assert.equal(duo.fields[1].placeholder,'JUGADOR 2 (OPCIONAL)');
        duo.onFieldEnter(duo.fields[0]);
        assert.equal(doc.activeElement,duo.fields[1]);
        duo.fields[0].value='David';duo.fields[1].value='';
        duo.startMatch();
        assert.deepEqual(match,{modoJuego:'local',numeroJugadores:2,nombres:['David',null]});
        lobby.session=null;lobby.match=null;
        manager.start('OnlineScene');
        const online=manager.current;
        assert.equal(online.nameInput.className,'rift-entry-field');
        assert.deepEqual({...online.nameInput.style},geometry);
        assert.equal(online.nameInput.placeholder,'TU NOMBRE (OPCIONAL)');
        online.nameInput.value='<script>';assert.equal(online.chosenName(),null);
        assert.equal(online.status,'Nombre: hasta 16 letras, números, espacios, . _ o -.');
        assert.equal(online.nameInput.attributes['aria-invalid'],'true');
    } finally {h.restore();}
});
test('9.2: los campos conservan escritura y flechas nativas; W/S navegan fuera de ellos',()=>{
    const h=keyboardHarness();
    try {
        const {manager,lobby,doc,suppressed}=h;
        manager.register('LocalSetupScene',()=>new LocalSetupScene(manager.renderer,manager));
        manager.register('OnlineScene',()=>new OnlineScene(manager.renderer,manager));
        const press=(scene,target,key,code=key,extra={})=>{
            const event={target,key,code,...extra,stopPropagation(){this.stopped=true;},
                preventDefault(){this.defaultPrevented=true;}};
            scene.handleKey(event);assert(event.stopped);return !!event.defaultPrevented;
        };
        manager.start('LocalSetupScene',{numeroJugadores:2});
        const local=manager.current;
        const verify=(scene,field)=>{
            field.focus();
            for(const [key,code] of [['w','KeyW'],['a','KeyA'],['s','KeyS'],['d','KeyD'],['q','KeyQ'],['ArrowUp','ArrowUp'],['ArrowDown','ArrowDown'],['ArrowLeft','ArrowLeft'],['ArrowRight','ArrowRight'],[' ','Space'],['Backspace','Backspace']]){
                assert(!press(scene,field,key,code,{repeat:key===' '}),key);
                assert.equal(doc.activeElement,field);
                assert(suppressed.has(code));
            }
            assert(!press(scene,field,'Tab','Tab',{shiftKey:true}));
        };
        verify(local,local.fields[0]);
        assert(press(local,local.fields[0],'Enter'));
        assert.equal(doc.activeElement,local.fields[1]);
        local.controls[0].element.focus();
        assert(press(local,local.controls[0].element,'s','KeyS'));
        assert.equal(doc.activeElement,local.controls[1].element);
        assert(press(local,local.controls[1].element,'w','KeyW'));
        assert.equal(doc.activeElement,local.controls[0].element);
        assert(press(local,local.controls[0].element,'Escape'));
        assert(manager.current instanceof MenuScene);
        lobby.session=null;lobby.match=null;
        manager.start('OnlineScene');
        const online=manager.current;
        verify(online,online.nameInput);
        online.showJoin();
        verify(online,online.nameInput);verify(online,online.codeInput);
        online.codeInput.value='';
        assert(press(online,online.nameInput,'Enter'));
        assert.equal(doc.activeElement,online.codeInput);
        online.controls[0].element.focus();
        assert(press(online,online.controls[0].element,'s','KeyS'));
        assert.equal(doc.activeElement,online.controls[1].element);
        // Preservar un Ctrl+A o Ctrl+C dentro del campo.
        assert(!press(online,online.nameInput,'a','KeyA',{ctrlKey:true}));
    } finally { h.restore(); }
});


test('Foco de arena global: solo Tab explícito activa el indicador; clic, pausa y reconexión no dejan marco', async () => {
    const { InputManager } = await import(dataURL(await read('../src/input/InputManager.js')));
    const h = keyboardHarness();
    try {
        const { manager, lobby, canvas, key } = h;
        const classes = new Set();
        canvas.classList = { add: name => classes.add(name), remove: name => classes.delete(name) };
        const input = new InputManager(canvas, () => {});
        manager.input = input;
        input.navigate = event => manager.navigate(event);
        manager.register('OnlineGameScene', () => new OnlineGameScene(manager.renderer, manager, input));
        manager.start('OnlineGameScene');
        assert.equal(canvas.tabIndex, 0);
        canvas.focus();
        assert(!classes.has('rift-tab-focus'));
        key(window, 'w', 'KeyW');
        canvas.focus();
        assert(!classes.has('rift-tab-focus'));
        key(window, 'Tab', 'Tab');
        canvas.focus();
        assert(classes.has('rift-tab-focus'));
        canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 0, clientX: 100, clientY: 100 }));
        assert(!classes.has('rift-tab-focus'));
        key(window, 'Tab', 'Tab');
        canvas.focus();
        assert(classes.has('rift-tab-focus'));
        lobby.state = 'reconnecting';
        lobby.dispatchEvent(new Event('change'));
        assert.equal(canvas.tabIndex, -1);
        assert(!classes.has('rift-tab-focus'));
        lobby.state = 'connected';
        lobby.dispatchEvent(new Event('change'));
        assert.equal(canvas.tabIndex, 0);
        assert(!classes.has('rift-tab-focus'));
        const html = await read('../public/index.html');
        assert.match(html, /#rift-pong:focus, #rift-pong:focus-visible\s*\{\s*outline: none;/);
        assert.match(html, /#rift-pong\[tabindex="0"\]\.rift-tab-focus:focus \+ #rift-arena-focus/);
        assert.doesNotMatch(html, /canvas\[tabindex="0"\]:focus-visible/);
    } finally { h.restore(); }
});

test('Object Pool: estela local y online conserva las 11 posiciones y su orden sin nuevas asignaciones', () => {
    for (const scene of ['GameScene', 'OnlineGameScene']) {
        const { manager } = setup();
        manager.start(scene, { numeroJugadores: 2 });
        const game = manager.current;
        game.limpiarEstela();
        for (let i = 0; i < 1000; i++) {
            game.pelota.x = i % 800;
            game.pelota.y = 300;
            game.actualizarVisuales(16);
        }
        assert.equal(game.poolEstela.createdCount, 11);
        assert.equal(game.poolEstela.activeCount, 11);
        assert.equal(new Set(game.historialPelota).size, 11);
        assert.deepEqual(game.historialPelota.map(p => p.x),
            Array.from({ length: 11 }, (_, i) => 199 - i));
        const trail = game.historialPelota.slice();
        game.actualizarVisuales(0);
        assert.deepEqual(game.historialPelota, trail);
        assert(game.historialPelota.every((p, i) => p === trail[i]));
        manager.current.destroy();
        assert.equal(game.poolEstela.activeCount, 0);
        assert.equal(game.poolEstela.availableCount, 11);
    }
});

test('Object Pool: partículas reutilizadas con estado nuevo, sin eliminar efectos activos por capacidad', () => {
    const { manager } = setup();
    manager.start('GameScene', { numeroJugadores: 2 });
    const game = manager.current;
    game.crearParticulas(90, 110, 0xff4f91, 150);
    assert.equal(game.particulas.length, 150);
    assert.equal(game.poolParticulas.createdCount, 150);
    for (const p of game.particulas) p.vida = 1;
    game.actualizarVisuales(16);
    assert.equal(game.particulas.length, 0);
    assert.equal(game.poolParticulas.activeCount, 0);
    assert.equal(game.poolParticulas.availableCount, 128);
    for (let i = 0; i < 30; i++) {
        game.crearParticulas(400, 200, 0x00e5ff, 36);
        assert(game.particulas.every(p => p.x === 400 && p.y === 200 &&
            p.color === 0x00e5ff && p.vida >= 360 && p.vida <= 600 &&
            p.total === 600 && p.radio >= 1.5 && p.radio <= 3.5 &&
            Math.hypot(p.vx, p.vy) >= 55 - 1e-8 && Math.hypot(p.vx, p.vy) <= 170 + 1e-8));
        assert.equal(new Set(game.particulas).size, 36);
        for (const p of game.particulas) p.vida = 1;
        game.actualizarVisuales(16);
    }
    assert.equal(game.poolParticulas.createdCount, 150);
    assert.equal(game.poolParticulas.activeCount, 0);
    game.destroy();
});

test('Object Pool: limpia estela al sacar, teletransportar y resincronizar; movimiento reducido libera efectos', () => {
    const { manager, push } = setup();
    manager.accessibility = new AccessibilityPreferences();
    manager.accessibility.set('motion', 'off');
    manager.start('GameScene', { numeroJugadores: 2 });
    const local = manager.current;
    local.actualizarVisuales(16);
    local.crearParticulas(20, 200, 0xffffff, 8);
    assert.equal(local.poolEstela.activeCount, 1);
    local.reiniciarPelota();
    assert.equal(local.historialPelota.length, 0);
    assert.equal(local.poolEstela.activeCount, 0);
    local.actualizarVisuales(16);
    manager.accessibility.set('motion', 'on');
    local.actualizarVisuales(16);
    assert.equal(local.poolEstela.activeCount, 0);
    assert.equal(local.poolParticulas.activeCount, 0);
    assert.equal(local.particulas.length, 0);
    local.crearParticulas(20, 200, 0xffffff, 8);
    assert.equal(local.poolParticulas.activeCount, 0);
    manager.accessibility.set('motion', 'off');
    manager.start('OnlineGameScene');
    const online = manager.current;
    online.actualizarVisuales(16);
    online.actualizarVisuales(16);
    assert(online.historialPelota.length > 0);
    online.applyVisualState(snapshot('playing', { ball: { x: 100, y: 200, version: 1 } }));
    assert.equal(online.historialPelota.length, 0);
    assert.equal(online.poolEstela.activeCount, 0);
    online.actualizarVisuales(16);
    online.crearParticulas(100, 200, 0xffffff, 4);
    push(snapshot('paused', { ball: { x: 100, y: 200, version: 1 } }));
    const counts = [online.poolEstela.activeCount, online.poolParticulas.activeCount];
    online.update(performance.now(), 50);
    assert.deepEqual([online.poolEstela.activeCount, online.poolParticulas.activeCount], counts);
    manager.accessibility.set('motion', 'on');
    online.drawAccessibility();
    assert.equal(online.poolEstela.activeCount, 0);
    assert.equal(online.poolParticulas.activeCount, 0);
    online.destroy();
});
