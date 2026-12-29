import { localPlayerName,normalizeName,fitLabel } from '../rendering/PlayerLabels.mjs';
import { KeyboardControls } from '../ui/KeyboardControls.mjs';
import { t } from '../i18n/LanguageManager.mjs';
import { CanvasScene } from '../rendering/CanvasScene.js';
const between = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const floatBetween = (min, max) => min + Math.random() * (max - min);
const hexColor = color => Number.parseInt(color.slice(1), 16);

export class VictoryScene extends CanvasScene {
    constructor(renderer, scenes, input) {
        super(renderer, scenes, input);
    }

    init(data) {
        this.ganador = data.ganador;
        this.puntuaciones = Array.isArray(data.puntuaciones) && data.puntuaciones.length === 2
            ? data.puntuaciones.slice() : null;
        this.modoJuego = data.modoJuego ?? 'local';
        this.numeroJugadores = data.numeroJugadores ?? 2;
        this.nombres = Array.isArray(data.nombres) ? data.nombres.slice(0,2).map(normalizeName) : undefined;
    }

    create(data = {}) {
        this.init(data);

        this.tiempoVisual = 0;

        // Identidad visual del ganador.
        this.colorGanador = this.ganador === 'Jugador 1'
            ? '#00E5FF'
            : '#FF4F91';

        this.colorGanadorHex =
            hexColor(this.colorGanador);

        // Ambientación futurista discreta.
        this.crearFondo();

        // Encabezado secundario.
        this.crearEncabezado();

        // Panel central de resultados.
        this.crearPanelVictoria();

        // Botones de navegación.        
        const again = this.crearBoton(
            400, 440,
            t('button.playAgain'),
            '#66E8A5',
            () => {
                this.scenes.start('GameScene', {
                    modoJuego: this.modoJuego,
                    numeroJugadores: this.numeroJugadores,
                    ...(this.nombres ? { nombres:this.nombres } : {})
                });
            }
        );

        const back = this.crearBoton(
            400, 525,
            t('button.menu'),
            '#FFB454',
            () => this.scenes.start('MenuScene')
        );
        this.focusLayer = new KeyboardControls(this.renderer.canvas, this.input);
        this.focusLayer.addNode('again', again);
        this.focusLayer.addNode('back', back);
        this.focusLayer.sync();
    }

    destroy() { this.focusLayer?.destroy(); }

    // ==========================================
    // FONDO FUTURISTA
    // ==========================================

    crearFondo() {
        this.graficoCuadricula = this.add.graphics()
            .setDepth(-6);

        this.graficoParticulas = this.add.graphics()
            .setDepth(-5);

        this.crearEsquinasDecorativas();

        this.particulasFondo = [];

        for (let i = 0; i < 35; i++) {
            this.particulasFondo.push({
                x: between(15, 785),
                y: between(15, 585),

                fase: Math.random() * Math.PI * 2,

                velocidadBrillo:
                    floatBetween(0.4, 1.3),

                velocidadX:
                    floatBetween(-4, 4),

                velocidadY:
                    floatBetween(-7, -2),

                radio:
                    floatBetween(0.7, 1.6),

                color: i % 2 === 0
                    ? 0x00E5FF
                    : 0xC86BFF
            });
        }

        this.dibujarCuadricula();
        this.dibujarParticulas(0);
    }

    crearEsquinasDecorativas() {
        const g = this.add.graphics().setDepth(-3);

        // Superior izquierda.
        g.lineStyle(2, 0x00E5FF, 0.35);
        g.lineBetween(25, 80, 25, 25);
        g.lineBetween(25, 25, 145, 25);

        // Superior derecha.
        g.lineStyle(2, 0xC86BFF, 0.25);
        g.lineBetween(655, 25, 775, 25);
        g.lineBetween(775, 25, 775, 80);

        // Inferior izquierda.
        g.lineStyle(2, 0xC86BFF, 0.25);
        g.lineBetween(25, 520, 25, 575);
        g.lineBetween(25, 575, 145, 575);

        // Inferior derecha.
        g.lineStyle(2, 0xFF4F91, 0.35);
        g.lineBetween(655, 575, 775, 575);
        g.lineBetween(775, 520, 775, 575);
    }

