import { KeyboardControls } from '../ui/KeyboardControls.mjs';
import { t } from '../i18n/LanguageManager.mjs';
const aleatorio = (min,max) => min + Math.random()*(max-min);
const enteroAleatorio = (min,max) => Math.floor(aleatorio(min,max+1));

export class MenuScene {
    constructor(renderer, scenes) { this.renderer=renderer; this.scenes=scenes; }
    create(data = {}) {
        this.tiempoVisual=0;
        this.modal=null;
        this.focusLayer = new KeyboardControls(this.renderer.canvas, this.scenes.input, () => {
            if (this.modal) this.dismissModal();
            else if (this.localMenu) this.mostrarMenuPrincipal(true);
        });
        this.crearFondo();
        if (data.localMenu) this.mostrarMenuLocal(); else this.mostrarMenuPrincipal();
    }
    crearFondo() {
        this.graficoCuadricula = this.renderer.graphics();

        this.graficoGrieta = this.renderer.graphics();

        this.graficoAnillos = this.renderer.graphics();

        this.graficoParticulas = this.renderer.graphics();

        // Partículas flotantes
        this.particulasFondo = [];

        for (let i = 0; i < 50; i++) {
            this.particulasFondo.push({
                x: enteroAleatorio(15, 785),
                y: enteroAleatorio(15, 585),
                fase: Math.random() * Math.PI * 2,
                velocidadBrillo: aleatorio(
                    0.4, 1.5
                ),
                velocidadX: aleatorio(
                    -5, 5
                ),
                velocidadY: aleatorio(
                    -9, -3
                ),
                radio: aleatorio(
                    0.8, 1.8
                ),
                color: i % 2 ? 0x00E5FF : 0xFF4F91
            });
        }


    }

    // ==========================================
    // CUADRÍCULA EN MOVIMIENTO
    // ==========================================

    dibujarCuadricula() {
        const g = this.graficoCuadricula;
        g.clear();

        const horizonte = 300;
        const desplazamiento =
            (this.tiempoVisual * 0.15) % 1;

        g.lineStyle(1, 0x243453, 0.35);

        for (let x = -400; x <= 1200; x += 100) {
            g.lineBetween(400, horizonte, x, 600);
        }

        for (let i = 0; i < 14; i++) {
            const profundidad =
                (i / 14 + desplazamiento) % 1;

            const y = horizonte +
                profundidad * profundidad * 300;

            g.lineStyle(
                1,
                0x36558A,
                0.08 + profundidad * 0.35
            );

            g.lineBetween(0, y, 800, y);
        }

        g.lineStyle(2, 0x00E5FF, 0.09);
        g.lineBetween(0, horizonte, 800, horizonte);
    }

    // ==========================================
    // GRIETA ESPACIAL
    // ==========================================

    dibujarGrieta() {
        const g = this.graficoGrieta;
        g.clear();

        const t = this.tiempoVisual;
        const cx = 400;
        const cy = 155;

        // Energía tenue detrás del título
        for (let i = 5; i >= 1; i--) {
            const ancho = 22 + i * 13;
            const alto = 150 + i * 17;

            g.fillStyle(
                i % 2 ? 0x00E5FF : 0xFF4F91,
                0.008 + (6 - i) * 0.004
            );

            g.fillEllipse(cx, cy, ancho, alto);
        }

        // Grieta central ondulante
        for (let capa = 3; capa >= 0; capa--) {
            const color = capa % 2 === 0
                ? 0x00E5FF
                : 0xFF4F91;

            g.lineStyle(
                capa === 0 ? 2 : 4 + capa * 2,
                color,
                capa === 0 ? 0.45 : 0.025
            );

            g.beginPath();

            for (let i = 0; i <= 32; i++) {
                const progreso = i / 32;
                const y = 25 + progreso * 255;

                const x = cx +
                    Math.sin(
                        progreso * Math.PI * 3 +
                        t * 0.7
                    ) * 11 +
                    Math.sin(
                        progreso * Math.PI * 7 -
                        t * 0.4
                    ) * 4;

                if (i === 0) {
                    g.moveTo(x, y);
                } else {
                    g.lineTo(x, y);
                }
            }

            g.strokePath();
        }

        // Pequeños destellos a lo largo de la grieta
        for (let i = 0; i < 7; i++) {
            const fase = t * 0.65 + i * 1.3;
            const y = 35 + ((fase * 30) % 235);
            const x = cx +
                Math.sin(y * 0.04 + t * 0.7) * 12;

            const alfa =
                0.12 + 0.2 * Math.abs(Math.sin(fase));

            g.fillStyle(
                i % 2 ? 0x00E5FF : 0xFF4F91,
                alfa
            );

            g.fillCircle(x, y, 2.5);
        }
    }

