import { actionDown, consumePause, controlsText } from '../accessibility/Preferences.mjs';
import { localPlayerName, normalizeName, fitLabel } from '../rendering/PlayerLabels.mjs';
import { KeyboardControls } from '../ui/KeyboardControls.mjs';
import { language, t } from '../i18n/LanguageManager.mjs';
import { CanvasScene } from '../rendering/CanvasScene.js';
import { ObjectPool } from '../core/ObjectPool.mjs';
import { advanceBall } from '../../../shared/PongPhysics.cjs';
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
import { createPortalState, advancePortals } from '../../../shared/PortalPhysics.cjs';
import modeloV4 from './RiftPongAI_v4_3.json';

export class GameScene extends CanvasScene {
    constructor(renderer, scenes, input) { super(renderer, scenes, input); }

    preload() {
        // Los elementos visuales se dibujan mediante Canvas 2D.
    }

    init(data) {
        this.numeroJugadores = data.numeroJugadores ?? 2;
        this.modoJuego = data.modoJuego ?? 'local';
        this.nombres = Array.isArray(data.nombres) ? data.nombres.slice(0,2).map(normalizeName) : undefined;
    }

    create(data = {}) {
        this.init(data);
        this.renderedLanguage = language.current;
        this.pauseHeld = false;

        this.partidaTerminada = false;
        this.enPausa = false;
        this.tiempoVisual = 0;

        // Dificultad fija: exactamente la seleccionada en el entrenamiento.
        this.velocidadIA = modeloV4.velocidadIA ?? 220;
        this.intervaloDecisionIA = modeloV4.intervaloDecisionIA ?? 175;
        this.golpesJugadorEnPunto = 0;

        this.tiempoDecisionIA = 0;
        this.accionActualIA = 0;

        // Diagnóstico de la IA: solo registra información, no altera decisiones.
        this.debugIA = true;
        this.debugEstadisticasIA = {
            decisiones: 0,
            estadosDesconocidos: 0,
            golpes: 0,
            fallos: 0
        };
        if (this.debugIA && this.numeroJugadores === 1) {
            console.info('[IA] Diagnóstico activado. Usa F12 > Consola.');
            console.info('[IA] Modelo:', {
                velocidad: this.velocidadIA,
                reaccionMs: this.intervaloDecisionIA,
                estados: Object.keys(modeloV4.tabla ?? {}).length,
                equilibrioValidado: modeloV4.equilibrioValidado
            });
        }

        this.crearAmbiente();

        this.pala = this.add.rectangle(
            40, 300, 20, 100, 0x00e5ff
        ).setDepth(8);

        this.pala2 = this.add.rectangle(
            760, 300, 20, 100, 0xff4f91
        ).setDepth(8);

        this.lucesPalas = this.add.graphics().setDepth(6);
        this.brilloPala1 = 0;
        this.brilloPala2 = 0;

        this.pelota = this.add.circle(
            400, 300, 10, 0xffe066
        ).setDepth(11);

        // Saque inicial aleatorio: 50 % hacia cada jugador.
        const direccionInicial = Math.random() < 0.5 ? -1 : 1;
        this.velocidadX = 250 * direccionInicial;
        this.velocidadY = 180;

        this.haloPelota = this.add.graphics().setDepth(9);
        this.estelaPelota = this.add.graphics().setDepth(7);
        this.historialPelota = [];
        this.poolEstela = new ObjectPool(() => ({ x: 0, y: 0 }), {
            initialSize: 11, maxRetained: 11
        });

        this.particulas = [];
        this.poolParticulas = new ObjectPool(() => ({
            x: 0, y: 0, vx: 0, vy: 0, vida: 0, total: 0, color: 0, radio: 0
        }), { maxRetained: 128 });
        this.efectos = this.add.graphics().setDepth(13);
        this.destellos = [];

        this.puntos1 = 0;
        this.puntos2 = 0;
        this.brilloPuntos1 = 0;
        this.brilloPuntos2 = 0;

        // Recuadros oscuros con contorno neón detrás de las puntuaciones.
        // No se superponen a la división central ni al botón PAUSA.
        const crearRecuadroPuntos = (x, color) => {
            const fondoPuntos = this.add.rectangle(
                x, 59, 88, 70, 0x0D1225, 0.88
            ).setDepth(14);
            const marcoPuntos = this.add.graphics().setDepth(14);
            marcoPuntos.lineStyle(6, color, 0.06);
            marcoPuntos.strokeRect(x - 44, 24, 88, 70);
            marcoPuntos.lineStyle(2, color, 0.46);
            marcoPuntos.strokeRect(x - 44, 24, 88, 70);
            marcoPuntos.lineStyle(3, color, 0.82);
            const izq = x - 44;
            const der = x + 44;
            const arriba = 24;
            const abajo = 94;
            const esquina = 14;
            marcoPuntos.lineBetween(izq, arriba + esquina, izq, arriba);
            marcoPuntos.lineBetween(izq, arriba, izq + esquina, arriba);
            marcoPuntos.lineBetween(der - esquina, arriba, der, arriba);
            marcoPuntos.lineBetween(der, arriba, der, arriba + esquina);
            marcoPuntos.lineBetween(izq, abajo - esquina, izq, abajo);
            marcoPuntos.lineBetween(izq, abajo, izq + esquina, abajo);
            marcoPuntos.lineBetween(der - esquina, abajo, der, abajo);
            marcoPuntos.lineBetween(der, abajo, der, abajo - esquina);
            return { fondoPuntos, marcoPuntos };
        };

        this.recuadroPuntos1 = crearRecuadroPuntos(310, 0x00E5FF);
        this.recuadroPuntos2 = crearRecuadroPuntos(490, 0xFF4F91);

        this.textoPuntos1 = this.add.text(
            310, 59, '0', {
                fontSize: '44px',
                fontFamily: 'Arial',
                fontStyle: 'bold',
                color: '#00E5FF'
            }
        ).setResolution(2).setOrigin(0.5).setDepth(15);

        this.textoPuntos2 = this.add.text(
            490, 59, '0', {
                fontSize: '44px',
                fontFamily: 'Arial',
                fontStyle: 'bold',
                color: '#FF4F91'
            }
        ).setResolution(2).setOrigin(0.5).setDepth(15);

        this.ultimoJugador = null;

        this.portales = [];
        this.portalState = createPortalState();
        this.tiempoVidaPortales = 0;
        this.animacionPortales = 0;

        this.botonPausa = this.crearBoton(
            720, 35, t('button.pause'),
            '#8FAEFF', '#8FAEFF',
            () => this.alternarPausa(),
            125, 18
        );
        // Visible por encima de todos los objetos del juego,
        // pero por debajo del panel de pausa.
        this.botonPausa.setDepth(60);

        this.crearMenuPausa();
        this.focusLayer = new KeyboardControls(this.renderer.canvas, this.input, () => this.alternarPausa());
        this.focusLayer.addNode('pause', this.botonPausa, () => !this.enPausa && !this.partidaTerminada);
        const local = this.localPauseLabels;
        for (const [key, node] of [
            ['continue', local?.continuar || this.continueButton],
            ['restart', local?.reiniciar],
            ['settings', local?.configuracion || this.settingsButton],
            ['leave', local?.volver || this.leaveButton]
        ]) this.focusLayer.addNode(key, node, () => this.enPausa);
        this.focusLayer.sync();
        this.keyboardPauseState = this.enPausa;
        if (this.modoJuego === 'local' && this.scenes.accessibility) {
            this.localLabels = [1,2].map(slot => this.add.text(slot===1?310:490,12,'',{fontSize:'15px',maxWidth:160,fontStyle:'bold',color:slot===1?'#00E5FF':'#FF4F91'}).setDepth(16));
            this.controlHint = this.add.text(400,578,'',{fontSize:'13px',maxWidth:700,fontStyle:'bold',color:'#D9DFFB'}).setDepth(16);
            this.updateLocalLabels();
        }
        if (this.scenes.accessibility) this.identityMarkers=this.add.graphics().setDepth(17);

    }

