import test from 'node:test';
import assert from 'node:assert/strict';
import { AccessibilityPreferences, DEFAULT_KEYS, actionDown, consumePause, validKeys, keyAssignmentIssues, menuDirection, menuHorizontalDirection, mapColor } from '../src/accessibility/Preferences.mjs';
import { handleNativeHorizontal, handleCheckboxEnter } from '../src/accessibility/AccessibilityPanel.mjs';
import { Narrator } from '../src/accessibility/Narrator.mjs';
import { localPlayerName } from '../src/rendering/PlayerLabels.mjs';
const store=()=>{const map=new Map();return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)}};
test('Accesibilidad: preferencias independientes, persistencia y recuperación de datos corruptos',()=>{
    const s=store(),p=new AccessibilityPreferences(s);
    assert.equal(p.values.voice,false);assert.equal(p.values.palette,'standard');
    assert(p.set('voiceVolume',45));assert(p.set('palette','deutan'));assert(!p.set('voiceVolume',101));
    const q=new AccessibilityPreferences(s);assert.equal(q.values.palette,'deutan');assert.equal(q.values.voiceVolume,45);
    s.setItem('rift-pong.accessibility.v1','{"voice":1,"size":999,"keys":{}}');
    const r=new AccessibilityPreferences(s);assert.equal(r.values.voice,false);assert.equal(r.values.size,100);assert.deepEqual(r.keys,DEFAULT_KEYS);
});
test('Accesibilidad: los cuatro perfiles y sus pausas; conflictos y restablecimiento',()=>{
    const p=new AccessibilityPreferences(store());assert(validKeys(p.keys));
    const input={isDown:key=>key==='Enter'};
    assert(actionDown(input,p,'solo','pause'));assert(actionDown(input,p,'two','pause'));assert(!actionDown(input,p,'one','pause'));assert(actionDown(input,p,'online','pause'));
    const k=structuredClone(p.keys);k.one.up=['ArrowUp'];assert(!p.setKeys(k));k.one.up=['KeyQ'];assert(p.setKeys(k));assert(actionDown({isDown:c=>c==='KeyQ'},p,'one','up'));
    p.resetKeys();assert.deepEqual(p.keys,DEFAULT_KEYS);
    const queued=new Set(['Enter']);const tap={isDown:()=>false,consumePressed:code=>queued.delete(code)};assert(consumePause(tap,p,['solo']));assert(!consumePause(tap,p,['solo']));
});
test('Accesibilidad: W/S opcionales sin perder flechas; colores alternativos sin cambiar acciones',()=>{
    const p=new AccessibilityPreferences(store()),i={accessibility:p};
    assert.equal(menuDirection({key:'s'},i),'ArrowDown');assert.equal(menuDirection({key:'W'},i),'ArrowUp');
    p.set('menuLetters',false);assert.equal(menuDirection({key:'s'},i),null);assert.equal(menuDirection({key:'ArrowDown'},i),'ArrowDown');
    assert.equal(mapColor(0x00e5ff,p),'#00e5ff'.toUpperCase());p.set('palette','protan');assert.notEqual(mapColor('#00E5FF',p),mapColor('#FF4F91',p));assert.equal(mapColor('#66E8A5',p),'#66E8A5');
});
test('Accesibilidad: voz optativa, prioridad, idioma y volumen',()=>{
    const p=new AccessibilityPreferences(store()),spoken=[],synth={speak:u=>spoken.push(u),cancel:()=>{}};
    class Utterance {constructor(text){this.text=text;}}
    const n=new Narrator(p,()=> 'en',synth,Utterance);
    assert(!n.say('menu'));n.unlock();assert(!n.say('menu'));
    p.set('voice',true);p.set('voiceVolume',35);assert(n.say('score',2));assert.equal(spoken[0].lang,'en-US');assert.equal(spoken[0].volume,.35);
    n.say('focus',1);assert.equal(spoken.length,1);spoken[0].onend();assert.equal(spoken[1].text,'focus');n.stop();assert.equal(n.active,null);
});
test('Accesibilidad: nombres locales opcionales, IA y validación compartida',()=>{
    assert.equal(localPlayerName(['Martín','Lucía'],1,2),'Martín');assert.equal(localPlayerName(['Martín','Lucía'],2,2),'Lucía');
    assert.equal(localPlayerName(['Martín'],2,1),'IA');assert.equal(localPlayerName(['<script>'],1,1),'Jugador 1');
});

