// Objetos de presentación retenidos, dibujados mediante Canvas 2D.
class Node {
    constructor(scene,kind,x=0,y=0,args=[]) { Object.assign(this,{scene,kind,x,y,args,depth:0,scale:1,alpha:1,visible:true,children:[],handlers:{},commands:[]}); scene.nodes.push(this); }
    setDepth(v){this.depth=v;return this;} setScale(v){this.scale=v;return this;} setAlpha(v){this.alpha=v;return this;} setVisible(v){this.visible=v;return this;}
    setOrigin(){return this;} setResolution(){return this;}
    setShadow(x,y,color,blur){this.glow=blur;this.shadowColor=color;return this;}
    setColor(v){this.args[1].color=v;return this;} setText(v){this.args[0]=String(v);return this;}
    setFillStyle(color,alpha=1){this.args[2]=color;this.args[3]=alpha;return this;}
    setInteractive(opts={}){this.input={enabled:true,...opts};return this;}
    on(event,fn){this.handlers[event]=fn;return this;}
    add(nodes){for(const n of nodes){n.parent=this;this.children.push(n);}return this;}
    iterate(fn){this.children.forEach(fn);}
    destroy(){this.dead=true;this.children.forEach(n=>n.destroy());}
    clear(){this.commands=[];return this;}
    draw(r){if(this.dead||!this.visible)return;const c=r.ctx;c.save();c.translate(this.x,this.y);c.scale(this.scale,this.scale);
        const g=r.graphics();const [a,b,col,alpha=1]=this.args;
        if(this.kind==='graphics')for(const [method,args] of this.commands)g[method](...args);
        if(this.kind==='rectangle'){g.fillStyle(col,alpha*this.alpha);g.fillRect(-a/2,-b/2,a,b);}
        if(this.kind==='circle'){g.fillStyle(b,this.alpha);g.fillCircle(0,0,a);}
        if(this.kind==='text'){c.globalAlpha=this.alpha;r.text(0,0,String(a),{size:parseFloat(b.fontSize),color:b.color,glow:this.glow,shadowColor:this.shadowColor,weight:b.fontStyle || "normal",letterSpacing:b.letterSpacing || 0,stroke:b.stroke,thickness:b.strokeThickness,maxWidth:b.maxWidth||(this.parent?.children?.[0]?.kind==='rectangle'?this.parent.children[0].width-18:undefined)});}
        for(const n of this.children)n.draw(r);c.restore();
    }
    hit(p){if(!p||this.dead||!this.visible)return null;const local={x:(p.x-this.x)/this.scale,y:(p.y-this.y)/this.scale};for(const n of [...this.children].reverse()){const h=n.hit(local);if(h)return h;}if(this.input?.enabled&&this.kind==='rectangle'&&Math.abs(local.x)<=this.width/2&&Math.abs(local.y)<=this.height/2)return this;return null;}
}
for(const method of ['lineStyle','fillStyle','lineBetween','beginPath','moveTo','lineTo','strokePath','fillEllipse','strokeEllipse','fillCircle','strokeCircle','strokeRect','fillRect','fillRoundedRect'])Node.prototype[method]=function(...args){this.commands.push([method,args]);return this;};
export class CanvasScene {
    constructor(renderer,scenes,input){Object.assign(this,{renderer,scenes,input,nodes:[]});this.add={graphics:()=>new Node(this,'graphics'),container:(x,y)=>new Node(this,'container',x,y),rectangle:(x,y,w,h,color,alpha)=>Object.assign(new Node(this,'rectangle',x,y,[w,h,color,alpha]),{width:w,height:h}),circle:(x,y,r,color)=>Object.assign(new Node(this,'circle',x,y,[r,color]),{radius:r}),text:(x,y,text,style)=>new Node(this,'text',x,y,[text,style])};}
    roots(){return this.nodes.filter(n=>!n.parent&&!n.dead).sort((a,b)=>a.depth-b.depth);}
    hit(p){for(const n of this.roots().reverse()){const h=n.hit(p);if(h)return h;}return null;}
    press(p){this.hit(p)?.handlers.pointerdown?.();}
    frame(time,delta,pointer){if(delta>0)this.update(time,delta);if(this.scenes.current!==this)return;this.focusLayer?.sync();this.drawAccessibility?.();const h=this.hit(pointer);if(h!==this.hover){this.hover?.handlers.pointerout?.();h?.handlers.pointerover?.();this.hover=h;}this.renderer.canvas.style.cursor=h?.input.useHandCursor?'pointer':'default';this.renderer.begin();for(const n of this.roots())n.draw(this.renderer);this.nodes=this.nodes.filter(n=>!n.dead);}
}