    updateLocalLabels() {
        if(!this.localLabels)return;
        this.localLabels.forEach((node,i)=>{
            const name=localPlayerName(this.nombres,i+1,this.numeroJugadores);
            node.setText(name);node.args[1].fontSize=fitLabel(this.renderer,name,15,140)+'px';
        });
        const prefs=this.scenes.accessibility;
        const label=(slot,group)=>localPlayerName(this.nombres,slot,this.numeroJugadores)+': '+controlsText(prefs,group);
        const hint=this.numeroJugadores===1?label(1,'solo'):label(1,'one')+'  |  '+label(2,'two');
        this.controlHint.setText(hint);this.controlHint.args[1].fontSize=fitLabel(this.renderer,hint,13,660)+'px';
    }
    pausePressed() {
        const p=this.scenes.accessibility;
        return consumePause(this.input,p,this.numeroJugadores===1?['solo']:['one','two']);
    }
    direction(group,paddle) {
        const prefs=this.scenes.accessibility;
        const up=actionDown(this.input,prefs,group,'up'),down=actionDown(this.input,prefs,group,'down');
        if(up||down)return Number(down)-Number(up);
        if(prefs?.values.pointer && ['solo','online'].includes(group) && this.input.pointer && (!globalThis.document || document.activeElement===this.renderer.canvas)){
            const diff=this.input.pointer.y-paddle.y;return Math.abs(diff)>5?Math.sign(diff):0;
        }
        return 0;
    }
    drawAccessibility() {
        const g=this.identityMarkers;if(!g)return;g.clear();
        // Posición y marcas distinguibles sin depender exclusivamente del color.
        for(const [p,n] of [[this.pala,1],[this.pala2,2]]){
            g.fillStyle(0x000000,1);
            for(let i=0;i<n;i++)g.fillRect(p.x-6,p.y-2+(i-(n-1)/2)*10,12,4);
        }
        if(this.scenes.accessibility.values.palette!=='standard'||this.scenes.accessibility.values.contrast){
            for(const portal of this.portales||[]){
                const n=portal.propietario||portal.owner;
                g.fillStyle(0xffffff,1);for(let i=0;i<n;i++)g.fillRect(portal.x-6,portal.y-3+(i-(n-1)/2)*10,12,4);
            }
        }
        if(this.scenes.accessibility.reducedMotion() && (this.enPausa||this.partidaTerminada)){
            for(const node of [this.estelaPelota,this.lucesPalas,this.haloPelota,this.efectos])node?.clear();
            this.limpiarEstela();this.limpiarParticulas();this.textoPuntos1.setScale(1).setAlpha(1);this.textoPuntos2.setScale(1).setAlpha(1);
            this.actualizarDestellos(0);this.dibujarPortales();
        }
    }

