import fs from 'node:fs';
import { PongEnvironment } from './PongEnvironment_V4_3.js';

const CFG = {
    episodiosPorCandidato: 600,
    partidasEvaluacion: 40,
    maxFotogramas: 18000,

    alfa: 0.12,
    gamma: 0.97,
    epsilonInicial: 0.30,
    epsilonFinal: 0.025,

    recompensaGolpe: 2,
    recompensaPunto: 20,
    penalizacionPunto: -20,

    candidatos: [
        {
            nombre: 'reactiva',
            velocidad: 250,
            reaccionMs: 100
        },
        {
            nombre: 'intermedia',
            velocidad: 220,
            reaccionMs: 175
        },
        {
            nombre: 'pausada',
            velocidad: 190,
            reaccionMs: 250
        }
    ]
};

const DT = 1000 / 60;
const ACCIONES = [-1, 0, 1];

const limitar = (n, min, max) =>
    Math.max(min, Math.min(max, n));

function reflejar(y) {
    const periodo = 1160;

    const posicion =
        ((y - 10) % periodo + periodo) % periodo;

    return 10 + (
        posicion > 580
            ? periodo - posicion
            : posicion
    );
}

function predecir(o, xDestino) {
    if (Math.abs(o.velocidadX) < 0.00001) {
        return o.pelotaY;
    }

    const tiempo = Math.max(
        0,
        (xDestino - o.pelotaX) / o.velocidadX
    );

    return reflejar(
        o.pelotaY + o.velocidadY * tiempo
    );
}

// Estado compatible con observarEstadoIA()
// de GameScene.js.
function obtenerEstado(o) {
    const viene = o.velocidadX > 0 ? 1 : 0;

    let objetivo = viene
        ? predecir(o, 740)
        : 300;

    let situacionPortal = 0;

    if (viene && o.portales.length === 2) {
        situacionPortal = 1;

        const entrada = o.portales.find(
            p => p.propietario === 1
        );

        const salida = o.portales.find(
            p => p.propietario === 2
        );

        if (
            entrada &&
            salida &&
            o.ultimoJugador === 1 &&
            o.pelotaX <= entrada.x + 29
        ) {
            const tiempoEntrada = Math.max(
                0,
                (entrada.x - o.pelotaX) /
                o.velocidadX
            );

            const alturaEntrada =
                predecir(o, entrada.x);

            if (
                tiempoEntrada <=
                    o.tiempoVidaPortales / 1000 &&
                Math.abs(alturaEntrada - entrada.y) <= 49
            ) {
                const xSalida = salida.x + 48;

                const tiempoRestante =
                    (740 - xSalida) /
                    o.velocidadX;

                objetivo = reflejar(
                    salida.y +
                    o.velocidadY * tiempoRestante
                );

                situacionPortal = 2;
            }
        }
    }

    const distancia = viene
        ? limitar(
            Math.floor((740 - o.pelotaX) / 100),
            0, 7
        )
        : 7;

    const zona = limitar(
        Math.round((objetivo - o.pala2Y) / 15),
        -12, 12
    );

    return (
        `${viene}|${distancia}|` +
        `${zona}|${situacionPortal}`
    );
}

function valoresQ(tabla, estado) {
    if (!tabla[estado]) {
        tabla[estado] = [0, 0, 0];
    }

    return tabla[estado];
}

function elegirAccion(tabla, estado, epsilon = 0) {
    if (Math.random() < epsilon) {
        return Math.floor(Math.random() * 3);
    }

    const valores = tabla[estado] || [0, 0, 0];

    const maximo = Math.max(...valores);

    const mejores = [0, 1, 2].filter(
        i => valores[i] === maximo
    );

    // En evaluación, los empates se resuelven
    // siempre igual, para mantener dificultad fija.
    if (epsilon === 0) {
        return mejores.includes(1)
            ? 1
            : mejores[0];
    }

    return mejores[
        Math.floor(Math.random() * mejores.length)
    ];
}

function actualizarQ(
    tabla,
    estado,
    accion,
    recompensa,
    siguienteEstado,
    terminal,
    pasos
) {
    const valores = valoresQ(tabla, estado);

    const futuro = terminal
        ? 0
        : Math.max(
            ...valoresQ(tabla, siguienteEstado)
        );

    const objetivo =
        recompensa +
        Math.pow(CFG.gamma, pasos) * futuro;

    valores[accion] +=
        CFG.alfa * (objetivo - valores[accion]);
}

