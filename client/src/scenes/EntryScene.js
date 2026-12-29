import { menuDirection } from '../accessibility/Preferences.mjs';
import { mountArenaControls } from '../ui/KeyboardControls.mjs';
import { t } from '../i18n/LanguageManager.mjs';
import { MenuScene } from './MenuScene.js';
import { MAX_NAME_LENGTH } from '../rendering/PlayerLabels.mjs';

export const ENTRY_COLORS = Object.freeze({
    create: '#66E8A5', join: '#C86BFF', back: '#FFB454', text: '#D9DFFB', error: '#FFE066'
});

// Capa visual y de teclado compartida entre la entrada local y la online.
export class EntryScene extends MenuScene {
    createOverlay(label) {
        this.overlay = document.createElement('section');
        this.overlay.className = 'rift-ui-overlay rift-entry-overlay';
        this.overlay.setAttribute('aria-label', label);
        this.overlay.tabIndex = -1;
        Object.assign(this.overlay.style, {
            position: 'fixed',
            width: '800px',
            height: '600px',
            transformOrigin: 'top left',
            pointerEvents: 'none',
            outline: 'none',
            zIndex: '10'
        });

        this.controlsLayer = document.createElement('div');
        this.overlay.append(this.controlsLayer);

        this.live = document.createElement('div');
        this.live.id = 'rift-entry-status';
        this.live.setAttribute('role', 'status');
        this.live.setAttribute('aria-live', 'polite');
        this.live.setAttribute('aria-atomic', 'true');
        Object.assign(this.live.style, {
            position: 'absolute', width: '1px', height: '1px',
            overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap'
        });
        this.overlay.append(this.live);

        this.overlay.addEventListener('keydown', event => this.handleKey(event));
        this.overlay.addEventListener('focusin', () => this.scenes.input?.releaseAll?.());
        mountArenaControls(this.overlay);
        this.syncOverlay();
    }

    syncOverlay() {
        const rect = this.renderer.canvas.getBoundingClientRect();
        const key = [rect.left, rect.top, rect.width, rect.height].join(':');
        if (key === this.overlayRect) return;
        this.overlayRect = key;
        Object.assign(this.overlay.style, {
            left: rect.left + 'px',
            top: rect.top + 'px',
            transform: 'scale(' + rect.width / 800 + ', ' + rect.height / 600 + ')'
        });
    }

    setStatus(text = '', color = ENTRY_COLORS.text, { transient = false } = {}) {
        this.status = text;
        this.statusColor = color;
        this.statusElapsed = transient && text ? 0 : null;
        this.statusOpacity = 1;
        this.live.textContent = text;
    }

    drawNotice(x, y, text, size, color, opacity = 1) {
        // La transparencia solo afecta al texto del aviso, nunca a los
        // botones ni al fondo. Renderer.text respeta la alpha del contexto.
        const r = this.renderer;
        r.ctx.save();
        r.ctx.globalAlpha *= opacity;
        r.text(x, y, text, { size, color });
        r.ctx.restore();
    }

    addButton(y, text, color, action, geometry = {}) {
        const button = Object.assign(this.crearBoton(y, text, color, action), geometry);
        const { x = 400, ancho = 310, alto = 58 } = button;
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'rift-canvas-control';
        element.textContent = text;
        // La representación visible del botón se dibuja en Canvas.
        // El botón real recibe foco, teclado, ratón y lector de pantalla.
        Object.assign(element.style, {
            position: 'absolute', left: (x - ancho / 2) + 'px', top: (y - alto / 2) + 'px',
            width: ancho + 'px', height: alto + 'px',
            pointerEvents: 'auto', cursor: 'pointer', padding: '0', margin: '0'
        });

        const control = { button, element };
        element.disabled = this.busy;
        element.addEventListener('pointerenter', () => { this.hovered = control; });
        element.addEventListener('pointerleave', () => {
            if (this.hovered === control) this.hovered = null;
        });
        element.addEventListener('click', () => this.activate(control));
        this.controls.push(control);
        this.controlsLayer.append(element);
        return control;
    }

    activate(control) {
        if (this.busy || this.disposed || !this.controls.includes(control)) return;
        this.scenes.sound.play('click');
        control.button.accion();
    }

