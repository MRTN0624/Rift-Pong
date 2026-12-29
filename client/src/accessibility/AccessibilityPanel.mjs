import { t } from '../i18n/LanguageManager.mjs';
import { ALLOWED_KEYS, keyName, menuHorizontalDirection, menuDirection, keyAssignmentIssues } from './Preferences.mjs';

// A/D y las flechas horizontales ajustan valores sin modificar el foco.
export function handleNativeHorizontal(event,prefs) {
    const direction=menuHorizontalDirection(event,{accessibility:prefs});
    const control=event.target;
    if (!direction || !control || control.disabled) return false;
    const delta=direction==='ArrowLeft'?-1:1;
    const before=control.value;
    if (control.tagName==='INPUT' && control.type==='range') {
        if (delta<0) control.stepDown(); else control.stepUp();
    } else if (control.tagName==='SELECT' && !control.multiple && control.size<=1) {
        let next=control.selectedIndex+delta;
        while (next>=0 && next<control.options.length &&
                (control.options[next].disabled || control.options[next].parentElement?.disabled)) next+=delta;
        if(next>=0 && next<control.options.length) control.selectedIndex=next;
    } else return false;
    event.preventDefault();
    if(control.value!==before) {
        control.dispatchEvent(new Event('input',{bubbles:true}));
        control.dispatchEvent(new Event('change',{bubbles:true}));
    }
    return true;
}