// No es una IA que aprenda.
// Es un controlador que simula limitaciones humanas.
class JugadorHumanoSimulado {
    constructor(nivel) {
        const perfiles = {
            principiante: {
                reaccion: 300,
                precision: 90,
                margen: 22,
                probabilidadError: 0.18,
                duracionError: 350,
                anticipacion: 0
            },

            intermedio: {
                reaccion: 190,
                precision: 42,
                margen: 13,
                probabilidadError: 0.07,
                duracionError: 220,
                anticipacion: 0.35
            },

            experimentado: {
                reaccion: 105,
                precision: 18,
                margen: 8,
                probabilidadError: 0.025,
                duracionError: 140,
                anticipacion: 0.75
            }
        };

        this.config = perfiles[nivel];

        if (!this.config) {
            throw new Error(
                `Perfil humano desconocido: ${nivel}`
            );
        }

        this.tiempoDecision = Infinity;
        this.tiempoError = 0;
        this.objetivo = 300;
    }

    decidir(o, deltaMs) {
        this.tiempoDecision += deltaMs;

        if (this.tiempoError > 0) {
            this.tiempoError -= deltaMs;
            return 0;
        }

        if (
            this.tiempoDecision >=
            this.config.reaccion
        ) {
            this.tiempoDecision = 0;

            // El jugador reacciona principalmente
            // a la posición visible de la pelota.
            let objetivo = 300;

            if (o.velocidadX < 0) {
                const actual = o.pelotaY;
                const previsto = predecir(o, 60);

                // Mezcla entre seguimiento visual
                // y anticipación de rebotes.
                objetivo =
                    actual * (1 - this.config.anticipacion) +
                    previsto * this.config.anticipacion;
            }

            // Error de estimación.
            objetivo +=
                (Math.random() * 2 - 1) *
                this.config.precision;

            this.objetivo = limitar(
                objetivo, 50, 550
            );

            // Despiste ocasional: el jugador
            // deja de mover la pala brevemente.
            if (
                Math.random() <
                this.config.probabilidadError
            ) {
                this.tiempoError =
                    this.config.duracionError;

                return 0;
            }
        }

        // Comprobación cada fotograma:
        // evita seguir avanzando tras llegar
        // a la posición deseada.
        const diferencia =
            this.objetivo - o.pala1Y;

        if (
            Math.abs(diferencia) <=
            this.config.margen
        ) {
            return 0;
        }

        return Math.sign(diferencia);
    }
}

function jugar(
    tabla,
    candidato,
    {
        entrenar = false,
        nivel = 'intermedio',
        portales = true,
        epsilon = 0
    } = {}
) {
    const entorno = new PongEnvironment({
        portales
    });

    const humano =
        new JugadorHumanoSimulado(nivel);

    let tiempoDecisionIA = Infinity;
    let accionIA = 0;
    let indiceAccion = 1;

    let estadoAnterior = null;
    let recompensaAcumulada = 0;
    let pasos = 0;

    let golpesIA = 0;
    let golpesHumano = 0;
    let portalesActivados = 0;

    for (
        let frame = 0;
        frame < CFG.maxFotogramas;
        frame++
    ) {
        const observacion = entorno.observar();

        tiempoDecisionIA += DT;

        if (
            tiempoDecisionIA >=
            candidato.reaccionMs
        ) {
            const estado =
                obtenerEstado(observacion);

            if (
                entrenar &&
                estadoAnterior !== null
            ) {
                actualizarQ(
                    tabla,
                    estadoAnterior,
                    indiceAccion,
                    recompensaAcumulada,
                    estado,
                    false,
                    pasos
                );
            }

            estadoAnterior = estado;

            indiceAccion = elegirAccion(
                tabla, estado, epsilon
            );

            accionIA = ACCIONES[indiceAccion];

            tiempoDecisionIA = 0;
            recompensaAcumulada = 0;
            pasos = 0;
        }

        const accionHumano =
            humano.decidir(observacion, DT);

        const resultado = entorno.step(
            accionHumano,
            accionIA,
            DT,
            candidato.velocidad,
            300
        );

        pasos++;

        switch (resultado.evento) {
            case 'golpe2':
                golpesIA++;
                recompensaAcumulada +=
                    CFG.recompensaGolpe;
                break;

            case 'golpe1':
                golpesHumano++;
                break;

            case 'punto2':
                recompensaAcumulada +=
                    CFG.recompensaPunto;
                break;

            case 'punto1':
                recompensaAcumulada +=
                    CFG.penalizacionPunto;
                break;

            case 'portal':
                portalesActivados++;
                break;
        }

        if (resultado.terminado) {
            if (
                entrenar &&
                estadoAnterior !== null
            ) {
                actualizarQ(
                    tabla,
                    estadoAnterior,
                    indiceAccion,
                    recompensaAcumulada,
                    obtenerEstado(
                        resultado.observacion
                    ),
                    true,
                    pasos
                );
            }

            return {
                completa: true,
                ganador: resultado.ganador,
                puntosIA: entorno.puntos2,
                puntosHumano: entorno.puntos1,
                golpesIA,
                golpesHumano,
                portalesActivados,
                fotogramas: frame + 1
            };
        }
    }

    if (
        entrenar &&
        estadoAnterior !== null
    ) {
        actualizarQ(
            tabla,
            estadoAnterior,
            indiceAccion,
            recompensaAcumulada,
            obtenerEstado(entorno.observar()),
            false,
            pasos
        );
    }

    return {
        completa: false,
        ganador: null,
        puntosIA: entorno.puntos2,
        puntosHumano: entorno.puntos1,
        golpesIA,
        golpesHumano,
        portalesActivados,
        fotogramas: CFG.maxFotogramas
    };
}