    // ==========================================
    // ANILLOS ENERGÉTICOS GIRATORIOS
    // ==========================================

    dibujarAnillos() {
        const g = this.graficoAnillos;
        g.clear();

        const t = this.tiempoVisual;
        const cx = 400;
        const cy = 170;

        g.lineStyle(2, 0xFF4F91, 0.12);
        g.strokeCircle(cx, cy, 170);

        g.lineStyle(1, 0x00E5FF, 0.12);
        g.strokeCircle(cx, cy, 195);

        // Arcos interiores
        for (let i = 0; i < 4; i++) {
            const inicio =
                t * 0.13 + i * Math.PI / 2;

            this.dibujarArco(
                g, cx, cy, 170,
                inicio,
                inicio + 0.48,
                0xFF4F91,
                0.48
            );
        }

        // Arcos exteriores en sentido contrario
        for (let i = 0; i < 3; i++) {
            const inicio =
                -t * 0.09 +
                i * Math.PI * 2 / 3;

            this.dibujarArco(
                g, cx, cy, 195,
                inicio,
                inicio + 0.35,
                0x00E5FF,
                0.35
            );
        }

        // Dos núcleos de energía
        const pulso = Math.sin(t * 1.8) * 3;

        g.lineStyle(3, 0x00E5FF, 0.35);
        g.strokeEllipse(
            245, 170, 34 + pulso, 85 + pulso
        );

        g.lineStyle(3, 0xFF4F91, 0.35);
        g.strokeEllipse(
            555, 170, 34 - pulso, 85 - pulso
        );

        g.fillStyle(0x00E5FF, 0.035);
        g.fillEllipse(245, 170, 55, 115);

        g.fillStyle(0xFF4F91, 0.035);
        g.fillEllipse(555, 170, 55, 115);
    }

    dibujarArco(
        g, cx, cy, radio,
        inicio, fin, color, alfa
    ) {
        g.lineStyle(3, color, alfa);
        g.beginPath();

        for (let i = 0; i <= 20; i++) {
            const angulo =
                inicio + (fin - inicio) * i / 20;

            const x = cx + Math.cos(angulo) * radio;
            const y = cy + Math.sin(angulo) * radio;

            if (i === 0) {
                g.moveTo(x, y);
            } else {
                g.lineTo(x, y);
            }
        }

        g.strokePath();
    }

    // ==========================================
    // PARTÍCULAS FLOTANTES
    // ==========================================

    dibujarParticulas(delta) {
        const g = this.graficoParticulas;
        g.clear();

        const dt = Math.min(delta, 50) / 1000;

        for (const p of this.particulasFondo) {
            p.x += p.velocidadX * dt;
            p.y += p.velocidadY * dt;

            if (p.y < -5) {
                p.y = 605;
            }

            if (p.x < -5) {
                p.x = 805;
            } else if (p.x > 805) {
                p.x = -5;
            }

            const brillo = 0.15 + 0.4 * (
                0.5 + 0.5 * Math.sin(
                    this.tiempoVisual *
                    p.velocidadBrillo + p.fase
                )
            );

            g.fillStyle(p.color, brillo);
            g.fillCircle(p.x, p.y, p.radio);
        }
    }

    // ==========================================
    // ACTUALIZACIÓN
    // ==========================================

