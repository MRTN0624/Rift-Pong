// Físicas continuas de Rift Pong, extraídas del modo local.
// El cliente local y el servidor online usan exactamente este cálculo.
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function advanceBall(state, dt, yAnteriorPala1, yAnteriorPala2, emit = () => {}) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    // Barrido continuo círculo-rectángulo, incluidas caras superior e inferior.
    // Las palas se interpolan durante el fotograma para detectar golpes al moverse.
    const radio = state.pelota.radius ?? 10;
    const epsilon = 1e-8;
    const separacion = 0.001;
    const palas = [
        { objeto: state.pala, inicio: yAnteriorPala1, vy: (state.pala.y - yAnteriorPala1) / dt, jugador: 1 },
        { objeto: state.pala2, inicio: yAnteriorPala2, vy: (state.pala2.y - yAnteriorPala2) / dt, jugador: 2 }
    ];
    let restante = dt;
    let transcurrido = 0;
    let x = state.pelota.x;
    let y = state.pelota.y;
    let vx = state.velocidadX;
    let vy = state.velocidadY;

    for (let iteracion = 0; iteracion < 10 && restante > epsilon; iteracion++) {
        let choque = null;
        const registrar = (t, tipo, datos = {}) => {
            if (t < -epsilon || t > restante + epsilon) return;
            const instante = Math.max(0, t);
            if (!choque || instante < choque.t - epsilon) {
                choque = { t: instante, tipo, ...datos };
            }
        };

        if (vy < -epsilon) registrar((radio - y) / vy, 'pared', { ny: 1 });
        if (vy > epsilon) registrar((600 - radio - y) / vy, 'pared', { ny: -1 });

        for (const pala of palas) {
            const centroY = pala.inicio + pala.vy * transcurrido;
            const izquierda = pala.objeto.x - pala.objeto.width / 2;
            const derecha = pala.objeto.x + pala.objeto.width / 2;
            const arriba = centroY - pala.objeto.height / 2;
            const abajo = centroY + pala.objeto.height / 2;
            const rvx = vx;
            const rvy = vy - pala.vy;
            const candidato = (t, nx, ny, superficie) => {
                if (rvx * nx + rvy * ny >= -epsilon) return;
                registrar(t, 'pala', { pala, nx, ny, superficie });
            };

            // Caras verticales: el centro de la pelota queda a un radio.
            if (rvx > epsilon) {
                const t = (izquierda - radio - x) / rvx;
                const altura = y + rvy * t;
                if (t >= -epsilon && altura >= arriba - epsilon && altura <= abajo + epsilon)
                    candidato(t, -1, 0, 'frontal');
            } else if (rvx < -epsilon) {
                const t = (derecha + radio - x) / rvx;
                const altura = y + rvy * t;
                if (t >= -epsilon && altura >= arriba - epsilon && altura <= abajo + epsilon)
                    candidato(t, 1, 0, 'frontal');
            }

            // Superficies horizontales: pelota o pala pueden provocar el contacto.
            if (rvy > epsilon) {
                const t = (arriba - radio - y) / rvy;
                const posicionX = x + rvx * t;
                if (t >= -epsilon && posicionX >= izquierda - epsilon && posicionX <= derecha + epsilon)
                    candidato(t, 0, -1, 'superior');
            } else if (rvy < -epsilon) {
                const t = (abajo + radio - y) / rvy;
                const posicionX = x + rvx * t;
                if (t >= -epsilon && posicionX >= izquierda - epsilon && posicionX <= derecha + epsilon)
                    candidato(t, 0, 1, 'inferior');
            }

            // Esquinas: distancia exacta del centro al vértice = radio.
            const a = rvx * rvx + rvy * rvy;
            if (a > epsilon) {
                for (const esquinaX of [izquierda, derecha]) {
                    for (const esquinaY of [arriba, abajo]) {
                        const dx = x - esquinaX;
                        const dy = y - esquinaY;
                        const b = 2 * (dx * rvx + dy * rvy);
                        const c = dx * dx + dy * dy - radio * radio;
                        const discriminante = b * b - 4 * a * c;
                        if (discriminante < 0) continue;
                        const t = (-b - Math.sqrt(discriminante)) / (2 * a);
                        if (t < -epsilon || t > restante + epsilon) continue;
                        const px = x + rvx * t;
                        const py = y + rvy * t;
                        // Solo el cuadrante exterior correspondiente a la esquina.
                        if (esquinaX === izquierda && px > izquierda + epsilon) continue;
                        if (esquinaX === derecha && px < derecha - epsilon) continue;
                        if (esquinaY === arriba && py > arriba + epsilon) continue;
                        if (esquinaY === abajo && py < abajo - epsilon) continue;
                        const nx = (px - esquinaX) / radio;
                        const ny = (py - esquinaY) / radio;
                        candidato(t, nx, ny, 'esquina');
                    }
                }
            }
        }

        if (!choque) {
            x += vx * restante;
            y += vy * restante;
            restante = 0;
            break;
        }

        x += vx * choque.t;
        y += vy * choque.t;
        restante -= choque.t;
        transcurrido += choque.t;

        if (choque.tipo === 'pared') {
            emit({ type: 'wall', x, y });
            vy = -vy;
            y += choque.ny * separacion;
        } else {
            const { pala, nx, ny, superficie } = choque;
            const rapidez = Math.min(Math.hypot(vx, vy) * 1.01, 380);
            if (superficie === 'frontal') {
                // Misma regla de ángulo que el Pong original.
                const centroImpacto = pala.inicio + pala.vy * transcurrido;
                const impacto = clamp(
                    (y - centroImpacto) / (pala.objeto.height / 2), -1, 1
                );
                const angulo = impacto * Math.PI / 3;
                vx = nx * rapidez * Math.cos(angulo);
                vy = rapidez * Math.sin(angulo);
            } else {
                // Rebote respecto a la superficie móvil (normal de contacto).
                const relativoY = vy - pala.vy;
                const producto = vx * nx + relativoY * ny;
                let nuevoVX = vx - 2 * producto * nx;
                let nuevoVY = relativoY - 2 * producto * ny + pala.vy;
                const modulo = Math.hypot(nuevoVX, nuevoVY);
                if (modulo > epsilon) {
                    const factor = Math.min(modulo * 1.01, 380) / modulo;
                    nuevoVX *= factor;
                    nuevoVY *= factor;
                }
                // En Pong, también los impactos superior/inferior deben
                // devolver la pelota hacia el campo rival, nunca atrás.
                // Conservamos el sentido vertical del rebote y su rapidez.
                const direccionRival = pala.jugador === 1 ? 1 : -1;
                const rapidezSalida = Math.hypot(nuevoVX, nuevoVY);
                if (rapidezSalida > epsilon) {
                    // Evita una trayectoria casi vertical que deje la pelota
                    // rebotando indefinidamente junto a la misma pala.
                    const componenteX = Math.max(Math.abs(nuevoVX), rapidezSalida * 0.35);
                    const componenteY = Math.sqrt(Math.max(0,
                        rapidezSalida * rapidezSalida - componenteX * componenteX));
                    nuevoVX = direccionRival * componenteX;
                    nuevoVY = Math.sign(nuevoVY || ny) * componenteY;
                }
                vx = nuevoVX;
                vy = nuevoVY;
            }
            x += nx * separacion;
            y += ny * separacion;
            state.ultimoJugador = pala.jugador;
            emit({ type: 'paddle', slot: pala.jugador, surface: superficie, x, y });
        }
    }

    // Si se alcanza el límite de iteraciones, no perder el tiempo restante.
    if (restante > epsilon) {
        x += vx * restante;
        y += vy * restante;
    }
    state.pelota.x = x;
    state.pelota.y = clamp(y, radio, 600 - radio);
    state.velocidadX = vx;
    state.velocidadY = vy;

}
module.exports = { advanceBall };
