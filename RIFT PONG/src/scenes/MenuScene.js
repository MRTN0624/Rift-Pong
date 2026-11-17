import Phaser from 'phaser';

export class MenuScene extends Phaser.Scene {
    constructor() {
        super('MenuScene');
    }

    create() {
        this.cameras.main.setBackgroundColor('#050611');

        this.tiempoVisual = 0;
        this.crearFondo();

        // TÍTULO RIFT PONG
        this.tituloRift = this.add.text(
            400, 105, 'RIFT', {
                fontFamily: 'Arial',
                fontSize: '76px',
                fontStyle: 'bold',
                color: '#00E5FF',
                stroke: '#005A75',
                strokeThickness: 5
            }
        ).setResolution(2).setOrigin(0.5).setDepth(5);

        this.tituloRift.setShadow(
            0, 0, '#00E5FF', 22, true, true
        );

        this.tituloPong = this.add.text(
            400, 180, 'P O N G', {
                fontFamily: 'Arial',
                fontSize: '52px',
                fontStyle: 'bold',
                color: '#FF4F91',
                stroke: '#792044',
                strokeThickness: 4
            }
        ).setResolution(2).setOrigin(0.5).setDepth(5);

        this.tituloPong.setShadow(
            0, 0, '#FF4F91', 20, true, true
        );

        // Contenedor de los submenús
        this.contenedorMenu = this.add.container(0, 0)
            .setDepth(10);

        this.mostrarMenuPrincipal();

        this.cameras.main.setZoom(2);
        this.cameras.main.centerOn(400, 300);
    }

    // ==========================================
    // FONDO FUTURISTA ANIMADO
    // ==========================================