    dibujarEsquinas() {
        // Esquinas decorativas
        const esquinas = this.renderer.graphics();

        esquinas.lineStyle(2, 0x00E5FF, 0.45);
        esquinas.lineBetween(25, 25, 150, 25);
        esquinas.lineBetween(25, 25, 25, 80);

        esquinas.lineStyle(2, 0xFF4F91, 0.45);
        esquinas.lineBetween(650, 575, 775, 575);
        esquinas.lineBetween(775, 520, 775, 575);

    }

    update(time, delta) {
        const reduced = this.scenes.accessibility?.reducedMotion();
        if (!reduced) this.tiempoVisual += Math.min(delta, 50) / 1000;

        this.dibujarCuadricula();
        this.dibujarGrieta();
        this.dibujarAnillos();
        if (!reduced) this.dibujarParticulas(delta);
        this.dibujarEsquinas();
    }


    mostrarMenuPrincipal(restoreLocal = false) {
        this.localMenu = false;
        this.subtitulo=t('menu.choose'); this.aviso=null; this.ySubtitulo=235;
        this.botones=[this.crearBoton(290,t('menu.local'),'#66E8A5',()=>this.mostrarMenuLocal()),this.crearBoton(365,t('menu.online'),'#C86BFF',()=>this.mostrarMenuOnline()),this.crearBoton(440,t('button.settings'),'#8FAEFF',()=>this.scenes.openTemporary('SettingsScene')),this.crearBoton(515,t('button.exit'),'#FFB454',()=>this.salirJuego())];
        this.rebuildControls(restoreLocal ? 'local' : null);
    }
    mostrarMenuLocal() {
        this.localMenu = true;
        this.ySubtitulo=280; this.subtitulo=t('menu.localMode'); this.aviso=null;
        this.botones=[this.crearBoton(335,t('menu.one'),'#66E8A5',()=>this.iniciarPartidaLocal(1)),this.crearBoton(410,t('menu.two'),'#66E8A5',()=>this.iniciarPartidaLocal(2)),this.crearBoton(485,t('button.back'),'#FFB454',()=>this.mostrarMenuPrincipal(true))];
        this.rebuildControls();
    }
    rebuildControls(preferred = null) {
        if (!this.focusLayer) return;
        const hadFocus = !!this.focusLayer.focused();
        this.focusLayer.clear();
        const keys = this.localMenu ? ['one', 'two', 'back'] : ['local', 'online', 'settings', 'exit'];
        this.botones.forEach((b, i) => this.focusLayer.addButton(keys[i], b, () => {
            this.scenes.sound.play('click');
            b.accion();
        }, () => !this.modal));
        this.focusLayer.add('modal', { label: () => (this.modal || '') + ' ' + t('button.dismiss'),
            geometry: () => ({ x: 400, y: 300, width: 650, height: 180 }),
            visible: () => !!this.modal, action: () => this.dismissModal() });
        this.focusLayer.sync();
        if (hadFocus && !this.focusLayer.focus(preferred)) this.focusLayer.focusFirst();
    }
    dismissModal() {
        this.modal = null;
        this.focusLayer?.sync();
        this.focusLayer?.focus(this.localMenu ? 'back' : 'exit');
    }
    destroy() { this.focusLayer?.destroy(); }
    onReturn() { this.mostrarMenuPrincipal(); }
    mostrarMenuOnline() {
        this.scenes.start('OnlineScene');
    }
    crearBoton(y,texto,color,accion) { return {y,texto,color,accion}; }
    contiene(b,p) { return p && Math.abs(p.x-(b.x ?? 400))<=(b.ancho ?? 310)/2 && Math.abs(p.y-b.y)<=(b.alto ?? 58)/2; }
    dibujarBoton(b,hover) {
        const {x=400,y,texto,color,ancho=310,alto=58,tamanoTexto=22}=b, colorNeon=color;
        const c=this.renderer.ctx, marco=this.renderer.graphics();
        c.save(); c.translate(x,y); if(hover)c.scale(1.035,1.035);
        marco.fillStyle(hover?0x17223D:0x0D1225,hover?1:0.92);
        marco.fillRect(-ancho/2,-alto/2,ancho,alto);
            const izquierda = -ancho / 2;
            const derecha = ancho / 2;
            const arriba = -alto / 2;
            const abajo = alto / 2;

            // Resplandor exterior del contorno completo.
            marco.lineStyle(
                hover ? 8 : 6,
                colorNeon,
                hover ? 0.18 : 0.08
            );

            marco.strokeRect(
                izquierda,
                arriba,
                ancho,
                alto
            );

            // Línea principal continua.
            marco.lineStyle(
                hover ? 2.5 : 2,
                colorNeon,
                hover ? 1 : 0.85
            );

            marco.strokeRect(
                izquierda,
                arriba,
                ancho,
                alto
            );

            // Refuerzo luminoso de las cuatro esquinas.
            marco.lineStyle(
                hover ? 4 : 3,
                colorNeon,
                1
            );

            const longitud = 30;
            const alturaEsquina = 18;

            // Superior izquierda.
            marco.lineBetween(
                izquierda, arriba + alturaEsquina,
                izquierda, arriba
            );
            marco.lineBetween(
                izquierda, arriba,
                izquierda + longitud, arriba
            );

            // Superior derecha.
            marco.lineBetween(
                derecha - longitud, arriba,
                derecha, arriba
            );
            marco.lineBetween(
                derecha, arriba,
                derecha, arriba + alturaEsquina
            );

            // Inferior izquierda.
            marco.lineBetween(
                izquierda, abajo - alturaEsquina,
                izquierda, abajo
            );
            marco.lineBetween(
                izquierda, abajo,
                izquierda + longitud, abajo
            );

            // Inferior derecha.
            marco.lineBetween(
                derecha - longitud, abajo,
                derecha, abajo
            );
            marco.lineBetween(
                derecha, abajo,
                derecha, abajo - alturaEsquina
            );

        this.renderer.text(0,0,texto,{size:tamanoTexto,color:hover?color:'#FFFFFF',maxWidth:(b.ancho??310)-24});
        c.restore();
    }
    frame(time,delta,pointer) {
        const r=this.renderer;
        r.begin(); this.update(time,delta);
        this.focusLayer?.sync();
        r.text(400,105,'RIFT',{size:76,color:'#00E5FF',stroke:'#005A75',thickness:5,glow:22});
        r.text(400,180,'P O N G',{size:52,color:'#FF4F91',stroke:'#792044',thickness:4,glow:20});
        r.text(400,this.ySubtitulo,this.subtitulo,{size:20,color:'#D9DFFB'});
        if(this.aviso)r.text(400,355,this.aviso,{size:17,color:'#FFE066'});
        let hover=false;
        for(const b of this.botones) { const active=!this.modal && this.contiene(b,pointer); hover ||= !!active; this.dibujarBoton(b,active); }
        if(this.modal) {
            const g=r.graphics(); g.fillStyle(0x111122); g.fillRect(75,210,650,180);
            r.text(400,300,this.modal,{size:23});
            hover=!!pointer && pointer.x>=75 && pointer.x<=725 && pointer.y>=210 && pointer.y<=390;
        }
        r.canvas.style.cursor=hover?'pointer':'default';
    }
    press(p) {
        if(this.modal) { if(p.x>=75 && p.x<=725 && p.y>=210 && p.y<=390)this.dismissModal(); return; }
        const boton = this.botones.find(b=>this.contiene(b,p));
        if (boton) { this.scenes.sound.play('click'); boton.accion(); }
    }
    iniciarPartidaLocal(numeroJugadores) {
        if(this.scenes.scenes?.has('LocalSetupScene')) { this.scenes.start('LocalSetupScene',{numeroJugadores}); return; }
        if(!this.scenes.start('GameScene',{modoJuego:'local',numeroJugadores})) { this.modal=t('menu.unavailable'); this.focusLayer?.sync(); }
    }
    salirJuego() { window.close(); this.modal=t('menu.closeTab'); this.focusLayer?.sync(); }
}