    crearAmbiente() {
        // Escenario limpio, en la misma línea visual que el menú y la victoria.
        // Decoración detrás de la jugabilidad: sin grieta ni perspectiva forzada.
        const fondo = this.add.graphics().setDepth(-10);

        // Cuadrícula plana, tenue y uniforme en toda la arena.
        fondo.lineStyle(1, 0x29304C, 0.12);
        for (let x = 40; x < 800; x += 40) {
            fondo.lineBetween(x, 0, x, 600);
        }
        for (let y = 40; y < 600; y += 40) {
            fondo.lineBetween(0, y, 800, y);
        }

        // Cuatro esquinas independientes: sin marco continuo ni solapes.
        // Refuerzo corto y una línea secundaria tenue, como en los menús.
        const esquinas = [
            { x: 24, y: 24, sx: 1, sy: 1, color: 0x00E5FF },
            { x: 776, y: 24, sx: -1, sy: 1, color: 0xFF4F91 },
            { x: 24, y: 576, sx: 1, sy: -1, color: 0x00E5FF },
            { x: 776, y: 576, sx: -1, sy: -1, color: 0xFF4F91 }
        ];
        for (const { x, y, sx, sy, color } of esquinas) {
            fondo.lineStyle(6, color, 0.045);
            fondo.lineBetween(x, y, x + sx * 92, y);
            fondo.lineBetween(x, y, x, y + sy * 58);
            fondo.lineStyle(2, color, 0.45);
            fondo.lineBetween(x, y, x + sx * 92, y);
            fondo.lineBetween(x, y, x, y + sy * 58);
            fondo.lineStyle(3, color, 0.7);
            fondo.lineBetween(x, y, x + sx * 24, y);
            fondo.lineBetween(x, y, x, y + sy * 24);
        }

        // Separación central clásica: ocupa toda la altura del campo.
        fondo.lineStyle(5, 0x8FAEFF, 0.035);
        fondo.lineBetween(400, 0, 400, 600);
        fondo.lineStyle(2, 0x8FAEFF, 0.34);
        for (let y = 0; y < 600; y += 30) {
            fondo.lineBetween(400, y, 400, Math.min(y + 15, 600));
        }

        this.estrellas = this.add.graphics().setDepth(-9);
        this.puntosEstrellas = Array.from(
            { length: 32 },
            (_, i) => ({
                x: 20 + ((i * 137 + 41) % 760),
                y: 65 + ((i * 83 + 17) % 510),
                fase: i * 0.73
            })
        );
    }

    crearParticulas(x, y, color, cantidad = 12) {
        if(this.scenes.accessibility?.reducedMotion())return;
        for (let i = 0; i < cantidad; i++) {
            const angulo =
                Math.PI * 2 * i / cantidad +
                Math.random() * 0.3;

            const rapidez = 55 + Math.random() * 115;

            const p = this.poolParticulas.acquire();
            p.x = x;
            p.y = y;
            p.vx = Math.cos(angulo) * rapidez;
            p.vy = Math.sin(angulo) * rapidez;
            p.vida = 360 + Math.random() * 240;
            p.total = 600;
            p.color = color;
            p.radio = 1.5 + Math.random() * 2;
            this.particulas.push(p);
        }
    }

    limpiarEstela() {
        this.poolEstela?.releaseAll();
        if (this.historialPelota) this.historialPelota.length = 0;
    }

    limpiarParticulas() {
        this.poolParticulas?.releaseAll();
        if (this.particulas) this.particulas.length = 0;
    }