    crearFondo() {
        this.graficoCuadricula = this.add.graphics()
            .setDepth(-6);

        this.graficoGrieta = this.add.graphics()
            .setDepth(-5);

        this.graficoAnillos = this.add.graphics()
            .setDepth(-4);

        this.graficoParticulas = this.add.graphics()
            .setDepth(-3);

        // Esquinas decorativas
        const esquinas = this.add.graphics()
            .setDepth(-2);

        esquinas.lineStyle(2, 0x00E5FF, 0.45);
        esquinas.lineBetween(25, 25, 150, 25);
        esquinas.lineBetween(25, 25, 25, 80);

        esquinas.lineStyle(2, 0xFF4F91, 0.45);
        esquinas.lineBetween(650, 575, 775, 575);
        esquinas.lineBetween(775, 520, 775, 575);

        // Partículas flotantes
        this.particulasFondo = [];

        for (let i = 0; i < 50; i++) {
            this.particulasFondo.push({
                x: Phaser.Math.Between(15, 785),
                y: Phaser.Math.Between(15, 585),
                fase: Math.random() * Math.PI * 2,
                velocidadBrillo: Phaser.Math.FloatBetween(
                    0.4, 1.5
                ),
                velocidadX: Phaser.Math.FloatBetween(
                    -5, 5
                ),
                velocidadY: Phaser.Math.FloatBetween(
                    -9, -3
                ),
                radio: Phaser.Math.FloatBetween(
                    0.8, 1.8
                ),
                color: i % 2 ? 0x00E5FF : 0xFF4F91
            });
        }

        this.dibujarCuadricula();
        this.dibujarGrieta();
        this.dibujarAnillos();
        this.dibujarParticulas(0);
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

    update(time, delta) {
        this.tiempoVisual += Math.min(delta, 50) / 1000;

        this.dibujarCuadricula();
        this.dibujarGrieta();
        this.dibujarAnillos();
        this.dibujarParticulas(delta);
    }

    // ==========================================
    // MENÚ PRINCIPAL
    // ==========================================

    mostrarMenuPrincipal() {
        this.contenedorMenu.removeAll(true);

        const subtitulo = this.crearSubtitulo(
            'SELECCIONA UN MODO DE JUEGO',
            '#D9DFFB'
        );

        const local = this.crearBoton(
            335, 'JUGAR LOCAL', '#66E8A5',
            () => this.mostrarMenuLocal()
        );

        const online = this.crearBoton(
            410, 'JUGAR ONLINE', '#C86BFF',
            () => this.mostrarMenuOnline()
        );

        const salir = this.crearBoton(
            485, 'SALIR', '#FFB454',
            () => this.salirJuego()
        );

        this.contenedorMenu.add([
            subtitulo, local, online, salir
        ]);
    }

    // ==========================================
    // MENÚ LOCAL
    // ==========================================

    
    mostrarMenuLocal() {
        this.contenedorMenu.removeAll(true);

        const subtitulo = this.crearSubtitulo(
            'MODO LOCAL', '#D9DFFB'
        );

        const unJugador = this.crearBoton(
            335, '1 JUGADOR', '#66E8A5',
            () => this.iniciarPartidaLocal(1)
        );

        const dosJugadores = this.crearBoton(
            410, '2 JUGADORES', '#66E8A5',
            () => this.iniciarPartidaLocal(2)
        );

        const volver = this.crearBoton(
            485, 'VOLVER', '#FFB454',
            () => this.mostrarMenuPrincipal()
        );

        this.contenedorMenu.add([
            subtitulo, unJugador, dosJugadores, volver
        ]);
    }


    // ==========================================
    // MENÚ ONLINE
    // ==========================================

    mostrarMenuOnline() {
        this.contenedorMenu.removeAll(true);

        const subtitulo = this.crearSubtitulo(
            'MODO ONLINE', '#C86BFF'
        );

        const aviso = this.add.text(
            400, 355,
            'PRÓXIMAMENTE: PARTIDAS POR INTERNET',
            {
                fontFamily: 'Arial',
                fontSize: '17px',
                fontStyle: 'bold',
                color: '#FFE066'
            }
        ).setResolution(2).setOrigin(0.5);

        const volver = this.crearBoton(
            465, 'VOLVER', '#FF4F91',
            () => this.mostrarMenuPrincipal()
        );

        this.contenedorMenu.add([
            subtitulo, aviso, volver
        ]);
    }

    mostrarMenuOnline() {
        this.contenedorMenu.removeAll(true);

        const subtitulo = this.crearSubtitulo(
            'MODO ONLINE', '#D9DFFB'
        );

        const aviso = this.add.text(
            400, 355,
            'PRÓXIMAMENTE: PARTIDAS POR INTERNET',
            {
                fontFamily: 'Arial',
                fontSize: '17px',
                fontStyle: 'bold',
                color: '#FFE066'
            }
        ).setResolution(2).setOrigin(0.5);

        const volver = this.crearBoton(
            465, 'VOLVER', '#FFB454',
            () => this.mostrarMenuPrincipal()
        );

        this.contenedorMenu.add([
            subtitulo, aviso, volver
        ]);
    }


    // ==========================================
    // INTERFAZ
    // ==========================================

    crearSubtitulo(texto, color) {
        return this.add.text(400, 280, texto, {
            fontFamily: 'Arial',
            fontSize: '20px',
            fontStyle: 'bold',
            color
        }).setResolution(2).setOrigin(0.5);
    }

    crearBoton(y, texto, color, accion) {
        const contenedor = this.add.container(400, y);

        const ancho = 310;
        const alto = 58;
        const colorNeon =
            Phaser.Display.Color.HexStringToColor(color).color;

        // Fondo oscuro del botón.
        const fondo = this.add.rectangle(
            0, 0, ancho, alto, 0x0D1225, 0.92
        );

        // Contorno completo y esquinas reforzadas.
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
        };

        dibujarMarco();

        // Texto.
        const etiqueta = this.add.text(0, 0, texto, {
            fontFamily: 'Arial',
            fontSize: '22px',
            fontStyle: 'bold',
            color: '#FFFFFF'
        }).setResolution(2).setOrigin(0.5);

        // Orden de dibujo:
        // fondo -> marco completo -> texto.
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

            etiqueta.setColor(color);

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
        fondo.on('pointerdown', accion);

        return contenedor;
    }

    // ==========================================
    // INICIAR PARTIDA
    // ==========================================

    iniciarPartidaLocal(numeroJugadores) {
        this.scene.start('GameScene', {
            modoJuego: 'local',
            numeroJugadores
        });
    }

    // ==========================================
    // SALIR
    // ==========================================

    salirJuego() {
        window.close();

        const fondo = this.add.rectangle(
            400, 300, 650, 180, 0x111122
        ).setDepth(100).setInteractive();

        const mensaje = this.add.text(
            400, 300,
            'Puedes cerrar esta pestaña para salir.',
            {
                fontFamily: 'Arial',
                fontSize: '23px',
                fontStyle: 'bold',
                color: '#FFFFFF'
            }
        ).setResolution(2).setOrigin(0.5).setDepth(101);

        fondo.on('pointerdown', () => {
            fondo.destroy();
            mensaje.destroy();
        });
    }
}