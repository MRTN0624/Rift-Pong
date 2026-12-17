import { MenuScene } from './MenuScene.js';

// Reutiliza el fondo y los botones del menú sin duplicar su dibujo.
export class SettingsScene extends MenuScene {
    create() {
        this.tiempoVisual = 0;
        this.crearFondo();
        this.settings = this.scenes.settings;
        this.back = this.crearBoton(525, 'VOLVER', '#FFB454', () => { if (!this.scenes.closeTemporary()) this.scenes.start('MenuScene'); });
        this.toggle = this.crearBoton(295, '', '#66E8A5', () => {
            this.settings.setEnabled(!this.settings.enabled);
            if (this.settings.enabled) this.scenes.sound.play('click');
        });
        this.drag = false;
        this.canvas = this.renderer.canvas;
        this.move = e => { if (this.drag) this.changeVolume(e); };
        this.release = () => { if (this.drag) { this.drag = false; this.scenes.sound.play('click'); } };
        this.cancel = () => { this.drag = false; };
        this.key = e => {
            if (e.code === 'Escape' && !e.repeat) { this.scenes.sound.play('click'); this.back.accion(); }
            if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
                e.preventDefault(); this.settings.setVolume(this.settings.volume + (e.code === 'ArrowRight' ? 5 : -5));
            }
        };
        window.addEventListener('pointermove', this.move);
        window.addEventListener('pointerup', this.release);
        window.addEventListener('pointercancel', this.cancel);
        window.addEventListener('blur', this.cancel);
        window.addEventListener('keydown', this.key);
    }
    destroy() {
        window.removeEventListener('pointermove', this.move);
        window.removeEventListener('pointerup', this.release);
        window.removeEventListener('pointercancel', this.cancel);
        window.removeEventListener('blur', this.cancel);
        window.removeEventListener('keydown', this.key);
        this.canvas.style.cursor = 'default';
    }
    changeVolume(e) {
        const rect = this.canvas.getBoundingClientRect();
        this.setFromX((e.clientX - rect.left) * 800 / rect.width);
    }
    setFromX(x) { this.settings.setVolume((x - 245) / 310 * 100); }
    onSlider(p) { return p && p.x >= 233 && p.x <= 567 && Math.abs(p.y - 408) <= 23; }
    frame(time, delta, pointer) {
        const r = this.renderer;
        r.begin(); this.update(time, delta);
        r.text(400,105,'RIFT',{size:76,color:'#00E5FF',stroke:'#005A75',thickness:5,glow:22});
        r.text(400,180,'P O N G',{size:52,color:'#FF4F91',stroke:'#792044',thickness:4,glow:20});
        r.text(400,235,'CONFIGURACIÓN',{size:20,color:'#D9DFFB'});
        this.toggle.texto = this.settings.enabled ? 'SONIDO: ACTIVADO' : 'SONIDO: DESACTIVADO';
        this.toggle.color = this.settings.enabled ? '#66E8A5' : '#FF4F91';
        this.dibujarBoton(this.toggle, this.contiene(this.toggle,pointer));
        r.text(400,365,`VOLUMEN: ${this.settings.volume} %`,{size:20,color:'#D9DFFB'});
        const g = r.graphics(), x = 245 + 310 * this.settings.volume / 100;
        g.fillStyle(0x0D1225); g.fillRect(245,402,310,12);
        g.lineStyle(2,0x00E5FF,.8); g.strokeRect(245,402,310,12);
        g.fillStyle(0x00E5FF,.7); g.fillRect(245,402,x-245,12);
        g.fillStyle(0x00E5FF,.18); g.fillCircle(x,408,16);
        g.fillStyle(0x00E5FF); g.fillCircle(x,408,9);
        this.dibujarBoton(this.back,this.contiene(this.back,pointer));
        this.canvas.style.cursor = this.drag || this.onSlider(pointer) || this.contiene(this.toggle,pointer) || this.contiene(this.back,pointer) ? 'pointer' : 'default';
    }
    press(p) {
        if (this.onSlider(p)) { this.drag = true; this.setFromX(p.x); }
        else if (this.contiene(this.toggle,p)) this.toggle.accion();
        else if (this.contiene(this.back,p)) { this.scenes.sound.play('click'); this.back.accion(); }
    }
}