    actualizarVisuales(delta) {
        if(this.scenes.accessibility?.reducedMotion()){
            for(const node of [this.estrellas,this.estelaPelota,this.lucesPalas,this.haloPelota,this.efectos])node.clear();
            this.limpiarEstela();this.limpiarParticulas();
            this.textoPuntos1.setScale(1).setAlpha(1);this.textoPuntos2.setScale(1).setAlpha(1);
            this.brilloPuntos1=this.brilloPuntos2=this.brilloPala1=this.brilloPala2=0;
            this.actualizarDestellos(0);this.dibujarPortales();return;
        }
        const dt = Math.min(delta, 50) / 1000;
        this.tiempoVisual += dt;
        const t = this.tiempoVisual;

        this.estrellas.clear();

        for (const estrella of this.puntosEstrellas) {
            const alfa =
                0.09 +
                0.12 *
                (1 + Math.sin(t * 1.3 + estrella.fase)) / 2;

            this.estrellas.fillStyle(0x9f9fda, alfa);
            this.estrellas.fillCircle(
                estrella.x, estrella.y, 1.2
            );
        }

        this.brilloPala1 = Math.max(
            0, this.brilloPala1 - delta / 230
        );

        this.brilloPala2 = Math.max(
            0, this.brilloPala2 - delta / 230
        );

        this.lucesPalas.clear();

        const palas = [
            [this.pala, 0x00e5ff, this.brilloPala1],
            [this.pala2, 0xff4f91, this.brilloPala2]
        ];

        for (const [pala, color, intensidad] of palas) {
            this.lucesPalas.fillStyle(
                color, 0.045 + intensidad * 0.12
            );

            this.lucesPalas.fillRoundedRect(
                pala.x - 22, pala.y - 67, 44, 134, 13
            );

            this.lucesPalas.fillStyle(
                color, 0.12 + intensidad * 0.18
            );

            this.lucesPalas.fillRoundedRect(
                pala.x - 15, pala.y - 59, 30, 118, 9
            );

            this.lucesPalas.fillStyle(
                0xffffff, 0.27 + intensidad * 0.5
            );

            this.lucesPalas.fillRoundedRect(
                pala.x - 3, pala.y - 43, 4, 86, 2
            );
        }

        // Una reconstrucción estática (delta 0) no consume la estela.
        if (delta > 0 || this.historialPelota.length === 0) {
            // Recuperar la muestra más antigua antes de pedir otra.
            if (this.historialPelota.length === 11) {
                this.poolEstela.release(this.historialPelota.pop());
            }
            const p = this.poolEstela.acquire();
            p.x = this.pelota.x;
            p.y = this.pelota.y;
            this.historialPelota.unshift(p);
        }

        this.estelaPelota.clear();

        this.historialPelota.forEach((p, i) => {
            const factor = 1 - i / 11;

            this.estelaPelota.fillStyle(
                0xffe066, factor * 0.19
            );

            this.estelaPelota.fillCircle(
                p.x, p.y, 8 * factor + 1
            );
        });

        this.haloPelota.clear();

        this.haloPelota.fillStyle(0xffe066, 0.055);
        this.haloPelota.fillCircle(
            this.pelota.x, this.pelota.y, 26
        );

        this.haloPelota.fillStyle(0xffe066, 0.14);
        this.haloPelota.fillCircle(
            this.pelota.x, this.pelota.y, 17
        );

        this.haloPelota.fillStyle(0xffffff, 0.7);
        this.haloPelota.fillCircle(
            this.pelota.x - 2, this.pelota.y - 2, 3
        );

        this.efectos.clear();

        for (let i = this.particulas.length - 1; i >= 0; i--) {
            const p = this.particulas[i];

            p.vida -= delta;

            if (p.vida <= 0) {
                this.particulas.splice(i, 1);
                this.poolParticulas.release(p);
                continue;
            }

            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (delta > 0) {
                p.vx *= 0.97;
                p.vy *= 0.97;
            }

            this.efectos.fillStyle(
                p.color, Math.min(1, p.vida / p.total)
            );

            this.efectos.fillCircle(
                p.x,
                p.y,
                p.radio * Math.min(1, p.vida / 140)
            );
        }

        this.brilloPuntos1 = Math.max(
            0, this.brilloPuntos1 - delta / 450
        );

        this.brilloPuntos2 = Math.max(
            0, this.brilloPuntos2 - delta / 450
        );

        this.textoPuntos1.setScale(
            1 + this.brilloPuntos1 * 0.20
        );

        this.textoPuntos2.setScale(
            1 + this.brilloPuntos2 * 0.20
        );

        this.textoPuntos1.setAlpha(
            0.88 + this.brilloPuntos1 * 0.12
        );

        this.textoPuntos2.setAlpha(
            0.88 + this.brilloPuntos2 * 0.12
        );
    }
    crearPortales() {
        // La posición y vida de los portales proceden del módulo compartido.
        this.scenes.sound.play('portalOpen');
        this.portales = this.portalState.portales.map(portal => ({
            x: portal.x,
            y: portal.y,
            propietario: portal.owner,
            color: portal.owner === 1 ? 0x00e5ff : 0xff4f91,
            grafico: this.add.graphics().setDepth(5)
        }));
    }

    dibujarPortales() {
        this.portales.forEach((portal, indice) => {
            const g = portal.grafico;
            const { x, y, color } = portal;
            const t = this.scenes.accessibility?.reducedMotion() ? 0 : this.animacionPortales;
            const pulso = Math.sin(t * 3 + indice) * 2;

            g.clear();

            g.fillStyle(color, 0.035);
            g.fillEllipse(
                x, y, 100 + pulso * 2, 150 + pulso * 2
            );

            g.fillStyle(color, 0.07);
            g.fillEllipse(
                x, y, 83 + pulso * 2, 133 + pulso * 2
            );

            g.fillStyle(color, 0.13);
            g.fillEllipse(
                x, y, 70 + pulso * 2, 118 + pulso * 2
            );

            g.fillStyle(0x08051b, 0.94);
            g.fillEllipse(x, y, 55, 95);

            g.fillStyle(color, 0.22);
            g.fillEllipse(
                x, y, 43 + pulso, 80 + pulso
            );

            g.fillStyle(0xffffff, 0.13);
            g.fillEllipse(
                x, y, 18, 28 + Math.sin(t * 5) * 4
            );

            g.lineStyle(8, color, 0.22);
            g.strokeEllipse(
                x, y, 65 + pulso * 2, 109 + pulso * 2
            );

            g.lineStyle(3, color, 0.95);
            g.strokeEllipse(
                x, y, 62 + pulso * 2, 106 + pulso * 2
            );

            g.lineStyle(2, 0xffffff, 0.38);
            g.strokeEllipse(x, y, 47, 89);

            for (let k = 0; k < 4; k++) {
                const inicio =
                    t * 1.8 + k * Math.PI / 2;
                const fin = inicio + 0.65;

                g.lineStyle(
                    4,
                    k % 2 === 0 ? color : 0xffffff,
                    0.85
                );

                g.beginPath();

                for (let paso = 0; paso <= 12; paso++) {
                    const a =
                        inicio + (fin - inicio) * paso / 12;
                    const px = x + Math.cos(a) * 37;
                    const py = y + Math.sin(a) * 59;

                    if (paso === 0) {
                        g.moveTo(px, py);
                    } else {
                        g.lineTo(px, py);
                    }
                }

                g.strokePath();
            }

            for (let k = 0; k < 3; k++) {
                const inicio =
                    -t * 2.4 + k * Math.PI * 2 / 3;

                g.lineStyle(2, 0xffffff, 0.65);
                g.beginPath();

                for (let paso = 0; paso <= 10; paso++) {
                    const a = inicio + paso * 0.08;
                    const px = x + Math.cos(a) * 23;
                    const py = y + Math.sin(a) * 59;

                    if (paso === 0) {
                        g.moveTo(px, py);
                    } else {
                        g.lineTo(px, py);
                    }
                }

                g.strokePath();
            }

            for (let k = 0; k < 8; k++) {
                const angulo =
                    t * (k % 2 ? -1.1 : 1.3) +
                    k * Math.PI / 4;

                const variacion =
                    Math.sin(t * 4 + k) * 4;

                const px =
                    x + Math.cos(angulo) * (42 + variacion);

                const py =
                    y + Math.sin(angulo) * (65 + variacion);

                g.fillStyle(
                    k % 3 === 0 ? 0xffffff : color,
                    0.55 +
                    0.35 * Math.sin(t * 3 + k) ** 2
                );

                g.fillCircle(
                    px,
                    py,
                    k % 3 === 0 ? 2.4 : 1.5
                );
            }
        });
    }

