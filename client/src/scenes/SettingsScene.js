import { openAccessibility } from '../accessibility/AccessibilityPanel.mjs';
import { KeyboardControls } from '../ui/KeyboardControls.mjs';
import { MenuScene } from './MenuScene.js';
import { language, t } from '../i18n/LanguageManager.mjs';

// Configuración local: volumen, chat e idioma, sin alterar la partida.
export class SettingsScene extends MenuScene {
    create() {
        this.tiempoVisual = 0;
        this.crearFondo();
        this.settings = this.scenes.settings;
        this.back = this.crearBoton(553, t('button.back'), '#FFB454', () => {
            if (!this.scenes.closeTemporary()) this.scenes.start('MenuScene');
        });
        if (this.scenes.accessibility) {
            Object.assign(this.back,{x:560,ancho:220,tamanoTexto:19});
            this.accessButton=Object.assign(this.crearBoton(553,t('access.title'),'#8FAEFF',()=>openAccessibility(this)),{x:290,ancho:270,tamanoTexto:19});
        }
        this.toggle = this.crearBoton(250, '', '#66E8A5', () => {
            this.settings.setEnabled(!this.settings.enabled);
            if (this.settings.enabled) this.scenes.sound.play('click');
        });
        this.chatToggle = this.crearBoton(400, '', '#66E8A5', () => {
            this.settings.setChatEnabled(this.settings.chatEnabled === false);
            this.scenes.sound.play('click');
            this.updateControls();
        });
        this.langButtons = ['es', 'en'].map((code, index) => {
            const button = Object.assign(this.crearBoton(482, code === 'es' ? 'ESPAÑOL' : 'ENGLISH', '#C86BFF', () => {
                if (language.setLanguage(code)) this.scenes.sound.play('click');
                this.updateControls();
            }), { x: 317 + index * 166, ancho: 144, alto: 42, tamanoTexto: 18, code });
            return button;
        });
        this.drag = false;
        this.canvas = this.renderer.canvas;
        this.nativeControls = [];
        this.focusLayer = new KeyboardControls(this.canvas, this.scenes.input, () => {
            this.scenes.sound.play('click'); this.back.accion();
        });
        this.createControl(this.toggle);
        this.volumeElement = this.focusLayer.add('volume', {
            range: true, label: () => t('settings.volumeLabel'),
            value: () => this.settings.volume, geometry: () => ({ x: 400, y: 337, width: 310, height: 46 }),
            action: value => this.settings.setVolume(value)
        });
        this.chatElement = this.createControl(this.chatToggle);
        for (const button of this.langButtons) this.createControl(button);
        if(this.accessButton)this.createControl(this.accessButton);
        this.createControl(this.back);
        this.updateControls();
        this.syncControls();
        this.move = e => { if (this.drag) this.changeVolume(e); };
        this.release = () => { if (this.drag) { this.drag = false; this.scenes.sound.play('click'); } };
        this.cancel = () => { this.drag = false; };
        window.addEventListener('pointermove', this.move);
        window.addEventListener('pointerup', this.release);
        window.addEventListener('pointercancel', this.cancel);
        window.addEventListener('blur', this.cancel);
    }

    createControl(button) {
        const key = button.code || (button === this.accessButton ? 'accessibility' : button === this.chatToggle ? 'chat' : button === this.toggle ? 'sound' : 'back');
        const element = this.focusLayer.addButton(key, button, () => {
            if (button === this.back) this.scenes.sound.play('click');
            button.accion();
            this.updateControls();
        });
        if (element) this.nativeControls.push({ button, element });
        return element;
    }

    syncControls() { this.focusLayer.sync(); }

    updateControls() {
        const enabled = this.settings.chatEnabled !== false;
        this.back.texto = t('button.back');
        if(this.accessButton)this.accessButton.texto=t('access.title');
        this.toggle.texto = t(this.settings.enabled ? 'settings.soundOn' : 'settings.soundOff');
        this.toggle.color = this.settings.enabled ? '#66E8A5' : '#8FAEFF';
        this.chatToggle.texto = t(enabled ? 'settings.chatOn' : 'settings.chatOff');
        this.chatToggle.color = enabled ? '#66E8A5' : '#8FAEFF';
        for (const button of this.langButtons) button.color = language.current === button.code ? '#C86BFF' : '#8FAEFF';
        for (const { button, element } of this.nativeControls) {
            if (element.textContent !== button.texto) element.textContent = button.texto;
            if (button === this.chatToggle) {
                element.setAttribute('aria-label', t('settings.showChat'));
                element.setAttribute('aria-pressed', String(enabled));
            } else if (button === this.toggle) {
                element.setAttribute('aria-label', t('settings.soundLabel'));
                element.setAttribute('aria-pressed', String(this.settings.enabled));
            } else if (button.code) {
                element.setAttribute('lang', button.code);
                element.setAttribute('aria-pressed', String(language.current === button.code));
            }
        }
    }

