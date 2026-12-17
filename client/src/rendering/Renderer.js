const css = color => typeof color === 'number' ? '#' + color.toString(16).padStart(6, '0') : color;

// Primitivas de dibujo inmediatas sobre Canvas 2D.
export class Renderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        if (!this.ctx) throw new Error('Canvas 2D no disponible.');
    }
    begin(color = '#050611') {
        const c = this.ctx;
        c.setTransform(this.canvas.width / 800, 0, 0, this.canvas.height / 600, 0, 0);
        c.globalAlpha = 1;
        c.fillStyle = color;
        c.fillRect(0, 0, 800, 600);
    }
    graphics() { return new Graphics(this.ctx); }
    text(x, y, value, {size=20, color='#FFFFFF', stroke, thickness=0, glow=0, shadowColor=color, weight="bold", letterSpacing=0} = {}) {
        const c = this.ctx;
        c.save();
        c.font = `${weight} ${size}px Arial`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = color;
        if ('letterSpacing' in c) c.letterSpacing = `${letterSpacing}px`;
        if (glow) { c.shadowColor = shadowColor; c.shadowBlur = glow * 2; }
        if (stroke && thickness) { c.strokeStyle = stroke; c.lineWidth = thickness; c.lineJoin = 'round'; c.strokeText(value,x,y); }
        c.fillText(value,x,y);
        c.restore();
    }
}
class Graphics {
    constructor(ctx) { this.c=ctx; this.lineStyle(1,0xffffff,1); this.fillStyle(0xffffff,1); }
    clear() {} // El fotograma completo se limpia en Renderer.begin().
    lineStyle(width,color,alpha=1) { this.line=[width,css(color),alpha]; }
    fillStyle(color,alpha=1) { this.fill=[css(color),alpha]; }
    beginPath() { this.c.beginPath(); }
    moveTo(x,y) { this.c.moveTo(x,y); }
    lineTo(x,y) { this.c.lineTo(x,y); }
    strokePath() { const c=this.c; c.save(); [c.lineWidth,c.strokeStyle,c.globalAlpha]=this.line; c.stroke(); c.restore(); }
    fillPath() { const c=this.c; c.save(); [c.fillStyle,c.globalAlpha]=this.fill; c.fill(); c.restore(); }
    lineBetween(x,y,x2,y2) { this.beginPath(); this.moveTo(x,y); this.lineTo(x2,y2); this.strokePath(); }
    ellipse(x,y,w,h) { this.beginPath(); this.c.ellipse(x,y,w/2,h/2,0,0,Math.PI*2); }
    fillEllipse(x,y,w,h) { this.ellipse(x,y,w,h); this.fillPath(); }
    strokeEllipse(x,y,w,h) { this.ellipse(x,y,w,h); this.strokePath(); }
    fillCircle(x,y,r) { this.fillEllipse(x,y,r*2,r*2); }
    strokeCircle(x,y,r) { this.strokeEllipse(x,y,r*2,r*2); }
    strokeRect(x,y,w,h) { this.beginPath(); this.c.rect(x,y,w,h); this.strokePath(); }
    fillRoundedRect(x,y,w,h,r) { this.beginPath(); this.c.roundRect(x,y,w,h,r); this.fillPath(); }
    fillRect(x,y,w,h) { this.beginPath(); this.c.rect(x,y,w,h); this.fillPath(); }
}