function evaluar(tabla, candidato) {
    const resultados = [];

    const niveles = [
        'principiante',
        'intermedio',
        'experimentado'
    ];

    for (const nivel of niveles) {
        for (const portales of [false, true]) {
            let victorias = 0;
            let derrotas = 0;
            let incompletas = 0;

            let puntosIA = 0;
            let puntosHumano = 0;

            let golpesIA = 0;
            let golpesHumano = 0;
            let portalesActivados = 0;

            for (
                let i = 0;
                i < CFG.partidasEvaluacion;
                i++
            ) {
                const resultado = jugar(
                    tabla,
                    candidato,
                    { nivel, portales }
                );

                puntosIA += resultado.puntosIA;
                puntosHumano +=
                    resultado.puntosHumano;

                golpesIA += resultado.golpesIA;
                golpesHumano +=
                    resultado.golpesHumano;

                portalesActivados +=
                    resultado.portalesActivados;

                if (!resultado.completa) {
                    incompletas++;
                } else if (
                    resultado.ganador === 2
                ) {
                    victorias++;
                } else {
                    derrotas++;
                }
            }

            const completas =
                victorias + derrotas;

            const totalPuntos =
                puntosIA + puntosHumano;

            resultados.push({
                nivel,
                portales,
                victorias,
                derrotas,
                incompletas,
                puntosIA,
                puntosHumano,
                golpesIA,
                golpesHumano,
                portalesActivados,

                porcentajeVictorias:
                    completas > 0
                        ? victorias / completas
                        : null,

                porcentajePuntos:
                    totalPuntos > 0
                        ? puntosIA / totalPuntos
                        : null
            });
        }
    }

    return resultados;
}

function evaluarEquilibrio(resultados) {
    const referencia = resultados.find(
        r =>
            r.nivel === 'intermedio' &&
            r.portales === true
    );

    const completas =
        referencia.victorias +
        referencia.derrotas;

    const minimoCompletas = Math.ceil(
        CFG.partidasEvaluacion * 0.75
    );

    const suficientesPartidas =
        completas >= minimoCompletas;

    const suficientesPuntos =
        referencia.puntosIA +
        referencia.puntosHumano >= 100;

    const puntosEquilibrados =
        referencia.porcentajePuntos !== null &&
        referencia.porcentajePuntos >= 0.20 &&
        referencia.porcentajePuntos <= 0.50;

    const victoriasEquilibradas =
        referencia.porcentajeVictorias !== null &&
        referencia.porcentajeVictorias >= 0.20 &&
        referencia.porcentajeVictorias <= 0.40;

    const validado =
        suficientesPartidas &&
        suficientesPuntos &&
        puntosEquilibrados &&
        victoriasEquilibradas;

    // Los puntos sirven para ordenar candidatos
    // cuando no hay suficientes partidas completas.
    // No sirven por sí solos para validar equilibrio.
    const desviacionPuntos =
        referencia.porcentajePuntos === null
            ? Infinity
            : Math.abs(
                referencia.porcentajePuntos - 0.35
            );

    const desviacionVictorias =
        referencia.porcentajeVictorias === null
            ? 0.5
            : Math.abs(
                referencia.porcentajeVictorias - 0.30
            );

    const penalizacionIncompletas =
        referencia.incompletas /
        CFG.partidasEvaluacion;

    const puntuacion =
        desviacionPuntos +
        desviacionVictorias +
        penalizacionIncompletas;

    return {
        validado,
        suficientesPartidas,
        suficientesPuntos,
        puntosEquilibrados,
        victoriasEquilibradas,
        puntuacion,
        referencia
    };
}

function porcentaje(valor) {
    if (valor === null) return 'N/D';

    return (valor * 100).toFixed(1) + '%';
}

console.log(
    '\nRIFT PONG V4.3 - ENTRENAMIENTO Q-LEARNING'
);

console.log(
    'IA: pala derecha | Humano simulado: pala izquierda'
);

console.log(
    'Dificultad: FIJA'
);

const candidatosEntrenados = [];

