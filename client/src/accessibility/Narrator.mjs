export class Narrator {
    constructor(prefs, locale, synth = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance) {
        Object.assign(this,{prefs,locale,synth,Utterance,unlocked:false,active:null,pending:null,last:'',serial:0});
    }
    get supported() { return !!(this.synth && this.Utterance); }
    unlock() { this.unlocked=true; }
    stop() { this.serial++; this.active=null; this.pending=null; this.last=''; this.synth?.cancel(); }
    say(message,priority=1,force=false) {
        if (!this.supported || !this.unlocked || (!force && !this.prefs.values.voice) || !message) return false;
        message=String(message);
        if (message===this.last || message===this.pending?.message) return false;
        if (this.active && this.active.priority>priority) { this.pending={message,priority,force}; return true; }
        if (this.active) { this.serial++; this.synth.cancel(); this.active=null; this.pending=null; }
        const u=new this.Utterance(message), token=++this.serial;
        u.lang=this.locale()==='es'?'es-ES':'en-US';
        u.volume=this.prefs.values.voiceVolume/100;
        u.rate=this.prefs.values.voiceRate;
        this.active={priority}; this.last=message;
        const finish=()=>{ if(token!==this.serial)return; this.active=null; this.last=''; const p=this.pending; this.pending=null; if(p)this.say(p.message,p.priority,p.force); };
        u.onend=finish; u.onerror=finish;
        try { this.synth.speak(u); return true; } catch { finish(); return false; }
    }
}