    crearDestello(x, y, color) {
        if(this.scenes.accessibility?.reducedMotion())return;
        const grafico = this.add.graphics().setDepth(12);

        this.destellos.push({
            x,
            y,
            color,
            grafico,
            vida: 420
        });
    }

    actualizarDestellos(delta) {
        if(this.scenes.accessibility?.reducedMotion()){for(const d of this.destellos)d.grafico.destroy();this.destellos=[];return;}
        for (let i = this.destellos.length - 1; i >= 0; i--) {
            const d = this.destellos[i];

            d.vida -= delta;

            if (d.vida <= 0) {
                d.grafico.destroy();
                this.destellos.splice(i, 1);
                continue;
            }

            const progreso = 1 - d.vida / 420;

            d.grafico.clear();

            d.grafico.lineStyle(
                5 * (1 - progreso) + 1,
                d.color,
                1 - progreso
            );

            d.grafico.strokeEllipse(
                d.x,
                d.y,
                16 + progreso * 95,
                26 + progreso * 135
            );

            d.grafico.lineStyle(
                2,
                0xffffff,
                (1 - progreso) * 0.9
            );

            d.grafico.strokeEllipse(
                d.x,
                d.y,
                10 + progreso * 65,
                18 + progreso * 95
            );

            for (let k = 0; k < 12; k++) {
                const a = k * Math.PI / 6;

                const radio =
                    10 + progreso * (30 + (k % 3) * 12);

                d.grafico.fillStyle(
                    k % 2 ? d.color : 0xffffff,
                    1 - progreso
                );

                d.grafico.fillCircle(
                    d.x + Math.cos(a) * radio,
                    d.y + Math.sin(a) * radio,
                    2.5 * (1 - progreso)
                );
            }
        }
    }

    eliminarPortales(teleport = false) {
        this.scenes.sound.play(teleport ? 'teleport' : 'portalClose');
        this.portales.forEach(portal => portal.grafico.destroy());
        this.portales = [];
    }

    actualizarPortales(delta) {
        this.actualizarDestellos(delta);
        advancePortals(this.portalState, this.pelota, this.velocidadX, this.ultimoJugador,
            delta, Math.random, event => {
                if (event.type === 'portalOpen') {
                    this.crearPortales();
                } else if (event.type === 'portalClose') {
                    this.eliminarPortales();
                } else if (event.type === 'teleport') {
                    for (const portal of [event.entry, event.exit]) {
                        const color = portal.owner === 1 ? 0x00e5ff : 0xff4f91;
                        this.crearDestello(portal.x, portal.y, color);
                        this.crearParticulas(portal.x, portal.y, color, 18);
                    }
                    this.limpiarEstela();
                    this.eliminarPortales(true);
                }
            });
        // La IA sigue consultando los mismos tiempos y objetos visuales.
        this.tiempoVidaPortales = this.portalState.portalLife;
        this.animacionPortales = this.portalState.portalAge / 1000;
        this.dibujarPortales();
    }

