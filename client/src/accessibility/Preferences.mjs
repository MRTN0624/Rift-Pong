export const DEFAULT_KEYS = Object.freeze({
    solo: { up: ['KeyW','ArrowUp'], down: ['KeyS','ArrowDown'], pause: ['Escape','Enter'] },
    one: { up: ['KeyW'], down: ['KeyS'], pause: ['Escape'] },
    two: { up: ['ArrowUp'], down: ['ArrowDown'], pause: ['Enter'] },
    online: { up: ['KeyW','ArrowUp'], down: ['KeyS','ArrowDown'], pause: ['Escape','Enter'] }
});
export const ALLOWED_KEYS = ['Escape','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space', ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', x => 'Key'+x), ...Array.from('0123456789', x => 'Digit'+x)];
export const DEFAULTS = { voice: false, voiceVolume: 80, voiceRate: 1, voiceChat: false, contrast: false, palette: 'standard', motion: 'system', size: 100, menuLetters: true, captions: false, orientation: false, orientationVolume: 40, orientationSlot: 'one', pointer: false };
const clone = x => JSON.parse(JSON.stringify(x));
// Cada perfil independiente tiene su propio ámbito; los dos jugadores
// locales comparten teclado, por lo que se validan conjuntamente.
export function keyAssignmentIssues(keys) {
    const issues = [];
    const scopes = [['solo'], ['one','two'], ['online']];
    for (const scope of scopes) {
        const used = new Map();
        for (const group of scope) {
            for (const action of ['up','down','pause']) {
                const list = keys?.[group]?.[action];
                if (!Array.isArray(list) || !list.length || list.length > 2 ||
                    list.some(key => !ALLOWED_KEYS.includes(key))) {
                    issues.push({ type:'missing', assignments:[{group,action}] });
                    continue;
                }
                for (const key of list) {
                    if (!used.has(key)) used.set(key,[]);
                    used.get(key).push({group,action});
                }
            }
        }
        for (const [key,assignments] of used) {
            if (assignments.length > 1) issues.push({type:'duplicate',key,assignments});
        }
    }
    return issues;
}
export function validKeys(keys) {
    return keyAssignmentIssues(keys).length === 0;
}
export class AccessibilityPreferences extends EventTarget {
    constructor(storage) {
        super(); this.storage = storage;
        let saved = {};
        try { saved = JSON.parse(storage?.getItem('rift-pong.accessibility.v1') || '{}') || {}; } catch {}
        this.values = {...DEFAULTS};
        for (const k of Object.keys(DEFAULTS)) if (this.valid(k,saved[k])) this.values[k] = saved[k];
        this.keys = validKeys(saved.keys) ? clone(saved.keys) : clone(DEFAULT_KEYS);
    }
    valid(k,v) {
        if (typeof DEFAULTS[k] === 'boolean') return typeof v === 'boolean';
        if (['voiceVolume','orientationVolume'].includes(k)) return Number.isFinite(v) && v>=0 && v<=100;
        if (k==='voiceRate') return Number.isFinite(v) && v>=.7 && v<=1.5;
        return ({palette:['standard','protan','deutan','tritan'],motion:['system','on','off'],size:[100,110,120],orientationSlot:['one','two']}[k]||[]).includes(v);
    }
    set(k,v) { if (!this.valid(k,v)) return false; this.values[k]=v; this.save(); return true; }
    setKeys(keys) { if (!validKeys(keys)) return false; this.keys=clone(keys); this.save(); return true; }
    resetKeys() { this.keys=clone(DEFAULT_KEYS); this.save(); }
    save() { try { this.storage?.setItem('rift-pong.accessibility.v1', JSON.stringify({...this.values,keys:this.keys})); } catch {} this.dispatchEvent(new Event('change')); }
    reducedMotion() { return this.values.motion==='on' || (this.values.motion==='system' && !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches); }
}
export function actionDown(input,prefs,group,action) { return (prefs?.keys?.[group]?.[action] || DEFAULT_KEYS[group][action]).some(k=>input.isDown(k)); }
export function consumePause(input,prefs,groups) {
    // Conserva también pulsaciones breves entre fotogramas, sin repetirlas.
    let pressed=false;
    for(const group of groups) for(const key of (prefs?.keys?.[group]?.pause||DEFAULT_KEYS[group].pause)){
        const pulse=input.consumePressed?.(key);
        if(input.isDown(key)||pulse)pressed=true;
    }
    return pressed;
}
export function menuDirection(event,input) {
    if (['ArrowDown','ArrowUp'].includes(event.key)) return event.key;
    if (input?.accessibility?.values.menuLetters === false) return null;
    return /^w$/i.test(event.key) ? 'ArrowUp' : /^s$/i.test(event.key) ? 'ArrowDown' : null;
}
// La navegación horizontal se mantiene separada de W/S y de la arena.
export function menuHorizontalDirection(event,input) {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return null;
    if (['ArrowLeft','ArrowRight'].includes(event.key)) return event.key;
    if (input?.accessibility?.values.menuLetters === false) return null;
    return /^a$/i.test(event.key) ? 'ArrowLeft' : /^d$/i.test(event.key) ? 'ArrowRight' : null;
}
export const keyName = (code) => code.replace(/^Key|^Digit/,'').replace('ArrowUp','↑').replace('ArrowDown','↓').replace('ArrowLeft','←').replace('ArrowRight','→').replace('Escape','Esc');
export function controlsText(prefs,group) {
    const k=prefs?.keys?.[group] || DEFAULT_KEYS[group];
    return ['up','down','pause'].map(a=>k[a].map(keyName).join('/')).join(' · ');
}
export const PALETTES = { standard:['#00E5FF','#FF4F91'], protan:['#76B7FF','#FFD166'], deutan:['#76B7FF','#FFD166'], tritan:['#A6F5C4','#FF8CAD'] };
export function mapColor(color,prefs) {
    const c=typeof color==='number'?'#'+color.toString(16).padStart(6,'0'):color;
    if (!prefs) return c;
    const hex=String(c).toUpperCase();
    const idx=['#00E5FF','#FF4F91'].indexOf(hex);
    if(idx>=0) return PALETTES[prefs.values.palette][idx];
    if(prefs.values.contrast && /^#[0-9A-F]{6}$/.test(hex)) {
        const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
        if(Math.max(...rgb)<55) return '#000000';
    }
    return c;
}