    press(point) {
        // Los botones HTML reciben normalmente los clics. Este respaldo
        // conserva la interacción mediante Canvas en los bordes.
        if (this.busy || !point) return;
        const control = this.controls.find(item => this.contiene(item.button, point));
        if (control) this.activate(control);
    }


    createTextField({top, label, placeholder = '', value = '', maxLength, autocomplete = 'off',
        width = 310, height = 50, color = '#8FAEFF', size = 17, shadow = 'rgba(143, 174, 255, 0.18)'}) {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'rift-entry-field';
        input.maxLength = maxLength;
        input.autocomplete = autocomplete;
        input.spellcheck = false;
        input.setAttribute('aria-label', label);
        input.setAttribute('aria-describedby', 'rift-entry-status');
        input.placeholder = placeholder;
        input.value = value;
        Object.assign(input.style, {
            position: 'absolute', left: ((800 - width) / 2) + 'px', top: top + 'px',
            width: width + 'px', height: height + 'px',
            borderColor: color, fontSize: 'calc(' + size + 'px * var(--rift-text-scale))',
            boxShadow: '0 0 12px ' + shadow
        });
        input.addEventListener('input', () => {
            input.removeAttribute?.('aria-invalid');
            if (this.status && !this.busy) this.setStatus();
        });
        this.controlsLayer.append(input);
        return input;
    }

    createNameField(top, options = {}) {
        return this.createTextField({
            top, label: t('lobby.nameAria'), placeholder: t('lobby.namePlaceholder'),
            maxLength: MAX_NAME_LENGTH, autocomplete: 'nickname', ...options
        });
    }

    markInvalid(input, message) {
        this.setStatus(message, ENTRY_COLORS.error);
        input?.setAttribute?.('aria-invalid', 'true');
        input?.focus({ preventScroll: true });
    }

    textFields() { return []; }
    onFieldEnter() { this.activate(this.controls[0]); }

    handleKey(event) {
        event.stopPropagation();
        // La tecla puede estar asignada a cualquier acción de partida.
        // Suprimir hasta soltarla no impide la escritura nativa en un input.
        if (event.code && event.key !== 'Tab') this.scenes.input?.suppressUntilRelease?.(event.code);
        if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
        const fields = this.textFields();
        const field = fields.includes(event.target) && event.target;
        if (this.busy) {
            if (['Enter',' ','Escape'].includes(event.key)) event.preventDefault();
            return;
        }
        if (event.repeat && (['Enter','Escape'].includes(event.key) || (!field && event.key === ' '))) {
            event.preventDefault();
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            this.activate(this.controls.at(-1));
            return;
        }
        // Las letras, el espacio y TODAS las flechas se mantienen nativos
        // dentro de un campo. Tab/Mayús+Tab permiten abandonarlo.
        if (field) {
            if (event.key === 'Enter' && !field.readOnly) {
                event.preventDefault();
                this.onFieldEnter(field);
            }
            return;
        }
        const direction=menuDirection(event,this.scenes.input);
        if (!direction) return;
        event.preventDefault();
        if (event.repeat) return;
        const focusable=[...fields,...this.controls.map(control=>control.element)]
            .filter(element=>!element.disabled&&!element.hidden);
        if (!focusable.length) return;
        const step=direction==='ArrowDown'?1:-1;
        const current=focusable.indexOf(document.activeElement);
        const next=current<0?(step===1?0:focusable.length-1):(current+step+focusable.length)%focusable.length;
        focusable[next]?.focus({preventScroll:true});
    }

    drawEntryHeader(time, delta) {
        const r = this.renderer;
        this.syncOverlay();
        r.begin();
        this.update(time, delta);
        // Título, fondo y botones: mismo renderizado que el menú principal.
        r.text(400,105,'RIFT',{size:76,color:'#00E5FF',stroke:'#005A75',thickness:5,glow:22});
        r.text(400,180,'P O N G',{size:52,color:'#FF4F91',stroke:'#792044',thickness:4,glow:20});
        r.text(400,this.ySubtitulo,this.subtitulo,{size:20,color:ENTRY_COLORS.text});

        for (const control of this.controls) {
            const active = !this.busy &&
                (control === this.hovered ||
                    (document.activeElement === control.element && control.element.matches(':focus-visible')));
            this.dibujarBoton(control.button, active);
        }

    }

    destroy() {
        this.disposed=true;
        this.overlay?.remove();
        this.renderer.canvas.style.cursor='default';
        this.controls=[];
    }
}
