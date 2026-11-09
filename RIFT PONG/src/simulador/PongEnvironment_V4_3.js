// Físicas autocontenidas para entrenamiento; no depende de Phaser.
const limitarFisica = (v, a, b) => Math.max(a, Math.min(b, v));
function avanzarPelota(estado, dt, pala1Y, pala2Y, alEvento) {
    const anteriorX = estado.x;
    const anteriorY = estado.y;
    const vx = estado.vx;
    const vy = estado.vy;
    const xNuevo = anteriorX + vx * dt;
    const yNuevo = anteriorY + vy * dt;

    let tPared = Infinity;
    if (vy < 0 && yNuevo < 10) {
        tPared = (10 - anteriorY) / vy;
    } else if (vy > 0 && yNuevo > 590) {
        tPared = (590 - anteriorY) / vy;
    }

    const izquierda = vx < 0;
    const cara = izquierda ? 60 : 740;
    const palaY = izquierda ? pala1Y : pala2Y;
    const cruza = izquierda
        ? anteriorX >= cara && xNuevo <= cara
        : anteriorX <= cara && xNuevo >= cara;
    let tPala = Infinity;
    if (cruza) {
        const tiempo = (cara - anteriorX) / vx;
        const altura = anteriorY + vy * tiempo;
        if (Math.abs(altura - palaY) <= 50) tPala = tiempo;
    }

    if (tPala <= dt && tPala <= tPared) {
        const altura = anteriorY + vy * tPala;
        const impacto = limitarFisica((altura - palaY) / 50, -1, 1);
        const rapidez = Math.min(Math.hypot(vx, vy) * 1.01, 380);
        const angulo = impacto * Math.PI / 3;
        estado.vx = (izquierda ? 1 : -1) * rapidez * Math.cos(angulo);
        estado.vy = rapidez * Math.sin(angulo);
        const restante = dt - tPala;
        estado.x = cara + estado.vx * restante;
        estado.y = altura + estado.vy * restante;
        alEvento(izquierda ? 'pala1' : 'pala2');
    } else if (tPared <= dt) {
        estado.vy = -vy;
        estado.x = xNuevo;
        estado.y = (vy < 0 ? 10 : 590) + estado.vy * (dt - tPared);
    } else {
        estado.x = xNuevo;
        estado.y = yNuevo;
    }
    estado.y = limitarFisica(estado.y, 10, 590);
}

export class PongEnvironment {
    constructor({
        portales = true,
        random = Math.random
    } = {}) {
        this.usarPortales = portales;
        this.random = random;
        this.reset();
    }

    limitar(n, min, max) {
        return Math.max(min, Math.min(max, n));
    }

    reset() {
        this.pala1Y = 300;
        this.pala2Y = 300;

        this.pelotaX = 400;
        this.pelotaY = 300;
        this.velocidadX = -250;
        this.velocidadY = 180;

        this.puntos1 = 0;
        this.puntos2 = 0;
        this.ultimoJugador = null;

        this.portales = [];
        this.tiempoHastaPortales = 10000;
        this.tiempoVidaPortales = 0;

        this.terminado = false;
        this.ganador = null;

        return this.observar();
    }

    observar() {
        return {
            pelotaX: this.pelotaX,
            pelotaY: this.pelotaY,
            velocidadX: this.velocidadX,
            velocidadY: this.velocidadY,
            pala1Y: this.pala1Y,
            pala2Y: this.pala2Y,
            puntos1: this.puntos1,
            puntos2: this.puntos2,
            ultimoJugador: this.ultimoJugador,
            portales: this.portales.map(p => ({
                x: p.x,
                y: p.y,
                propietario: p.propietario
            })),
            tiempoHastaPortales: this.tiempoHastaPortales,
            tiempoVidaPortales: this.tiempoVidaPortales
        };
    }

    elegirAlturaPortal(x) {
        for (let intento = 0; intento < 30; intento++) {
            const y =
                105 + Math.floor(this.random() * 391);

            const distancia = Math.hypot(
                x - this.pelotaX,
                y - this.pelotaY
            );

            const delante =
                Math.sign(x - this.pelotaX) ===
                Math.sign(this.velocidadX);

            if (
                distancia >= (delante ? 135 : 85)
            ) {
                return y;
            }
        }

        return this.pelotaY < 300 ? 495 : 105;
    }