    crearBoton(
    x,
    y,
    texto,
    color,
    colorHover,
    accion,
    ancho = 260,
    fuente = 22
    ) {
        const contenedor = this.add.container(x, y);

        const alto = fuente === 18 ? 44 : 58;

        const colorNeon =
            parseInt(color.slice(1),16);

        // Fondo oscuro del botón.
        const fondo = this.add.rectangle(
            0, 0, ancho, alto, 0x0D1225, 0.92
        );

        // Contorno completo y esquinas luminosas.
        const marco = this.add.graphics();

        const dibujarMarco = (hover = false) => {
            marco.clear();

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

            // Refuerzo de las cuatro esquinas.
            marco.lineStyle(
                hover ? 4 : 3,
                colorNeon,
                1
            );

            const longitud = Math.min(30, ancho * 0.15);
            const alturaEsquina = Math.min(18, alto * 0.32);

            // Esquina superior izquierda.
            marco.lineBetween(
                izquierda, arriba + alturaEsquina,
                izquierda, arriba
            );

            marco.lineBetween(
                izquierda, arriba,
                izquierda + longitud, arriba
            );

            // Esquina superior derecha.
            marco.lineBetween(
                derecha - longitud, arriba,
                derecha, arriba
            );

            marco.lineBetween(
                derecha, arriba,
                derecha, arriba + alturaEsquina
            );

            // Esquina inferior izquierda.
            marco.lineBetween(
                izquierda, abajo - alturaEsquina,
                izquierda, abajo
            );

            marco.lineBetween(
                izquierda, abajo,
                izquierda + longitud, abajo
            );

            // Esquina inferior derecha.
            marco.lineBetween(
                derecha - longitud, abajo,
                derecha, abajo
            );

            marco.lineBetween(
                derecha, abajo,
                derecha, abajo - alturaEsquina
            );
        };

        dibujarMarco();

        // Texto del botón.
        const etiqueta = this.add.text(0, 0, texto, {
            fontFamily: 'Arial',
            fontSize: `${fuente}px`,
            fontStyle: 'bold',
            color: '#FFFFFF'
        }).setResolution(2).setOrigin(0.5);

        // Orden de dibujo.
        contenedor.add([
            fondo,
            marco,
            etiqueta
        ]);

        fondo.setInteractive({
            useHandCursor: true
        });

        // Ratón encima.
        fondo.on('pointerover', () => {
            fondo.setFillStyle(0x17223D, 1);

            dibujarMarco(true);

            etiqueta.setColor(colorHover);

            contenedor.setScale(1.035);
        });

        // Ratón fuera.
        fondo.on('pointerout', () => {
            fondo.setFillStyle(0x0D1225, 0.92);

            dibujarMarco(false);

            etiqueta.setColor('#FFFFFF');

            contenedor.setScale(1);
        });

        // Acción del botón.
        fondo.on('pointerdown', () => { this.scenes.sound.play('click'); accion(); });

        return contenedor;
    }

    crearMenuPausa() {
        this.menuPausa = this.add.container(0, 0);

        // Oscurecimiento del juego al abrir la pausa.
        const fondo = this.add.rectangle(
            400, 300, 800, 600, 0x000000, 0.8
        );

        fondo.setInteractive();

        // Dimensiones del panel.
        const ancho = 430;
        const alto = 470;
        const colorNeon = 0x8FAEFF;

        // Fondo oscuro, coherente con los botones.
        const panel = this.add.rectangle(
            400, 300, ancho, alto, 0x0D1225, 0.97
        );

        // Marco neón del panel.
        const marco = this.add.graphics();

        const izquierda = 400 - ancho / 2;
        const derecha = 400 + ancho / 2;
        const arriba = 300 - alto / 2;
        const abajo = 300 + alto / 2;

        // Resplandor exterior.
        marco.lineStyle(10, colorNeon, 0.08);
        marco.strokeRect(
            izquierda,
            arriba,
            ancho,
            alto
        );

        // Contorno rectangular completo.
        marco.lineStyle(2, colorNeon, 0.85);
        marco.strokeRect(
            izquierda,
            arriba,
            ancho,
            alto
        );

        // Esquinas reforzadas.
        marco.lineStyle(4, colorNeon, 1);

        const longitud = 42;
        const alturaEsquina = 32;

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

        // Título de pausa.
        const titulo = this.add.text(
            400, 125, t('button.pause'), {
                fontSize: '48px',
                fontFamily: 'Arial',
                color: '#8FAEFF',
                fontStyle: 'bold'
            }
        ).setResolution(2).setOrigin(0.5);

        // Resplandor del título.
        titulo.setShadow(
            0, 0, '#8FAEFF', 15, true, true
        );

        // Botón CONTINUAR.
        const continuar = this.crearBoton(
            400, 205,
            t('button.continue'),
            '#66E8A5',
            '#66E8A5',
            () => this.alternarPausa()
        );

        // Botón REINICIAR.
        const reiniciar = this.crearBoton(
            400, 285,
            t('button.restart'),
            '#C86BFF',
            '#C86BFF',
            () => this.scenes.start('GameScene', {
                modoJuego: this.modoJuego,
                numeroJugadores: this.numeroJugadores,
                ...(this.nombres ? { nombres: this.nombres } : {})
            })
        );

        // Configuración temporal: la partida permanece pausada.
        const configuracion = this.crearBoton(
            400, 365, t('button.settings'), '#8FAEFF', '#8FAEFF',
            () => this.scenes.openTemporary('SettingsScene')
        );

        // Botón VOLVER AL MENÚ.
        const volver = this.crearBoton(
            400, 445,
            t('button.menu'),
            '#FFB454',
            '#FFB454',
            () => this.scenes.start('MenuScene'),
            290,
            23
        );

        // Orden de los elementos.
        this.localPauseLabels = { titulo, continuar, reiniciar, configuracion, volver };
        this.menuPausa.add([
            fondo,
            panel,
            marco,
            titulo,
            continuar,
            reiniciar,
            configuracion,
            volver
        ]);

        this.menuPausa.setDepth(100);
        this.menuPausa.setVisible(false);
    }

    alternarPausa() {
        if (this.partidaTerminada) {
            return;
        }

        this.enPausa = !this.enPausa;
        this.scenes.sound.play(this.enPausa ? 'pause' : 'resume');
        this.menuPausa.setVisible(this.enPausa);

        this.menuPausa.iterate(elemento => {
            if (elemento.input) {
                elemento.input.enabled = this.enPausa;
            }
        });
        this.syncKeyboardPause();
    }

