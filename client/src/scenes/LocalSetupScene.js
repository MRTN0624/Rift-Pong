import { controlsText } from '../accessibility/Preferences.mjs';
import { t } from '../i18n/LanguageManager.mjs';
import { normalizeName, fitLabel } from '../rendering/PlayerLabels.mjs';
import { EntryScene, ENTRY_COLORS as COLORS } from './EntryScene.js';

// La entrada local usa exactamente la misma capa de Canvas + HTML que online.
export class LocalSetupScene extends EntryScene {
    create({ numeroJugadores = 1 } = {}) {
        this.numeroJugadores = numeroJugadores === 2 ? 2 : 1;
        this.tiempoVisual = 0;
        this.modal = null;
        this.busy = false;
        this.disposed = false;
        this.controls = [];
        this.hovered = null;
        this.status = '';
        this.statusColor = COLORS.text;
        this.fields = [];
        const two = this.numeroJugadores === 2;
        this.subtitulo = t('menu.localMode') + ' · ' + t(two ? 'menu.two' : 'menu.one');
        this.ySubtitulo = two ? 232 : 245;
        this.crearFondo();
        this.createOverlay(this.subtitulo);
        for (let slot = 1; slot <= this.numeroJugadores; slot++) {
            const options = two ? {
                label: t('local.nameAria', {slot}),
                placeholder: t('local.namePlaceholder', {slot}),
                autocomplete: 'off'
            } : {};
            this.fields.push(this.createNameField(two ? 258 + (slot - 1) * 63 : 270, options));
        }
        this.addButton(two ? 427 : 365, t('button.start'), COLORS.create, () => this.startMatch());
        this.addButton(two ? 502 : 435, t('button.back'), COLORS.back,
            () => this.scenes.start('MenuScene', {localMenu: true}));
        this.fields[0].focus({preventScroll: true});
    }

    textFields() { return this.fields || []; }

    onFieldEnter(field) {
        // Como nombre/código en online: pasar al siguiente campo vacío.
        const next = this.fields[this.fields.indexOf(field) + 1];
        if (next && !next.value.trim()) next.focus({preventScroll:true});
        else this.activate(this.controls[0]);
    }

    startMatch() {
        const nombres = this.fields.map(field => normalizeName(field.value));
        const invalid = this.fields.findIndex((field,index) => field.value.trim() && !nombres[index]);
        if (invalid >= 0) {
            this.markInvalid(this.fields[invalid],t('error.INVALID_NAME'));
            return;
        }
        this.scenes.start('GameScene', {modoJuego:'local',numeroJugadores:this.numeroJugadores,nombres});
    }

    frame(time,delta) {
        this.drawEntryHeader(time,delta);
        const r=this.renderer;
        if (this.status) {
            this.drawNotice(400,566,this.status,17,this.statusColor);
        } else {
            const groups=this.numeroJugadores===1?['solo']:['one','two'];
            groups.forEach((group,index)=>{
                const hint=t('access.controls',{name:t('player.default',{slot:index+1}),keys:controlsText(this.scenes.accessibility,group)});
                const size=fitLabel(r,hint,15,650/(this.scenes.accessibility?.values.size/100||1));
                r.text(400,this.numeroJugadores===1?507:550+index*24,hint,{size,color:COLORS.text,maxWidth:650});
            });
        }
        r.canvas.style.cursor='default';
    }
}