    crearPortales() {
        this.portales = [
            {
                x: 250,
                y: this.elegirAlturaPortal(250),
                propietario: 1
            },
            {
                x: 550,
                y: this.elegirAlturaPortal(550),
                propietario: 2
            }
        ];

        this.tiempoVidaPortales = 8000;
    }

    eliminarPortales() {
        this.portales = [];
        this.tiempoVidaPortales = 0;
        this.tiempoHastaPortales = 10000;
    }

    actualizarPortales(deltaMs) {
        if (!this.usarPortales) return false;

        if (this.portales.length === 0) {
            this.tiempoHastaPortales -= deltaMs;

            if (this.tiempoHastaPortales <= 0) {
                this.crearPortales();
            }

            return false;
        }

        for (
            let i = 0;
            i < this.portales.length;
            i++
        ) {
            const entrada = this.portales[i];

            if (
                this.ultimoJugador !==
                entrada.propietario
            ) {
                continue;
            }

            if (
                entrada.propietario === 1 &&
                this.velocidadX <= 0
            ) continue;

            if (
                entrada.propietario === 2 &&
                this.velocidadX >= 0
            ) continue;

            const dx =
                this.pelotaX - entrada.x;
            const dy =
                this.pelotaY - entrada.y;

            const dentro =
                dx * dx / (29 * 29) +
                dy * dy / (49 * 49) <= 1;

            if (!dentro) continue;

            const salida =
                this.portales[1 - i];

            this.pelotaX =
                salida.x +
                Math.sign(this.velocidadX) * 48;

            this.pelotaY = salida.y;

            this.eliminarPortales();
            return true;
        }

        this.tiempoVidaPortales -= deltaMs;

        if (this.tiempoVidaPortales <= 0) {
            this.eliminarPortales();
        }

        return false;
    }

    reiniciarPelota() {
        this.pelotaX = 400;
        this.pelotaY = 300;

        this.velocidadX =
            (this.random() < 0.5 ? -1 : 1) * 250;

        this.velocidadY = 180;
        this.ultimoJugador = null;
    }

    step(
        accion1 = 0,
        accion2 = 0,
        deltaMs = 1000 / 60,
        velocidadIA = 240,
        velocidadHumano = 300
    ) {
        if (this.terminado) {
            return {
                observacion: this.observar(),
                evento: 'terminado',
                terminado: true,
                ganador: this.ganador
            };
        }

        const dt =
            this.limitar(deltaMs, 0, 50) / 1000;

        const direccion = a =>
            a > 0 ? 1 : a < 0 ? -1 : 0;

        this.pala1Y = this.limitar(
            this.pala1Y +
            direccion(accion1) *
            velocidadHumano * dt,
            50,
            550
        );

        this.pala2Y = this.limitar(
            this.pala2Y +
            direccion(accion2) *
            velocidadIA * dt,
            50,
            550
        );

        let evento = null;

        const estado = {
            x: this.pelotaX,
            y: this.pelotaY,
            vx: this.velocidadX,
            vy: this.velocidadY
        };

        avanzarPelota(
            estado,
            dt,
            this.pala1Y,
            this.pala2Y,
            tipo => {
                if (tipo === 'pala1') {
                    this.ultimoJugador = 1;
                    evento = 'golpe1';
                } else if (tipo === 'pala2') {
                    this.ultimoJugador = 2;
                    evento = 'golpe2';
                }
            }
        );

        this.pelotaX = estado.x;
        this.pelotaY = estado.y;
        this.velocidadX = estado.vx;
        this.velocidadY = estado.vy;

        if (this.actualizarPortales(deltaMs)) {
            evento = 'portal';
        }

        if (this.pelotaX > 810) {
            this.puntos1++;
            evento = 'punto1';

            if (this.puntos1 >= 10) {
                this.terminado = true;
                this.ganador = 1;
            } else {
                this.reiniciarPelota();
            }
        }

        if (this.pelotaX < -10) {
            this.puntos2++;
            evento = 'punto2';

            if (this.puntos2 >= 10) {
                this.terminado = true;
                this.ganador = 2;
            } else {
                this.reiniciarPelota();
            }
        }

        return {
            observacion: this.observar(),
            evento,
            terminado: this.terminado,
            ganador: this.ganador
        };
    }
}