    syncKeyboardPause() {
        if (!this.focusLayer || this.scenes.current !== this) return;
        this.scenes.syncCanvasTab?.();
        const doc = globalThis.document;
        const active = doc?.activeElement;
        const arenaFocus = !active || active === this.renderer.canvas || active === doc?.body;
        const previous = this.focusLayer.focused()?.key;
        const opened = this.enPausa && !this.keyboardPauseState;
        this.keyboardPauseState = this.enPausa;
        this.focusLayer.sync();
        // Continuar es el primer destino al abrir la pausa. No robar el
        // foco si el jugador está escribiendo en el chat.
        if (opened && arenaFocus && !previous) this.focusLayer.focusFirst();
        if (!this.enPausa && previous && previous !== 'pause')
            this.renderer.canvas.focus?.({ preventScroll: true });
    }

    destroy() {
        this.limpiarEstela();
        this.limpiarParticulas();
        this.focusLayer?.destroy();
    }

    reflejarAlturaIA(y) {
        const recorrido = 580;
        const periodo = recorrido * 2;

        const posicion =
            ((y - 10) % periodo + periodo) % periodo;

        return 10 + (
            posicion > recorrido
                ? periodo - posicion
                : posicion
        );
    }

    predecirAlturaIA(xDestino) {
        if (Math.abs(this.velocidadX) < 0.00001) {
            return this.pelota.y;
        }

        const tiempo = Math.max(
            0,
            (xDestino - this.pelota.x) / this.velocidadX
        );

        return this.reflejarAlturaIA(
            this.pelota.y + this.velocidadY * tiempo
        );
    }

    observarEstadoIA() {
        const viene = this.velocidadX > 0 ? 1 : 0;

        let objetivo = viene
            ? this.predecirAlturaIA(740)
            : 300;

        let situacionPortal = 0;

        if (viene && this.portales.length === 2) {
            situacionPortal = 1;

            const entrada = this.portales.find(
                p => p.propietario === 1
            );

            const salida = this.portales.find(
                p => p.propietario === 2
            );

            if (
                entrada &&
                salida &&
                this.ultimoJugador === 1 &&
                this.pelota.x <= entrada.x + 29
            ) {
                const tiempoEntrada = Math.max(
                    0,
                    (entrada.x - this.pelota.x) /
                        this.velocidadX
                );

                const alturaEntrada =
                    this.predecirAlturaIA(entrada.x);

                if (
                    tiempoEntrada <=
                        this.tiempoVidaPortales / 1000 &&
                    Math.abs(
                        alturaEntrada - entrada.y
                    ) <= 49
                ) {
                    const xSalida = salida.x + 48;

                    const tiempoRestante =
                        (740 - xSalida) /
                        this.velocidadX;

                    objetivo = this.reflejarAlturaIA(
                        salida.y +
                        this.velocidadY * tiempoRestante
                    );

                    situacionPortal = 2;
                }
            }
        }

        const distancia = viene
            ? clamp(
                Math.floor(
                    (740 - this.pelota.x) / 100
                ),
                0,
                7
            )
            : 7;

        const zona = clamp(
            Math.round(
                (objetivo - this.pala2.y) / 15
            ),
            -12,
            12
        );

        return (
            `${viene}|${distancia}|` +
            `${zona}|${situacionPortal}`
        );
    }

    actualizarIA(delta) {
        const deltaLimitado = Math.min(delta, 50);

        this.tiempoDecisionIA += deltaLimitado;

        if (this.tiempoDecisionIA >= this.intervaloDecisionIA) {
            this.tiempoDecisionIA %= this.intervaloDecisionIA;

            const estado = this.observarEstadoIA();
            const valores = modeloV4.tabla[estado];

            let accion = 0;

            if (
                Array.isArray(valores) &&
                valores.length === modeloV4.acciones.length
            ) {
                let mejorIndice = 1;

                for (let i = 0; i < valores.length; i++) {
                    if (valores[i] > valores[mejorIndice]) {
                        mejorIndice = i;
                    }
                }

                accion = modeloV4.acciones[mejorIndice];
            }

            this.accionActualIA = accion;

            if (this.debugIA) {
                const conocido = Array.isArray(valores) &&
                    valores.length === modeloV4.acciones.length;
                this.debugEstadisticasIA.decisiones++;
                if (!conocido) this.debugEstadisticasIA.estadosDesconocidos++;

                const objetivo = this.velocidadX > 0
                    ? this.predecirAlturaIA(740)
                    : null;
                console.log('[IA] Decisión', {
                    numero: this.debugEstadisticasIA.decisiones,
                    estado,
                    estadoConocido: conocido,
                    valoresQ: conocido ? [...valores] : null,
                    accion: accion === -1 ? 'SUBIR' : accion === 1 ? 'BAJAR' : 'QUIETA',
                    pelota: { x: +this.pelota.x.toFixed(1), y: +this.pelota.y.toFixed(1) },
                    velocidadPelota: { vx: +this.velocidadX.toFixed(1), vy: +this.velocidadY.toFixed(1) },
                    palaIA: +this.pala2.y.toFixed(1),
                    objetivoEstimadoSinPortal: objetivo === null ? null : +objetivo.toFixed(1),
                    velocidadIA: this.velocidadIA,
                    reaccionMs: this.intervaloDecisionIA,
                    estadisticas: { ...this.debugEstadisticasIA }
                });
            }
        }

        const movimiento =
            this.velocidadIA * (deltaLimitado / 1000);

        this.pala2.y = clamp(
            this.pala2.y + this.accionActualIA * movimiento,
            50,
            550
        );
    }

