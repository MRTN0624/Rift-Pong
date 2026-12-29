import { language,t } from '../i18n/LanguageManager.mjs';
import { localPlayerName,playerName } from '../rendering/PlayerLabels.mjs';
import { controlsText,PALETTES } from './Preferences.mjs';
import { Narrator } from './Narrator.mjs';
import { OrientationAudio } from './OrientationAudio.mjs';
export class AccessibilityController {
    constructor(scenes,doc=document) {
        this.scenes=scenes;this.prefs=scenes.accessibility;this.doc=doc;
        this.narrator=new Narrator(this.prefs,()=>language.current);
        this.orientation=new OrientationAudio(this.prefs);
        this.toggle=doc.createElement('button');this.toggle.type='button';this.toggle.id='rift-voice-toggle';doc.body.prepend(this.toggle);
        this.live=doc.createElement('div');this.live.className='chat-visually-hidden';this.live.setAttribute('role','status');this.live.setAttribute('aria-live','polite');this.live.setAttribute('aria-atomic','true');doc.body.append(this.live);
        this.caption=doc.createElement('div');this.caption.id='rift-access-caption';this.caption.hidden=true;doc.body.append(this.caption);
        this.toggle.onclick=()=>this.toggleVoice();
        const activate=()=>{this.orientation.unlock();if(this.narrator.unlocked)return;this.narrator.unlock();if(this.prefs.values.voice){this.narrator.say(this.describe(),2);return;}let prompted=false;try{prompted=!!this.prefs.storage?.getItem('rift-pong.voicePrompt.v1');this.prefs.storage?.setItem('rift-pong.voicePrompt.v1','1');}catch{}if(!prompted)this.narrator.say(t('access.voicePrompt'),1,true);};
        doc.addEventListener('pointerdown',activate,true);doc.addEventListener('keydown',activate,true);
        doc.addEventListener('keydown',e=>{if(e.code==='F2'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();e.stopPropagation();this.toggleVoice();}},true);
        doc.addEventListener('focusin',e=>{const node=e.target;if(node===scenes.renderer.canvas){this.narrator.say(this.describe(),1);return;}if(node===this.toggle)return;const label=node.getAttribute?.('aria-label')||node.labels?.[0]?.textContent||node.textContent;const pressed=node.getAttribute?.('aria-pressed');const state=pressed!==null&&pressed!==undefined?' · '+t('access.option.'+(pressed==='true'?'on':'off')):node.type==='checkbox'?' · '+t('access.option.'+(node.checked?'on':'off')):node.type==='range'?' · '+node.value:'';if(label?.trim())this.narrator.say(label.trim()+state,1);});
        doc.addEventListener('change',e=>{const n=e.target;if(n.tagName==='SELECT'||n.type==='checkbox'||n.type==='range'){const value=n.type==='checkbox'?t('access.option.'+(n.checked?'on':'off')):n.tagName==='SELECT'?n.selectedOptions[0]?.textContent:n.value;this.narrator.say(value,1);}});
        this.prefs.addEventListener('change',()=>this.apply());language.addEventListener('change',()=>{this.apply();this.lastStatus='';this.lastScore='';this.lastScene=null;});
        this.apply();
    }
    apply(){
        const v=this.prefs.values;this.toggle.textContent=t('access.voiceToggle');this.toggle.disabled=!this.narrator.supported;this.toggle.setAttribute('aria-pressed',String(v.voice));this.toggle.title=t('access.voiceHelp');
        const root=this.doc.documentElement;root.dataset.highContrast=String(v.contrast);root.style.setProperty('--rift-text-scale',v.size/100);const [one,two]=PALETTES[v.palette];root.style.setProperty('--rift-player-one',one);root.style.setProperty('--rift-player-two',two);
        if(!v.voice && this.wasVoice)this.narrator.stop();if(v.voice&&!this.wasVoice)this.narrator.say(t('access.voiceOn')+'. '+this.describe(),2);
        this.wasVoice=v.voice;if(!v.captions)this.caption.hidden=true;
    }
    toggleVoice(){if(!this.narrator.supported)return;this.narrator.unlock();const active=!this.prefs.values.voice;this.prefs.set('voice',active);if(!active)this.narrator.say(t('access.voiceOff'),2,true);}
    names(s){return [1,2].map(slot=>s.modoJuego==='online'||s.routeName==='OnlineResultScene'?playerName(this.scenes.lobby.room,slot):localPlayerName(s.nombres,slot,s.numeroJugadores));}
    describe(){const s=this.scenes.current;if(!s)return '';let out=t('access.scene.'+s.routeName);if(s.pelota){const names=this.names(s);const slots=s.modoJuego==='online'?[s.slot||1]:s.numeroJugadores===1?[1]:[1,2];out+=' · '+slots.map(slot=>t('access.controls',{name:names[slot-1],keys:controlsText(this.prefs,s.modoJuego==='online'?'online':s.numeroJugadores===1?'solo':slot===1?'one':'two')})).join(' · ');}if(s.ganador){out+=' · '+t('access.winner',{name:this.names(s)[s.ganador==='Jugador 1'?0:1]});if(s.puntuaciones)out+=' · '+this.score(s,s.puntuaciones);}if(s.routeName==='OnlineResultScene'){const result=s.lobby?.match; if(result){out+=' · '+t(s.won?'result.win':'result.loss');const winner=result.winner; if(winner===1||winner===2)out+=' · '+t('access.winner',{name:this.names(s)[winner-1]});if(result.scores)out+=' · '+this.score(s,result.scores);}}return out;}
    score(s,values){const [one,two]=this.names(s);return t('access.score',{one,two,a:values[0],b:values[1]});}
    announce(msg,priority=2,live=true){if(!msg)return;if(live)this.live.textContent=msg;this.narrator.say(msg,priority);}
    frame(time){
        const s=this.scenes.current;if(!s)return;
        if(this.lastScene!==s){this.lastScene=s;this.lastStatus='';this.lastScore='';this.lastPhase=undefined;this.lastPause=undefined;const description=this.describe();this.scenes.renderer.canvas.setAttribute('aria-label',description);this.announce(description,2);}
        if(s.pelota){
            const score=[s.puntos1,s.puntos2].join(':');if(this.lastScore!==score){if(this.lastScore)this.announce(this.score(s,[s.puntos1,s.puntos2]));this.lastScore=score;}
            if(this.lastPause!==s.enPausa){if(this.lastPause!==undefined)this.announce(t(s.enPausa?'access.paused':'access.resumed'));this.lastPause=s.enPausa;}
            const phase=s.lastSnapshot?.phase;if(phase!==this.lastPhase){if(phase==='countdown')this.announce(t('game.prepare'));this.lastPhase=phase;}
            if(s.infoError&&s.info?.args?.[0]&&s.info.args[0]!==this.lastStatus){this.lastStatus=s.info.args[0];this.announce(this.lastStatus);}
        }
        const status=s.live?.textContent||s.status||s.modal||s.subtitulo;if(status && status!==this.lastStatus){this.lastStatus=status;this.announce(status,2,false);}
        const online=s.routeName?.startsWith('Online');const lobby=this.scenes.lobby;
        if(online){if(this.connection!==lobby.state){this.connection=lobby.state;this.announce(t(lobby.state==='connected'?'access.connected':lobby.state==='reconnecting'?'access.disconnected':'lobby.waitConnection'),2);}}
        else this.connection=undefined;
        const messages=lobby.chatMessages||[],room=lobby.session?.code;
        if(room!==this.chatRoom || !lobby.chatReady || !this.chatReady){this.chatRoom=room;this.seen=new Set(messages.map(m=>m.id));}
        else {for(const m of messages){if(!this.seen?.has(m.id)&&online&&this.prefs.values.voiceChat&&this.scenes.settings.chatEnabled&&m.slot!==lobby.session?.slot)this.announce(t('access.chat',{name:m.name||playerName(lobby.room,m.slot),message:m.text}),0,false);}this.seen=new Set(messages.map(m=>m.id));}
        this.chatReady=lobby.chatReady;
        this.orientation.update(s,time);
        if(!this.caption.hidden&&performance.now()>this.captionUntil)this.caption.hidden=true;
    }
    effect(name){this.orientation.effect(name);if(!this.prefs.values.captions)return;const key='access.effect.'+name;const message=t(key);if(message===key)return;const critical=['point','victory','teleport','portalOpen','portalClose','pause','resume'].includes(name);if(!critical&&this.captionCritical&&performance.now()<this.captionUntil)return;this.captionCritical=critical;this.caption.textContent=message;this.caption.hidden=false;this.captionUntil=performance.now()+(critical?1350:700);}
}
