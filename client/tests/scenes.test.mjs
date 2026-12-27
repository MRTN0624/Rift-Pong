import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PaddlePrediction } from '../src/network/PaddlePrediction.mjs';
import { SnapshotInterpolator, interpolateBall } from '../src/network/SnapshotInterpolator.mjs';

// El frontend .js es ESM para Webpack; esta carga permite probar las clases
// reales de las escenas en Node sin instalar un navegador o dependencias.
const read = file => readFile(new URL(file, import.meta.url), 'utf8');
const dataURL = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const canvasURL = dataURL(await read('../src/rendering/CanvasScene.js'));
const gameURL = dataURL((await read('../src/scenes/GameScene.js'))
    .replace("'../rendering/CanvasScene.js'", JSON.stringify(canvasURL))
    .replace("'../../../shared/PongPhysics.cjs'", JSON.stringify(new URL('../../shared/PongPhysics.cjs', import.meta.url).href))
    .replace("'../../../shared/PortalPhysics.cjs'", JSON.stringify(new URL('../../shared/PortalPhysics.cjs', import.meta.url).href))
    .replace("import modeloV4 from './RiftPongAI_v4_3.json';", 'const modeloV4 = ' + await read('../src/scenes/RiftPongAI_v4_3.json') + ';'));
const { GameScene } = await import(gameURL);
const { OnlineGameScene } = await import(dataURL((await read('../src/scenes/OnlineGameScene.js'))
    .replace("'./GameScene.js'", JSON.stringify(gameURL))
    .replace("'../network/PaddlePrediction.mjs'", JSON.stringify(new URL('../src/network/PaddlePrediction.mjs', import.meta.url).href))
    .replace("'../network/SnapshotInterpolator.mjs'", JSON.stringify(new URL('../src/network/SnapshotInterpolator.mjs', import.meta.url).href))));
const victoryURL = dataURL((await read('../src/scenes/VictoryScene.js'))
    .replace("'../rendering/CanvasScene.js'", JSON.stringify(canvasURL)));
const { VictoryScene } = await import(victoryURL);
const noticeURL = JSON.stringify(new URL('../src/rendering/NoticeFade.mjs', import.meta.url).href);
const { OnlineResultScene } = await import(dataURL((await read('../src/scenes/OnlineResultScene.js'))
    .replace("'./VictoryScene.js'", JSON.stringify(victoryURL))
    .replace("'../rendering/NoticeFade.mjs'", noticeURL)));
const { SceneManager } = await import(dataURL(await read('../src/core/SceneManager.js')));
const menuURL = dataURL(await read('../src/scenes/MenuScene.js'));
const { SettingsScene } = await import(dataURL((await read('../src/scenes/SettingsScene.js'))
    .replace("'./MenuScene.js'", JSON.stringify(menuURL))));
const { OnlineScene } = await import(dataURL((await read('../src/scenes/OnlineScene.js'))
    .replace("'./MenuScene.js'", JSON.stringify(menuURL))
    .replace("'../rendering/NoticeFade.mjs'", noticeURL)));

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
        volume: 50, enabled: true,
        setVolume(value) { this.volume = Math.round(value); this.enabled = this.volume > 0; },
        setEnabled(value) { this.enabled = value; }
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

test('Invitaciones: confirmar copia, compartir o cancelar genera un aviso temporal', async () => {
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
    globalThis.window = { location: { href: 'https://rift.example/' } };
    let copied;
    const nav = { clipboard: { async writeText(value) { copied = value; } } };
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
        nav.share = async () => {};
        await scene.shareInvitation();
        check('Invitación preparada para compartir.');
        nav.share = async () => { throw Object.assign(new Error(), { name: 'AbortError' }); };
        await scene.shareInvitation();
        check('Se ha cancelado el envío.');
    } finally {
        globalThis.window = previousWindow;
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