    actualizarFisicasPelota(dt, yAnteriorPala1, yAnteriorPala2) {
        advanceBall(this, dt, yAnteriorPala1, yAnteriorPala2, event => {
            if (event.type === 'wall') {
                this.scenes.sound.play('wall');
                return;
            }
            this.scenes.sound.play('paddle');
            if (event.slot === 1) {
                this.brilloPala1 = 1;
                this.golpesJugadorEnPunto++;
            } else {
                this.brilloPala2 = 1;
                if (this.debugIA && this.numeroJugadores === 1) {
                    this.debugEstadisticasIA.golpes++;
                    console.info('[IA] GOLPE', {
                        superficie: event.surface,
                        alturaPelota: +event.y.toFixed(1),
                        palaIA: +this.pala2.y.toFixed(1),
                        estadisticas: { ...this.debugEstadisticasIA }
                    });
                }
            }
            this.crearParticulas(event.x, event.y,
                event.slot === 1 ? 0x00e5ff : 0xff4f91, 10);
        });
    }

    refreshLanguage() {
        this.renderedLanguage = language.current;
        this.botonPausa.children.at(-1).setText(t('button.pause'));
        if (this.localPauseLabels) {
            const { titulo, continuar, reiniciar, configuracion, volver } = this.localPauseLabels;
            titulo.setText(t('button.pause'));
            for (const [node, key] of [[continuar, 'button.continue'], [reiniciar, 'button.restart'],
                [configuracion, 'button.settings'], [volver, 'button.menu']])
                node.children.at(-1).setText(t(key));
        }
    }

    onReturn() {
        if (this.renderedLanguage !== language.current) this.refreshLanguage();
        // Consumir las teclas mantenidas al cerrar configuración.
        this.pauseHeld = this.pausePressed();
        this.updateLocalLabels();
    }

    update(time, delta) {
        const pause = this.pausePressed();
        if (pause && !this.pauseHeld) this.alternarPausa();
        this.pauseHeld = pause;

        if (this.enPausa || this.partidaTerminada) {
            return;
        }

        const dt = Math.min(delta, 50) / 1000;
        const movimiento = 300 * dt;
        const yAnteriorPala1 = this.pala.y;
        const yAnteriorPala2 = this.pala2.y;

        // Jugador 1: W/S.
        this.pala.y += movimiento * this.direction(this.numeroJugadores===1?'solo':'one',this.pala);

        this.pala.y = clamp(
            this.pala.y, 50, 550
        );

        // Jugador 2: IA o flechas.
        if (this.numeroJugadores === 1) {
            this.actualizarIA(delta);
        } else {
            this.pala2.y += movimiento * this.direction('two',this.pala2);

            this.pala2.y = clamp(
                this.pala2.y, 50, 550
            );
        }

        this.actualizarFisicasPelota(dt, yAnteriorPala1, yAnteriorPala2);

        this.actualizarPortales(delta);

        // Punto del jugador.
        if (this.pelota.x > 810) {
            if (this.debugIA && this.numeroJugadores === 1) {
                this.debugEstadisticasIA.fallos++;
                console.warn('[IA] FALLO: punto del humano', {
                    alturaPelota: +this.pelota.y.toFixed(1),
                    palaIA: +this.pala2.y.toFixed(1),
                    diferencia: +Math.abs(this.pelota.y - this.pala2.y).toFixed(1),
                    estadisticas: { ...this.debugEstadisticasIA }
                });
            }
            this.puntos1++;
            if (this.puntos1 < 10) this.scenes.sound.play('point');
            this.brilloPuntos1 = 1;

            this.crearParticulas(
                780,
                this.pelota.y,
                0x00e5ff,
                25
            );

            this.textoPuntos1.setText(this.puntos1);
            this.comprobarVictoria();

            if (!this.partidaTerminada) {
                this.reiniciarPelota();
            }
        }

        // Punto de la IA o jugador 2.
        if (this.pelota.x < -10) {
            if (this.debugIA && this.numeroJugadores === 1) {
                console.info('[IA] PUNTO de la IA', {
                    estadisticas: { ...this.debugEstadisticasIA }
                });
            }
            this.puntos2++;
            if (this.puntos2 < 10) this.scenes.sound.play('point');
            this.brilloPuntos2 = 1;

            this.crearParticulas(
                20,
                this.pelota.y,
                0xff4f91,
                25
            );

            this.textoPuntos2.setText(this.puntos2);
            this.comprobarVictoria();

            if (!this.partidaTerminada) {
                this.reiniciarPelota();
            }
        }

        this.actualizarVisuales(delta);
    }

    reiniciarPelota() {
        this.pelota.x = 400;
        this.pelota.y = 300;

        const direccion =
            Math.random() < 0.5 ? -1 : 1;

        this.velocidadX = 250 * direccion;
        this.velocidadY = 180;
        this.ultimoJugador = null;
        this.limpiarEstela();
    }

    comprobarVictoria() {
        if (this.puntos1 >= 10) {
            this.finalizarPartida('Jugador 1');
        } else if (this.puntos2 >= 10) {
            this.finalizarPartida('Jugador 2');
        }
    }

    finalizarPartida(ganador) {
        this.scenes.sound.play('victory');
        this.partidaTerminada = true;

        this.scenes.start('VictoryScene', {
            ganador,
            puntuaciones: [this.puntos1, this.puntos2],
            modoJuego: this.modoJuego,
            numeroJugadores: this.numeroJugadores,
                ...(this.nombres ? { nombres: this.nombres } : {})
        });
    }
}