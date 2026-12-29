export class InputManager {
    constructor(canvas, onPress) {
        this.canvas = canvas;
        this.pointer = null;
        const position = e => {
            const r = canvas.getBoundingClientRect();
            return {x:(e.clientX-r.left)*800/r.width, y:(e.clientY-r.top)*600/r.height};
        };
        canvas.addEventListener('pointermove', e => { this.pointer = position(e); });
        canvas.addEventListener('pointerleave', () => { this.pointer = null; });
        canvas.addEventListener('pointercancel', () => { this.pointer = null; });
        canvas.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            // El foco del Canvas por clic recupera el control de la partida,
            // pero no debe pintar un contorno de navegación por teclado.
            canvas.classList?.add('rift-pointer-focus');
            canvas.focus?.({ preventScroll: true });
            this.pointer = position(e); onPress(this.pointer);
        });
        canvas.addEventListener('contextmenu', e => e.preventDefault());
        this.keys = new Set();
        this.suppressed = new Set();
        this.pressed = new Set();
        // En captura: también al tabular desde controles que gestionan
        // y detienen sus propios eventos de teclado.
        window.addEventListener('keydown', e => {
            if (!e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey)
                canvas.classList?.remove('rift-pointer-focus');
        }, true);
        window.addEventListener('keydown', e => {
            if (e.target?.closest?.('button, input, textarea, select, [contenteditable=true], [data-rift-chat]')) return;
            if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
            if (this.navigate?.(e)) {
                e.preventDefault();
                this.suppressUntilRelease(e.code);
                return;
            }
            if (['ArrowUp','ArrowDown','Enter','Escape'].includes(e.code) || (this.canvas===globalThis.document?.activeElement && Object.values(this.accessibility?.keys||{}).some(p=>Object.values(p).flat().includes(e.code)))) e.preventDefault();
            if (!this.suppressed.has(e.code)) {
                this.keys.add(e.code);
                if (!e.repeat) this.pressed.add(e.code);
            }
        });
        window.addEventListener('keyup', e => {
            this.keys.delete(e.code);
            this.suppressed.delete(e.code);
        });
        window.addEventListener('blur', () => {
            this.keys.clear();
            this.suppressed.clear();
            this.pressed.clear();
            this.pointer = null;
        });
    }
    releaseAll() {
        for (const code of this.keys) this.suppressed.add(code);
        this.keys.clear();
        this.pressed.clear();
        this.pointer = null;
    }
    suppressUntilRelease(code) {
        this.keys.delete(code);
        this.pressed.delete(code);
        this.suppressed.add(code);
    }
    isDown(code) { return this.keys.has(code); }
    consumePressed(code) { return this.pressed.delete(code); }
}