for (const candidato of CFG.candidatos) {
    console.log(
        `\nENTRENANDO: ${candidato.nombre}`
    );

    console.log(
        `Velocidad: ${candidato.velocidad} px/s`
    );

    console.log(
        `Reacción: ${candidato.reaccionMs} ms`
    );

    const tabla = {};

    for (
        let episodio = 0;
        episodio < CFG.episodiosPorCandidato;
        episodio++
    ) {
        const progreso =
            episodio /
            Math.max(
                1,
                CFG.episodiosPorCandidato - 1
            );

        const epsilon =
            CFG.epsilonInicial *
            Math.pow(
                CFG.epsilonFinal /
                CFG.epsilonInicial,
                progreso
            );

        const niveles = [
            'principiante',
            'intermedio',
            'experimentado'
        ];

        const nivel =
            niveles[episodio % niveles.length];

        const portales =
            episodio % 4 !== 0;

        jugar(tabla, candidato, {
            entrenar: true,
            nivel,
            portales,
            epsilon
        });

        if ((episodio + 1) % 100 === 0) {
            console.log(
                `Episodio ${episodio + 1}` +
                `/${CFG.episodiosPorCandidato}` +
                ` | Estados: ${
                    Object.keys(tabla).length
                }` +
                ` | Exploración: ${
                    (epsilon * 100).toFixed(1)
                }%`
            );
        }
    }

    console.log(
        `\nEVALUACIÓN: ${candidato.nombre}`
    );

    const resultados =
        evaluar(tabla, candidato);

    for (const r of resultados) {
        console.log(
            `\n${r.nivel} | ` +
            `${r.portales ? 'Con portales' : 'Sin portales'}`
        );

        console.log(
            `Victorias IA: ${r.victorias}` +
            ` | Derrotas IA: ${r.derrotas}` +
            ` | Incompletas: ${r.incompletas}`
        );

        console.log(
            `Puntos IA: ${r.puntosIA}` +
            ` | Puntos humano: ${r.puntosHumano}`
        );

        console.log(
            `Victorias: ${
                porcentaje(r.porcentajeVictorias)
            }` +
            ` | Puntos: ${
                porcentaje(r.porcentajePuntos)
            }`
        );

        console.log(
            `Golpes IA: ${r.golpesIA}` +
            ` | Golpes humano: ${r.golpesHumano}` +
            ` | Portales: ${r.portalesActivados}`
        );
    }

    const equilibrio =
        evaluarEquilibrio(resultados);

    console.log(
        `\nEquilibrio validado: ${
            equilibrio.validado ? 'SÍ' : 'NO'
        }`
    );

    candidatosEntrenados.push({
        candidato,
        tabla,
        resultados,
        equilibrio
    });
}

// Los modelos validados tienen prioridad.
// Si ninguno está validado, guardamos el más
// prometedor, pero marcado como NO VALIDADO.
candidatosEntrenados.sort((a, b) => {
    if (
        a.equilibrio.validado !==
        b.equilibrio.validado
    ) {
        return a.equilibrio.validado ? -1 : 1;
    }

    return (
        a.equilibrio.puntuacion -
        b.equilibrio.puntuacion
    );
});

const seleccionado =
    candidatosEntrenados[0];

const modelo = {
    version: '4.3',
    algoritmo: 'Q-learning',
    dificultad: 'fija',

    acciones: ACCIONES,

    velocidadIA:
        seleccionado.candidato.velocidad,

    intervaloDecisionIA:
        seleccionado.candidato.reaccionMs,

    tabla: seleccionado.tabla,

    evaluacion: seleccionado.resultados,

    equilibrioValidado:
        seleccionado.equilibrio.validado,
    objetivoVictorias: 0.30,

    criterioSeleccion:
        'Objetivo 30% victorias frente a humano simulado intermedio con portales',

    configuracionEntrenamiento: CFG
};

fs.writeFileSync(
    new URL('./RiftPongAI_v4_3.json', import.meta.url),
    JSON.stringify(modelo, null, 2)
);

console.log(
    '\n========================================'
);

console.log('RESULTADO FINAL V4.3');

console.log(
    `Candidato seleccionado: ${
        seleccionado.candidato.nombre
    }`
);

console.log(
    `Velocidad: ${modelo.velocidadIA} px/s`
);

console.log(
    `Reacción: ${
        modelo.intervaloDecisionIA
    } ms`
);

console.log(
    `Equilibrio validado: ${
        modelo.equilibrioValidado ? 'SÍ' : 'NO'
    }`
);

if (!modelo.equilibrioValidado) {
    console.log(
        'ADVERTENCIA: el candidato guardado ' +
        'NO ha demostrado equilibrio suficiente.'
    );
}

console.log(
    'Modelo guardado: RiftPongAI_v4_3.json'
);