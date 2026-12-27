// Reglas de portales compartidas por el modo local y el servidor online.
// El estado no contiene objetos de dibujo, sonidos ni dependencias de Canvas.
const PORTAL_DELAY_MS = 10000;
const PORTAL_LIFE_MS = 8000;
const PORTAL_TOLERANCE = 1e-6;

function createPortalState() {
    return { portales: [], portalDelay: PORTAL_DELAY_MS, portalLife: 0, portalAge: 0 };
}

function openPortals(state, ball, vx, random = Math.random, emit = () => {}) {
    const chooseY = x => {
        for (let attempt = 0; attempt < 30; attempt++) {
            const y = 105 + Math.floor(random() * 391);
            const ahead = Math.sign(x - ball.x) === Math.sign(vx);
            if (Math.hypot(x - ball.x, y - ball.y) >= (ahead ? 135 : 85)) return y;
        }
        return ball.y < 300 ? 495 : 105;
    };
    state.portales = [
        { x: 250, y: chooseY(250), owner: 1 },
        { x: 550, y: chooseY(550), owner: 2 }
    ];
    state.portalLife = PORTAL_LIFE_MS;
    state.portalAge = 0;
    emit({ type: 'portalOpen' });
}

function closePortals(state) {
    Object.assign(state, createPortalState());
}

function advancePortals(state, ball, vx, lastPlayer, ms, random = Math.random, emit = () => {}) {
    if (!(ms > 0) || !Number.isFinite(ms)) return;
    if (state.portales.length === 0) {
        state.portalDelay -= ms;
        if (state.portalDelay <= PORTAL_TOLERANCE) openPortals(state, ball, vx, random, emit);
        return;
    }
    state.portalAge += ms;
    for (let i = 0; i < state.portales.length; i++) {
        const entry = state.portales[i];
        if (lastPlayer !== entry.owner || (entry.owner === 1 ? vx <= 0 : vx >= 0)) continue;
        const dx = ball.x - entry.x, dy = ball.y - entry.y;
        if (dx * dx / (29 * 29) + dy * dy / (49 * 49) > 1) continue;
        const exit = state.portales[1 - i];
        ball.x = exit.x + Math.sign(vx) * 48;
        ball.y = exit.y;
        emit({ type: 'teleport', entry: { ...entry }, exit: { ...exit } });
        closePortals(state);
        return;
    }
    state.portalLife -= ms;
    if (state.portalLife <= PORTAL_TOLERANCE) {
        emit({ type: 'portalClose' });
        closePortals(state);
    }
}

module.exports = { createPortalState, openPortals, closePortals, advancePortals };