    dibujarCuadricula() {
        const g = this.graficoCuadricula;
        g.clear();

        const horizonte = 340;
        const desplazamiento =
            (this.tiempoVisual * 0.08) % 1;

        // Líneas de perspectiva.
        for (let x = -400; x <= 1200; x += 100) {
            g.lineStyle(1, 0x243453, 0.16);

            g.lineBetween(
                400, horizonte,
                x, 600
            );
        }

        // Líneas horizontales.
        for (let i = 0; i < 12; i++) {
            const profundidad =
                (i / 12 + desplazamiento) % 1;

            const y = horizonte +
                profundidad * profundidad * 260;

            g.lineStyle(
                1,
                0x36558A,
                0.035 + profundidad * 0.15
            );

            g.lineBetween(0, y, 800, y);
        }
    }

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

            const brillo = 0.10 + 0.25 * (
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
    // ENCABEZADO
    // ==========================================

    crearEncabezado() {
        const titulo = this.add.text(
            400, 75,
            t('result.finished'),
            {
                fontFamily: 'Arial',
                fontSize: '23px',
                fontStyle: 'bold',
                color: '#B6A6C5',
                letterSpacing: 3
            }
        ).setDepth(5);

        // Pequeña línea decorativa.
        const linea = this.add.graphics().setDepth(5);

        linea.lineStyle(2, 0xC86BFF, 0.8);
        linea.lineBetween(350, 105, 450, 105);

        linea.lineStyle(6, 0xC86BFF, 0.08);
        linea.lineBetween(350, 105, 450, 105);
    }

    // ==========================================
    // PANEL CENTRAL DE VICTORIA
    // ==========================================

    crearPanelVictoria() {
        const cx = 400;
        const cy = 255;

        const ancho = 450;
        const alto = 245;

        const izquierda = cx - ancho / 2;
        const derecha = cx + ancho / 2;
        const arriba = cy - alto / 2;
        const abajo = cy + alto / 2;

        // Fondo del panel.
        const panel = this.add.rectangle(
            cx, cy,
            ancho, alto,
            0x0D1225, 0.97
        ).setDepth(2);

        // Contorno completo y esquinas reforzadas.
        const marco = this.add.graphics().setDepth(3);

        // Resplandor exterior.
        marco.lineStyle(
            10,
            this.colorGanadorHex,
            0.07
        );

        marco.strokeRect(
            izquierda,
            arriba,
            ancho,
            alto
        );

        // Línea principal.
        marco.lineStyle(
            2,
            this.colorGanadorHex,
            0.7
        );

        marco.strokeRect(
            izquierda,
            arriba,
            ancho,
            alto
        );

        // Esquinas luminosas.
        marco.lineStyle(
            4,
            this.colorGanadorHex,
            1
        );

        const longitud = 42;
        const alturaEsquina = 30;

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

        // Símbolo de victoria.
        const trofeo = this.add.text(
            cx, 169,
            '🏆',
            {
                fontFamily: 'Arial',
                fontSize: '43px'
            }
        ).setDepth(5);

        trofeo.setShadow(
            0, 0,
            this.colorGanador,
            12, true, true
        );

        // Etiqueta de resultado.
        this.add.text(
            cx, 214,
            t('result.win'),
            {
                fontFamily: 'Arial',
                fontSize: '19px',
                fontStyle: 'bold',
                color: '#B6A6C5',
                letterSpacing: 3
            }
        ).setDepth(5);

        // Nombre del ganador.
        const nombreGanador = this.nombres ? localPlayerName(this.nombres,this.ganador==='Jugador 1'?1:2,this.numeroJugadores) : (this.numeroJugadores === 1 && this.ganador === 'Jugador 2' ? t('result.ai') : (this.ganador === 'Jugador 1' ? t('result.player1') : t('result.player2')));
        const ganador = this.add.text(
            cx, 260,
            nombreGanador,
            {
                fontFamily: 'Arial',
                fontSize: fitLabel(this.renderer,nombreGanador,43,330)+'px',
                maxWidth:390,
                fontStyle: 'bold',
                color: this.colorGanador
            }
        ).setDepth(5);

        ganador.setShadow(
            0, 0,
            this.colorGanador,
            9, true, true
        );

        // Marcador final en el orden fijo de las palas.
        if (this.puntuaciones) {
            const texto = (x, y, value, size, tint) => this.add.text(x, y, value, {
                fontFamily: 'Arial', fontSize: size + 'px', maxWidth:120, fontStyle: 'bold', color: tint
            }).setResolution(2).setOrigin(0.5).setDepth(5);
            texto(cx - 65, 318, String(this.puntuaciones[0]), 34, '#00E5FF');
            texto(cx, 318, '–', 24, '#B6A6C5');
            texto(cx + 65, 318, String(this.puntuaciones[1]), 34, '#FF4F91');
            texto(cx - 65, 352, this.nombres ? localPlayerName(this.nombres,1,this.numeroJugadores) : (this.numeroJugadores === 1 ? t('result.player') : t('result.player1')), this.nombres?fitLabel(this.renderer,localPlayerName(this.nombres,1,this.numeroJugadores),14,105):14, '#00E5FF');
            texto(cx + 65, 352, this.nombres ? localPlayerName(this.nombres,2,this.numeroJugadores) : (this.numeroJugadores === 1 ? t('result.ai') : t('result.player2')), this.nombres?fitLabel(this.renderer,localPlayerName(this.nombres,2,this.numeroJugadores),14,105):14, '#FF4F91');
        } else {
            this.add.text(cx, 340, t('result.winner'), {
                fontFamily: 'Arial', fontSize: '16px', color: '#B6A6C5'
            }).setDepth(5);
        }
    }

    // ==========================================
    // BOTONES NEÓN
    // ==========================================

    crearBoton(x, y, texto, color, accion) {
        const contenedor = this.add.container(x, y)
            .setDepth(10);

        const ancho = 310;
        const alto = 58;

        const colorNeon =
            hexColor(color);

        // Fondo oscuro.
        const fondo = this.add.rectangle(
            0, 0, ancho, alto, 0x0D1225, 0.92
        );

        // Marco completo y esquinas reforzadas.
        const marco = this.add.graphics();

        const dibujarMarco = (hover = false) => {
            marco.clear();

            const izquierda = -ancho / 2;
            const derecha = ancho / 2;
            const arriba = -alto / 2;
            const abajo = alto / 2;

            // Resplandor exterior.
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

            // Contorno completo.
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

            // Esquinas luminosas.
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
        };

        dibujarMarco();

        // Texto.
        const etiqueta = this.add.text(
            0, 0, texto,
            {
                fontFamily: 'Arial',
                fontSize: '22px',
                fontStyle: 'bold',
                color: '#FFFFFF'
            }
        );

        contenedor.add([
            fondo,
            marco,
            etiqueta
        ]);

        fondo.setInteractive({
            useHandCursor: true
        });

        fondo.on('pointerover', () => {
            fondo.setFillStyle(0x17223D, 1);

            dibujarMarco(true);

            etiqueta.setColor(color);

            contenedor.setScale(1.035);
        });

        fondo.on('pointerout', () => {
            fondo.setFillStyle(0x0D1225, 0.92);

            dibujarMarco(false);

            etiqueta.setColor('#FFFFFF');

            contenedor.setScale(1);
        });

        fondo.on('pointerdown', () => { this.scenes.sound.play('click'); accion(); });

        return contenedor;
    }

    // ==========================================
    // ACTUALIZACIÓN VISUAL
    // ==========================================

    update(time, delta) {
        const reduced=this.scenes.accessibility?.reducedMotion();
        if(!reduced)this.tiempoVisual += Math.min(delta, 50) / 1000;

        this.dibujarCuadricula();
        if(!reduced)this.dibujarParticulas(delta);
    }
}