    destroy() {
        this.accessDestroying = true;
        this.accessDialog?.dispose();
        this.focusLayer.destroy();
        window.removeEventListener('pointermove', this.move);
        window.removeEventListener('pointerup', this.release);
        window.removeEventListener('pointercancel', this.cancel);
        window.removeEventListener('blur', this.cancel);
        this.canvas.style.cursor = 'default';
    }

    changeVolume(e) {
        const rect = this.canvas.getBoundingClientRect();
        this.setFromX((e.clientX - rect.left) * 800 / rect.width);
    }
    setFromX(x) { this.settings.setVolume((x - 245) / 310 * 100); }
    onSlider(p) { return p && p.x >= 233 && p.x <= 567 && Math.abs(p.y - 337) <= 23; }

    frame(time, delta, pointer) {
        const r = this.renderer;
        r.begin(); this.update(time, delta);
        this.updateControls();
        this.syncControls();
        r.text(400,78,'RIFT',{size:70,color:'#00E5FF',stroke:'#005A75',thickness:5,glow:22});
        r.text(400,146,'P O N G',{size:48,color:'#FF4F91',stroke:'#792044',thickness:4,glow:20});
        r.text(400,198,t(this.accessDialog ? 'access.title' : 'button.settings'),{size:20,color:'#D9DFFB'});
        // El menú de accesibilidad conserva el mismo Canvas y el mismo título.
        // El diálogo semántico solo aporta los controles de la pantalla.
        if(this.accessDialog){this.accessDialog.syncGeometry();return;}
        this.dibujarBoton(this.toggle, this.contiene(this.toggle,pointer));
        r.text(400,307,t('settings.volume', { volume: this.settings.volume }),{size:20,color:'#D9DFFB'});
        const g = r.graphics(), x = 245 + 310 * this.settings.volume / 100;
        g.fillStyle(0x0D1225); g.fillRect(245,331,310,12);
        g.lineStyle(2,0x8FAEFF,.8); g.strokeRect(245,331,310,12);
        g.fillStyle(0x8FAEFF,.7); g.fillRect(245,331,x-245,12);
        g.fillStyle(0x8FAEFF,.18); g.fillCircle(x,337,16);
        g.fillStyle(0x8FAEFF); g.fillCircle(x,337,9);
        r.text(400,447,t('settings.language'),{size:16,color:'#D9DFFB'});
        const buttons = [this.chatToggle, ...this.langButtons, ...(this.accessButton?[this.accessButton]:[]), this.back];
        for (const button of buttons) {
            const native = this.nativeControls.find(c => c.button === button);
            this.dibujarBoton(button, this.contiene(button,pointer) || native?.element.matches(':hover, :focus-visible'));
        }
        // Un punto morado señala la selección, además del contorno y aria-pressed.
        g.fillStyle(0xC86BFF);
        g.fillCircle(this.langButtons.find(b => b.code === language.current).x, 512, 3);
        this.canvas.style.cursor = this.drag || this.onSlider(pointer) ||
            [this.toggle, ...buttons].some(b => this.contiene(b,pointer)) ? 'pointer' : 'default';
    }

    press(p) {
        if (this.onSlider(p)) { this.drag = true; this.setFromX(p.x); }
        else if (this.contiene(this.toggle,p)) this.toggle.accion();
        else if (this.contiene(this.chatToggle,p)) this.chatToggle.accion();
        else if (this.accessButton && this.contiene(this.accessButton,p)) this.accessButton.accion();
        else if (this.contiene(this.back,p)) { this.scenes.sound.play('click'); this.back.accion(); }
        else this.langButtons.find(b => this.contiene(b,p))?.accion();
    }
}