test('Accesibilidad: A/D equivalen a izquierda/derecha y respetan la opción de letras',()=>{
    const p=new AccessibilityPreferences(store()),i={accessibility:p};
    for (const [key,expected] of [['a','ArrowLeft'],['A','ArrowLeft'],['d','ArrowRight'],['D','ArrowRight'],['ArrowLeft','ArrowLeft'],['ArrowRight','ArrowRight']])
        assert.equal(menuHorizontalDirection({key},i),expected);
    assert.equal(menuHorizontalDirection({key:'a',ctrlKey:true},i),null);
    assert.equal(menuHorizontalDirection({key:'d',isComposing:true},i),null);
    p.set('menuLetters',false);
    assert.equal(menuHorizontalDirection({key:'a'},i),null);
    assert.equal(menuHorizontalDirection({key:'ArrowRight'},i),'ArrowRight');
});
test('Accesibilidad: A/D ajustan rangos y selectores nativos sin interceptar texto',()=>{
    const p=new AccessibilityPreferences(store());
    const range=new EventTarget();
    Object.assign(range,{tagName:'INPUT',type:'range',value:'50',
        stepDown(){this.value=String(Math.max(0,+this.value-5));},
        stepUp(){this.value=String(Math.min(100,+this.value+5));}});
    let changes=0,inputs=0;
    range.addEventListener('change',()=>changes++);
    range.addEventListener('input',()=>inputs++);
    function press(target,key,extra={}) {
        const e={target,key,...extra,preventDefault(){this.defaultPrevented=true;}};
        return [handleNativeHorizontal(e,p),!!e.defaultPrevented];
    }
    assert.deepEqual(press(range,'d'),[true,true]); assert.equal(range.value,'55');
    assert.deepEqual(press(range,'A'),[true,true]); assert.equal(range.value,'50');
    range.value='100';assert.deepEqual(press(range,'d'),[true,true]);assert.equal(range.value,'100');
    assert.equal(changes,2);assert.equal(inputs,2);
    const select=new EventTarget();
    Object.assign(select,{tagName:'SELECT',multiple:false,size:0,options:[{value:'a'},{value:'b',disabled:true},{value:'c'}],selectedIndex:0});
    Object.defineProperty(select,'value',{get(){return this.options[this.selectedIndex].value;}});
    assert.deepEqual(press(select,'d'),[true,true]);assert.equal(select.value,'c');
    assert.deepEqual(press(select,'a'),[true,true]);assert.equal(select.value,'a');
    assert.deepEqual(press({tagName:'INPUT',type:'text',value:'Ada'},'a'),[false,false]);
    assert.deepEqual(press(range,'a',{ctrlKey:true}),[false,false]);
    p.set('menuLetters',false);assert.deepEqual(press(range,'a'),[false,false]);
});

test('Accesibilidad: Enter alterna casillas una sola vez; los otros controles mantienen su activación nativa',()=>{
    let clicks=0;
    const target={type:'checkbox',disabled:false,click(){clicks++;}};
    const event=extra=>({target,key:'Enter',preventDefault(){this.prevented=true;},...extra});
    let e=event();assert(handleCheckboxEnter(e));assert(e.prevented);assert.equal(clicks,1);
    e=event({repeat:true});assert(handleCheckboxEnter(e));assert(e.prevented);assert.equal(clicks,1);
    for(const override of [{key:' '},{ctrlKey:true},{target:{...target,disabled:true}},{target:{type:'range'}}]){
        e=event(override);assert(!handleCheckboxEnter(e));assert(!e.prevented);
    }
});
test('Accesibilidad: conflictos detallados en los ámbitos correctos y sin guardar borradores inválidos',()=>{
    const p=new AccessibilityPreferences(store());const k=structuredClone(p.keys);
    // Las teclas pueden coincidir en modos independientes.
    k.online.up=['KeyW'];k.solo.up=['KeyW'];assert(validKeys(k));
    // Caso S/S dentro del mismo perfil.
    k.solo.up=['KeyS'];
    let issues=keyAssignmentIssues(k);
    assert.deepEqual(issues.find(i=>i.key==='KeyS').assignments,[{group:'solo',action:'up'},{group:'solo',action:'down'}]);
    assert(!p.setKeys(k));assert.deepEqual(p.keys,DEFAULT_KEYS);
    k.solo.up=['KeyW'];
    // Conflicto simultáneo entre las dos personas locales, incluso si es otra acción.
    k.one.pause=['ArrowDown'];issues=keyAssignmentIssues(k);
    assert.deepEqual(issues.find(i=>i.key==='ArrowDown').assignments,[{group:'one',action:'pause'},{group:'two',action:'down'}]);
    k.one.pause=['Escape'];k.two.pause=[];assert.equal(keyAssignmentIssues(k)[0].type,'missing');
    k.two.pause=['Enter'];assert(p.setKeys(k));assert.deepEqual(keyAssignmentIssues(k),[]);
});
