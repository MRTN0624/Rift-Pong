// Cosmic Retrowave Audio: síntesis techno y espacial original.
export class SoundManager {
    constructor() { this.context = null; this.master = null; this.enabled = true; this.volume = .5; this.last = new Map(); }
    unlock() {
        try {
            const Audio = window.AudioContext || window.webkitAudioContext;
            if (!Audio) return;
            if (!this.context) {
                const c = this.context = new Audio();
                this.master = c.createGain();
                this.master.gain.value = this.enabled ? this.volume : 0;
                const limiter = c.createDynamicsCompressor();
                limiter.threshold.value = -18; limiter.ratio.value = 6;
                limiter.attack.value = .003; limiter.release.value = .12;
                this.bus = c.createGain(); this.bus.connect(limiter); limiter.connect(this.master);
                this.master.connect(c.destination);
                const impulse = c.createBuffer(2, Math.floor(c.sampleRate * .85), c.sampleRate);
                for (let ch=0; ch<2; ch++) {
                    const data=impulse.getChannelData(ch);
                    for(let i=0;i<data.length;i++) data[i]=(Math.random()*2-1)*(1-i/data.length)**3;
                }
                const reverb=c.createConvolver(); reverb.buffer=impulse;
                this.wet=c.createGain(); this.wet.gain.value=.18;
                this.wet.connect(reverb); reverb.connect(this.bus);
                this.echo=c.createGain(); this.echo.gain.value=.22;
                for (const [seconds,pan] of [[.135,-.75],[.2025,.75]]) {
                    const delay=c.createDelay(.5), filter=c.createBiquadFilter(), level=c.createGain();
                    delay.delayTime.value=seconds; filter.type='lowpass'; filter.frequency.value=2400;
                    level.gain.value=.42;
                    this.echo.connect(delay); delay.connect(filter); filter.connect(level);
                    if(c.createStereoPanner) { const stereo=c.createStereoPanner(); stereo.pan.value=pan; level.connect(stereo); stereo.connect(this.bus); }
                    else level.connect(this.bus);
                }
                this.noise=c.createBuffer(1,c.sampleRate,c.sampleRate);
                const data=this.noise.getChannelData(0);
                for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
            }
            if (this.context.state === 'suspended') this.context.resume().catch(()=>{});
        } catch { /* El audio no debe bloquear la aplicación. */ }
    }
    setEnabled(enabled) {
        this.enabled=Boolean(enabled);
        if(this.master) this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0,this.context.currentTime,.015);
    }
    setVolume(value) {
        if (!Number.isFinite(value)) return;
        this.volume = Math.max(0, Math.min(1, value));
        this.setEnabled(this.enabled);
    }
    voice(t, from, to, duration, type, volume, cutoff=3000, attack=.006, space=false) {
        const c=this.context, o=c.createOscillator(), f=c.createBiquadFilter(), g=c.createGain();
        o.type=type; o.frequency.setValueAtTime(from,t); o.frequency.exponentialRampToValueAtTime(to,t+duration);
        f.type='lowpass'; f.frequency.value=cutoff;
        this.envelope(g,t,duration,volume,attack);
        o.connect(f); f.connect(g); g.connect(this.bus); if(space) g.connect(this.wet);
        o.onended=()=>{o.disconnect();f.disconnect();g.disconnect();};
        o.start(t); o.stop(t+duration+.01);
    }
    envelope(g,t,d,v,a) {
        g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(v,t+Math.min(a,d*.45));
        g.gain.exponentialRampToValueAtTime(.0001,t+d);
    }
    burst(t,from,to,duration,volume,attack=.005,space=false) {
        const c=this.context, n=c.createBufferSource(), f=c.createBiquadFilter(), g=c.createGain();
        n.buffer=this.noise; f.type='bandpass'; f.Q.value=1.2;
        f.frequency.setValueAtTime(from,t); f.frequency.exponentialRampToValueAtTime(to,t+duration);
        this.envelope(g,t,duration,volume,attack);
        n.connect(f); f.connect(g); g.connect(this.bus); if(space) g.connect(this.wet);
        n.onended=()=>{n.disconnect();f.disconnect();g.disconnect();}; n.start(t, Math.random() * Math.max(0, 1-duration)); n.stop(t+duration);
    }
    // Osciladores ligeramente desafinados y filtro resonante dinámico.
    synth(t, hz, end, d, volume, {attack=.008, low=350, high=3200, q=2, space=false, type='sawtooth'}={}) {
        const c=this.context, filter=c.createBiquadFilter(), gain=c.createGain();
        filter.type='lowpass'; filter.Q.value=q;
        filter.frequency.setValueAtTime(low,t);
        filter.frequency.exponentialRampToValueAtTime(high,t+Math.min(d*.45,Math.max(.012,attack)));
        filter.frequency.exponentialRampToValueAtTime(Math.max(100,low*.7),t+d);
        this.envelope(gain,t,d,volume,attack);
        filter.connect(gain); gain.connect(this.bus);
        if(space) { gain.connect(this.wet); gain.connect(this.echo); }
        const voices=[-7,7].map(detune=>{
            const o=c.createOscillator(), level=c.createGain();
            o.type=type; o.detune.value=detune; level.gain.value=.5;
            o.frequency.setValueAtTime(hz,t); o.frequency.exponentialRampToValueAtTime(end,t+d);
            o.connect(level); level.connect(filter); o.start(t); o.stop(t+d+.01);
            return [o,level];
        });
        voices[1][0].onended=()=>{ voices.flat().forEach(n=>n.disconnect()); filter.disconnect(); gain.disconnect(); };
    }
    play(name) {
        if(!this.enabled || !this.bus || this.context.state!=='running') return;
        const t=this.context.currentTime;
        const interval={wall:.035,paddle:.045,click:.04}[name] || 0;
        if(t-(this.last.get(name) ?? -Infinity)<interval) return;
        this.last.set(name,t);
        const pitch=1+(Math.random()-.5)*.045;
        const v=(a,b,d,type,g,cut=3000,attack=.006,space=false,delay=0)=>this.voice(t+delay,a,b,d,type,g,cut,attack,space);
        const n=(a,b,d,g,attack=.005,space=false,delay=0)=>this.burst(t+delay,a,b,d,g,attack,space);
        const s=(a,b,d,g,opt={},delay=0)=>this.synth(t+delay,a,b,d,g,opt);
        const airy={space:true,attack:.08,low:450,high:3800,q:2.5};
        const pluck={space:true,attack:.008,low:650,high:3800,q:1.6};
        switch(name) {
            case 'click': v(880,660,.045,'triangle',.17); n(6500,3500,.022,.09,.001); break;
            case 'paddle':
                v(155*pitch,52,.16,'sine',.68,600,.002);
                n(5500,1900,.028,.19,.001);
                s(220*pitch,110,.105,.25,{low:500,high:2500,q:1.2}); break;
            case 'wall':
                s(440*pitch,330,.095,.18,{type:'square',low:550,high:2200,q:2});
                v(220,95,.075,'sine',.23,600,.002); break;
            case 'portalOpen':
                s(55,110,.78,.28,{...airy,attack:.42,low:180,high:4200});
                s(110,220,.76,.17,{...airy,attack:.36});
                n(220,5800,.73,.19,.42,true);
                [220,329.63,440,523.25].forEach((hz,i)=>s(hz,hz,.26,.12,pluck,.24+i*.105));
                v(120,55,.24,'sine',.4,500,.004,false,.64); break;
            case 'teleport':
                s(880,110,.27,.25,{...pluck,high:6500,q:4});
                s(110,880,.32,.23,{...airy,attack:.035,q:3},.045);
                n(5800,500,.24,.18,.003,true);
                v(145,48,.23,'sine',.42,500,.002); break;
            case 'portalClose':
                s(440,55,.48,.27,{...airy,attack:.012,high:2600,q:3});
                s(220,55,.43,.15,{...airy,attack:.02,type:'triangle'});
                n(2800,160,.4,.15,.008,true); v(110,38,.36,'sine',.35,500,.004); break;
            case 'point':
                v(140,55,.19,'sine',.5,600,.002);
                [220,329.63,440].forEach((hz,i)=>s(hz,hz,.28,.19,pluck,i*.085));
                s(110,110,.32,.17,{...airy,attack:.025},.16); break;
            case 'victory':
                // Motivo original en la menor, con resolución luminosa en la mayor.
                [220,329.63,440,523.25,587.33,659.25].forEach((hz,i)=>{
                    s(hz,hz,.32,.15,pluck,i*.125);
                    v(hz/2,hz/2,.12,'triangle',.15,1400,.004,false,i*.125);
                });
                [110,220,277.18,329.63,440,554.37].forEach(hz=>s(hz,hz,1.05,.105,{...airy,attack:.075},.75));
                v(110,55,.24,'sine',.44,600,.002,false,.75);
                n(900,6500,.65,.11,.4,true,.42); break;
            case 'pause': s(440,110,.26,.19,{...pluck,high:2000}); break;
            case 'resume': s(110,440,.26,.19,{...airy,attack:.035}); v(660,660,.09,'triangle',.12,1800,.004,true,.19); break;
        }
    }
}
