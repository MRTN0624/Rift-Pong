// Señales originales, no música: altura por tono y posición X por panorama.
export class OrientationAudio {
    constructor(prefs) { this.prefs=prefs; this.last=-Infinity; this.reference=-Infinity; this.context=null; }
    unlock() {
        if (!this.prefs.values.orientation) return;
        try { const Audio=globalThis.AudioContext||globalThis.webkitAudioContext; if(!Audio)return; this.context ||= new Audio(); if(this.context.state==='suspended') this.context.resume().catch(()=>{}); } catch {}
    }
    tone(frequency,pan,duration=.07,level=.09,type='sine') {
        const c=this.context;
        if (!this.prefs.values.orientation || this.prefs.values.orientationVolume===0 || c?.state!=='running') return;
        const osc=c.createOscillator(), gain=c.createGain(), p=c.createStereoPanner?.();
        const now=c.currentTime;
        osc.type=type; osc.frequency.value=frequency;
        gain.gain.setValueAtTime(0,now); gain.gain.linearRampToValueAtTime(Math.max(.0001,level*this.prefs.values.orientationVolume/100),now+.012); gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
        osc.connect(gain); if(p){p.pan.value=Math.max(-1,Math.min(1,pan));gain.connect(p);p.connect(c.destination);}else gain.connect(c.destination);
        osc.start(now); osc.stop(now+duration+.01);
    }
    update(scene,time) {
        if (!this.prefs.values.orientation || !scene?.pelota || scene.enPausa || scene.partidaTerminada || (scene.modoJuego==='online' && (scene.lastSnapshot?.phase!=='playing'||scene.waitingForPlayers?.()))) return;
        const slot=scene.slot || (scene.numeroJugadores===2 && this.prefs.values.orientationSlot==='two'?2:1);
        const own=slot===1?scene.pala:scene.pala2, b=scene.pelota;
        const distance=Math.abs(b.x-own.x);
        if(time-this.last>=95+distance*.38) {
            this.last=time; this.tone(240+(600-b.y)*1.15,b.x/400-1,.075,.11);
        }
        if(time-this.reference>=700) {
            this.reference=time; this.tone(150+(600-own.y)*.65, slot===1?-.9:.9,.11,.08,'triangle');
            for(const portal of scene.portales||[]) this.tone(420+(600-portal.y)*.6,portal.x/400-1,.18,.035,'triangle');
        }
    }
    effect(name) {
        if(name==='point'||name==='victory') this.tone(880,0,.24,.14,'triangle');
        if(name==='teleport'||name==='portalOpen') this.tone(540,0,.25,.13,'triangle');
    }
}