export function handleCheckboxEnter(event) {
    const n=event.target;
    if(event.key!=='Enter' || n?.type!=='checkbox' || n.disabled ||
        event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return false;
    event.preventDefault();
    if(!event.repeat) n.click();
    return true;
}

const clone = value => JSON.parse(JSON.stringify(value));
const groups=['solo','one','two','online'];
const actions=['up','down','pause'];

export function openAccessibility(scene) {
    const prefs=scene.scenes.accessibility;
    if(!prefs || scene.accessDialog) return;
    const d=document.createElement('dialog');
    d.className='rift-access-dialog';d.setAttribute('aria-labelledby','access-heading');
    const el=(tag,text,parent)=>{const n=document.createElement(tag);if(text)n.textContent=text;parent.append(n);return n;};
    const surface=el('div',null,d);surface.className='rift-access-surface';
    const title=el('h1',t('access.title'),surface);title.id='access-heading';title.className='chat-visually-hidden';
    const body=el('div',null,surface);body.className='rift-access-content';
    const footer=el('footer',null,surface);footer.className='rift-access-footer';
    const button=(key,parent,action,color='steel')=>{
        const n=el('button',t(key),parent);n.type='button';n.dataset.color=color;
        n.onclick=()=>{n.focus({preventScroll:true});scene.scenes.sound?.play('click');action();};return n;
    };
    let page='home',lastPage='voice',draft=clone(prefs.keys),profile='solo';
    let status,controls=[],voice=null,editor,profileSelect,categoryButtons={},closed=false;
    const back=button('button.back',footer,()=>goBack(),'amber');
    const available=()=>[...d.querySelectorAll('button,input,select')].filter(n=>!n.disabled&&!n.closest('[hidden]'));
    const focusFirst=()=>available()[0]?.focus();
    const updateGeometry=()=>{
        const r=scene.renderer.canvas.getBoundingClientRect();
        const key=[r.left,r.top,r.width,r.height].join(':');
        if(d.geometryKey===key)return;
        d.geometryKey=key;
        Object.assign(d.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
        surface.style.transform='scale('+r.width/800+','+r.height/600+')';
    };
    d.syncGeometry=updateGeometry;
    const heading=key=>{const h=el('h2',t(key),body);h.className='rift-access-section-title';};
    const help=key=>{const p=el('p',t(key),body);p.className='rift-access-help';};
    const row=(key)=>{const l=el('label',t(key),body);l.className='rift-pref';return l;};
    const check=key=>{
        const l=row('access.'+key);const n=el('input',null,l);n.type='checkbox';n.checked=prefs.values[key];
        n.addEventListener('change',()=>prefs.set(key,n.checked));return n;
    };
    const range=(key,min,max,step)=>{
        const l=row('access.'+key);const wrap=el('span',null,l);wrap.className='rift-access-range';
        const n=el('input',null,wrap);Object.assign(n,{type:'range',min:String(min),max:String(max),step:String(step),value:String(prefs.values[key])});
        n.setAttribute('aria-label',t('access.'+key));
        const output=el('output',n.value,wrap);output.setAttribute('aria-hidden','true');
        n.addEventListener('input',()=>{prefs.set(key,Number(n.value));output.value=n.value;});
    };
    const select=(key,choices)=>{
        const l=row('access.'+key);const n=el('select',null,l);
        for(const v of choices){const o=el('option',t('access.option.'+v),n);o.value=String(v);}
        n.value=String(prefs.values[key]);n.addEventListener('change',()=>prefs.set(key,typeof prefs.values[key]==='number'?Number(n.value):n.value));
    };
    const normalized=()=>{
        const result=clone(draft);
        for(const p of Object.values(result)) for(const a of actions) p[a]=p[a].filter(Boolean);
        return result;
    };
    const assignmentLabel=({group,action})=>t('access.group.'+group)+' · '+t('access.action.'+action);
    const issueText=issue=>issue.type==='duplicate'?
        t('access.duplicateKey',{key:keyName(issue.key),actions:issue.assignments.map(assignmentLabel).join(' / ')}):
        t('access.missingKey',{action:assignmentLabel(issue.assignments[0])});
    const updateValidation=(message,announce=false)=>{
        const issues=keyAssignmentIssues(normalized());
        for(const {group,action,n} of controls){
            const invalid=issues.some(issue=>issue.assignments.some(a=>a.group===group&&a.action===action)&&
                (issue.type==='missing'||n.value===issue.key));
            n.setAttribute('aria-invalid',String(invalid));
            if(invalid)n.setAttribute('aria-describedby','access-key-status');else n.removeAttribute('aria-describedby');
        }
        status.dataset.error=String(issues.length>0);
        const info=issues.length?issues.map(issueText).join(' · '):message||(
            JSON.stringify(normalized())===JSON.stringify(prefs.keys)?t('access.keysSaved'):t('access.keysPending'));
        if(status.textContent!==info)status.textContent=info;
        if(announce)scene.scenes.accessController?.announce(info,2,false);
        return issues;
    };
    function renderProfile(){
        const wasEditing=editor.contains(document.activeElement);
        editor.replaceChildren();controls=[];
        for(const action of actions){
            const line=el('div',null,editor);line.className='rift-key-row';
            el('span',t('access.action.'+action),line);
            for(let i=0;i<2;i++){
                const group=profile;
                const n=el('select',null,line);n.setAttribute('aria-label',assignmentLabel({group,action})+' · '+(i+1));
                for(const key of ['',...ALLOWED_KEYS]){const o=el('option',key?keyName(key):t('access.none'),n);o.value=key;}
                n.value=draft[group][action][i]||'';
                controls.push({group,action,i,n});
                n.addEventListener('change',()=>{draft[group][action][i]=n.value;updateValidation(undefined,true);});
            }
        }
        updateValidation();
        if(wasEditing)controls[0]?.n.focus();
    }
    function renderKeys(){
        heading('access.editKeys');
        const l=row('access.profile');profileSelect=el('select',null,l);
        for(const group of groups){const o=el('option',t('access.group.'+group),profileSelect);o.value=group;}
        profileSelect.value=profile;
        editor=el('div',null,body);editor.className='rift-access-key-editor';
        status=el('p',null,body);status.className='rift-access-key-status';status.id='access-key-status';status.setAttribute('role','status');
        // El selector de perfil cambia la vista, no descarta el borrador.
        profileSelect.addEventListener('change',()=>{profile=profileSelect.value;renderProfile();});
        const buttons=el('div',null,body);buttons.className='rift-access-actions';
        button('access.saveKeys',buttons,()=>{
            const issues=updateValidation(undefined,true);
            if(issues.length){
                profile=issues[0].assignments[0].group;profileSelect.value=profile;renderProfile();
                controls.find(c=>c.n.getAttribute('aria-invalid')==='true')?.n.focus();
                return;
            }
            if(prefs.setKeys(normalized())){
                draft=clone(prefs.keys);scene.scenes.input?.releaseAll();updateValidation(t('access.keysSaved'),true);
            }
        },'green');
        button('access.resetKeys',buttons,()=>{
            prefs.resetKeys();draft=clone(prefs.keys);renderProfile();scene.scenes.input?.releaseAll();
            updateValidation(t('access.keysReset'),true);
        },'purple');
        renderProfile();
    }
    function render(next,focusKey){
        page=next;body.replaceChildren();body.dataset.page=page;body.scrollTop=0;voice=null;
        if(page==='home'){
            categoryButtons={};
            for(const [id,key] of [['voice','voiceSection'],['visual','visualSection'],['controls','controlsSection'],['orientation','orientationMenu']]){
                categoryButtons[id]=button('access.'+key,body,()=>{lastPage=id;render(id);});
                categoryButtons[id].classList.add('rift-access-category');
            }
        }else if(page==='voice'){
            heading('access.voiceSection');voice=check('voice');range('voiceVolume',0,100,5);range('voiceRate',.7,1.5,.1);check('voiceChat');
            help('access.voiceHelp');
            if(!scene.scenes.accessController?.narrator.supported){voice.disabled=true;help('access.voiceUnsupported');}
        }else if(page==='visual'){
            heading('access.visualSection');check('contrast');select('palette',['standard','protan','deutan','tritan']);select('motion',['system','on','off']);select('size',[100,110,120]);check('captions');
        }else if(page==='controls'){
            heading('access.controlsSection');check('menuLetters');check('pointer');
            button('access.editKeys',body,()=>render('keys'),'steel').classList.add('rift-access-edit');
            help('access.controlsHelpShort');
        }else if(page==='keys') renderKeys();
        else if(page==='orientation'){
            heading('access.orientationSection');check('orientation').addEventListener('change',()=>scene.scenes.accessController?.orientation.unlock());
            range('orientationVolume',0,100,5);select('orientationSlot',['one','two']);help('access.orientationHelp');
        }
        if(page==='home'&&focusKey)categoryButtons[focusKey]?.focus();
        else focusFirst();
        if(page!=='home')scene.scenes.accessController?.announce(t(page==='keys'?'access.editKeys':'access.'+(page==='voice'?'voiceSection':page==='visual'?'visualSection':page==='controls'?'controlsSection':'orientationSection')),1,false);
    }
    function goBack(){
        if(page==='home')d.close();
        else if(page==='keys')render('controls');
        else render('home',lastPage);
    }
    const syncVoice=()=>{if(voice&&voice.checked!==prefs.values.voice)voice.checked=prefs.values.voice;};
    prefs.addEventListener('change',syncVoice);
    d.addEventListener('keydown',e=>{
        e.stopPropagation();
        if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
        if(e.code&&e.key!=='Tab')scene.scenes.input?.suppressUntilRelease?.(e.code);
        if(e.key==='Escape'){e.preventDefault();if(!e.repeat)goBack();return;}
        if(handleCheckboxEnter(e)||handleNativeHorizontal(e,prefs))return;
        if(e.target.tagName==='BUTTON' && e.key==='Enter'){
            e.preventDefault();if(!e.repeat&&!e.target.disabled)e.target.click();return;
        }
        if(e.repeat&&e.key===' '&&e.target.tagName==='BUTTON'){e.preventDefault();return;}
        const horizontal=menuHorizontalDirection(e,{accessibility:prefs});
        if(horizontal&&e.target.tagName==='BUTTON'&&e.target.parentElement?.classList.contains('rift-access-actions')){
            e.preventDefault();
            const buttons=[...e.target.parentElement.querySelectorAll('button')],i=buttons.indexOf(e.target);
            buttons[i+(horizontal==='ArrowLeft'?-1:1)]?.focus();return;
        }
        const direction=menuDirection(e,{accessibility:prefs});
        if(direction){
            e.preventDefault();
            if(e.repeat)return;
            const list=available(),i=list.indexOf(e.target);
            list[(i+(direction==='ArrowDown'?1:list.length-1))%list.length]?.focus();
        }
    });
    d.addEventListener('cancel',e=>{e.preventDefault();goBack();});
    scene.focusLayer.suspend();scene.scenes.input?.releaseAll();
    scene.accessDialog=d;document.body.append(d);
    const cleanup=()=>{
        if(closed)return;closed=true;prefs.removeEventListener('change',syncVoice);d.remove();
        if(scene.accessDialog===d)scene.accessDialog=null;
        if(scene.scenes.current===scene&&!scene.accessDestroying){
            scene.focusLayer.resume();scene.focusLayer.focus('accessibility');
        }
    };
    d.dispose=()=>{if(d.open)d.close();cleanup();};
    d.addEventListener('close',cleanup);
    updateGeometry();d.showModal();render('home');
}
