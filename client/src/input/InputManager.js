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
            this.pointer = position(e); onPress(this.pointer);
        });
        canvas.addEventListener('contextmenu', e => e.preventDefault());
        this.keys = new Set();
        window.addEventListener('keydown', e => { if (['ArrowUp','ArrowDown','Enter','Escape'].includes(e.code)) e.preventDefault(); this.keys.add(e.code); });
        window.addEventListener('keyup', e => this.keys.delete(e.code));
        window.addEventListener('blur', () => { this.keys.clear(); this.pointer = null; });
    }
    isDown(code) { return this.keys.has(code); }
}
