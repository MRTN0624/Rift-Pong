import { mapColor } from '../accessibility/Preferences.mjs';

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
        c.fillStyle = mapColor(color,this.accessibility);
        c.fillRect(0, 0, 800, 600);
    }
    graphics() { return new Graphics(this.ctx,this.accessibility); }
    text(x, y, value, {size=20, color='#FFFFFF', stroke, thickness=0, glow=0, shadowColor=color, weight="bold", letterSpacing=0, maxWidth} = {}) {
        const c = this.ctx;
        c.save();
        const factor=(this.accessibility?.values.size||100)/100;
        c.font = `${weight} ${size*factor}px Arial`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = this.accessibility?.values.contrast && ['#B6A6C5','#D9DFFB','#AABBDD','#C4D1EE'].includes(String(color).toUpperCase()) ? '#FFFFFF' : mapColor(color,this.accessibility);
        if ('letterSpacing' in c) c.letterSpacing = `${letterSpacing}px`;
        if (glow) { c.shadowColor = mapColor(shadowColor,this.accessibility); c.shadowBlur = glow * 2; }
        if (stroke && thickness) { c.strokeStyle = mapColor(stroke,this.accessibility); c.lineWidth = thickness; c.lineJoin = 'round'; if(maxWidth&&factor>1)c.strokeText(value,x,y,maxWidth);else c.strokeText(value,x,y); }
        if(maxWidth&&factor>1)c.fillText(value,x,y,maxWidth);else c.fillText(value,x,y);
        c.restore();
    }
}
class Graphics {
    constructor(ctx,prefs) { this.c=ctx;this.prefs=prefs; this.lineStyle(1,0xffffff,1); this.fillStyle(0xffffff,1); }
    clear() {} // El fotograma completo se limpia en Renderer.begin().
    lineStyle(width,color,alpha=1) { this.line=[width,mapColor(color,this.prefs),alpha]; }
    fillStyle(color,alpha=1) { this.fill=[mapColor(color,this.prefs),alpha]; }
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
