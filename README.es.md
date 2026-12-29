[English](README.md) | **Español**

# Rift Pong

## Estado del proyecto

🚧 **Rift Pong v1.0.0 — En desarrollo (fase 10)**

La aplicación y la adaptación del backend a Vercel están implementadas. La validación del despliegue con Redis real, las pruebas desde distintas redes y la evaluación con usuarios reales siguen pendientes. Todavía no hay una release estable ni una demostración pública verificada.

## Descripción

Aplicación web full-stack multijugador en tiempo real para navegadores de escritorio, inspirada en la mecánica de Pong y ampliada con portales que alteran la trayectoria de la pelota. Incluye partidas individuales contra una IA, partidas locales para dos personas y partidas online en salas independientes.

Proyecto de portfolio de ingeniería de software: el objetivo es aplicar arquitectura cliente-servidor, APIs REST, WebSockets, sincronización de estado, concurrencia, seguridad, accesibilidad e internacionalización en una aplicación interactiva.

## Funcionalidades

- Modo local individual (IA v4.3 basada en una tabla de decisiones) y de dos jugadores en el mismo ordenador, sin necesidad de conexión al backend.
- Salas online de dos plazas con alias, código de seis caracteres y enlace de invitación copiable; varias salas pueden coexistir sin enfrentamientos entre ellas.
- Inicio de partida por el anfitrión, sincronización de palas, pelota, portales y marcador, pausa compartida, resultados personalizados y revancha por aceptación de ambas personas.
- Reconexión con recuperación de la sesión dentro de un margen temporal. La salida voluntaria del anfitrión cierra la sala.
- Chat opcional en el lateral derecho de la sala de espera y de la partida; sin cuentas, ranking, torneos ni historial permanente de chat.
- Interfaz en español e inglés: el español se selecciona si es el idioma del navegador y el inglés en los demás casos, salvo preferencia guardada.
- Efectos sonoros sintetizados con Web Audio API, sin música de fondo; volumen inicial del 50 %, silencio y preferencias guardadas.
- Navegación con teclado, reasignación de controles, narración integrada y opciones de accesibilidad.

## Arquitectura

El frontend utiliza JavaScript, HTML, CSS, Canvas 2D y Webpack, sin depender de un motor de videojuegos. El backend utiliza Node.js, Express y la biblioteca `ws`. La API REST gestiona las salas y las sesiones; WebSocket transmite los eventos y el estado en tiempo real mediante mensajes JSON de aplicación.

| Directorio | Responsabilidad |
|---|---|
| `client/public` | HTML, estilos y contenedores de interfaz |
| `client/src` | Escenas, renderizado, entrada, red, sonido, configuración, accesibilidad e idiomas |
| `server/routes` | Rutas REST |
| `server/services` | Salas, conexiones, partidas y chat |
| `server/distributed`, `api` | Estado compartido Redis y función de Vercel |
| `server/security` | Validación, autorización, límites y políticas de origen |
| `shared` | Física de pelota y portales, reglas de alias y chat |
| `client/tests` y `server/tests` | Pruebas automatizadas |

En online, el servidor calcula la física y los resultados con una simulación de 60 pasos por segundo; el cliente envía entradas de movimiento y no decide la puntuación. El cliente interpola estados recibidos y predice el movimiento de su pala para reducir tirones y latencia perceptible. En desarrollo, las salas, sesiones y el historial temporal viven en memoria mediante estructuras `Map`. En Vercel, Redis (Upstash) comparte el estado de cada sala, sesiones, partida e historial temporal entre instancias; los sockets activos permanecen en la instancia que aceptó cada conexión.

El despliegue utiliza una función Node.js en Vercel con REST y WebSocket en el mismo origen, Redis con operaciones atómicas y publicación/suscripción, y recuperación de sesión para conexiones de vida limitada. La simulación tiene un objetivo de 60 pasos/s y se agrupan actualizaciones para emitir aproximadamente 30 instantáneas/s en producción según latencia y carga. El límite inicial es de diez salas online simultáneas, configurable en el backend; no constituye una garantía de capacidad. Consulta [despliegue](DESPLIEGUE.md).

## API REST

| Método | Ruta | Función |
|---|---|---|
| GET | `/api/health` | Estado del backend |
| POST | `/api/rooms` | Crear sala y reservar plaza del anfitrión |
| GET | `/api/rooms/:code` | Consultar el estado público de una sala |
| POST | `/api/rooms/:code/join` | Reservar la segunda plaza |
| DELETE | `/api/rooms/:code/session` | Abandonar una sala con la credencial de sesión |

Ejemplo de cuerpo JSON para crear una sala o entrar en ella:

```json
{"name":"Jugador 1"}
```

La ruta WebSocket es `/rift-ws`. La vinculación de una conexión a una plaza requiere la credencial de sesión emitida por REST. Los mensajes de aplicación cubren vinculación, estado de sala, entradas, pausa, revancha, chat y comprobación de conexión. El código de invitación identifica la sala, pero no sustituye la credencial de sesión.

## Diseño e interfaz

Estética retrowave espacial, con fondo oscuro, líneas de perspectiva, neón y contornos de botones. El cian y el rosa rojizo identifican a los jugadores y dan color al título, mientras que los controles emplean una convención independiente:

| Color | Uso habitual |
|---|---|
| Cian `#00E5FF` | Jugador 1 |
| Rosa rojizo `#FF4F91` | Jugador 2 |
| Verde `#66E8A5` | Acciones de inicio, confirmación y continuación |
| Morado `#C86BFF` | Alternativas de navegación o modalidad, reinicio local y selección de idioma |
| Azul acero `#8FAEFF` | Pausa, configuración y estados neutros |
| Ámbar `#FFB454` | Volver, abandonar o salir |
| Amarillo `#FFE066` | Foco de teclado y determinados avisos |

El color no es el único identificador: los botones tienen texto, los jugadores mantienen nombres y marcas diferenciadas y se ofrecen paletas alternativas. Se mantiene una interfaz coherente entre el inicio, la partida y los resultados. El alcance se limita deliberadamente a ordenadores; no se ha diseñado para móviles.

## Accesibilidad y usabilidad

| Modo | Subir | Bajar | Pausa |
|---|---|---|---|
| Individual | W / ↑ | S / ↓ | Esc / Enter |
| Local, jugador 1 | W | S | Esc |
| Local, jugador 2 | ↑ | ↓ | Enter |
| Online, cada jugador | W / ↑ | S / ↓ | Esc / Enter |

En los menús, Tab y Mayús+Tab, W/S o las flechas verticales recorren controles; A/D y las flechas horizontales ajustan valores. Enter y Espacio activan botones. F2 activa o desactiva la lectura por voz. Los campos de texto mantienen la escritura nativa.

Se ofrecen controles personalizables con detección de conflictos, ratón opcional, paletas para distintas percepciones del color, alto contraste, tamaño de texto, reducción de movimiento, avisos visuales y orientación sonora experimental. La narración se implementa mediante Web Speech API y depende de las voces disponibles en el navegador; complementa las tecnologías de asistencia externas.

No se afirma conformidad WCAG ni que la partida pueda jugarse plenamente sin visión. Consulta [accesibilidad y usabilidad](ACCESIBILIDAD.md) para conocer las opciones, limitaciones y pruebas pendientes.

## Ejecución local

Entorno validado: Node.js 24 y npm. Desde la raíz del repositorio, en PowerShell:

```powershell
npm ci
npm run server
```

En otra terminal, desde la raíz:

```powershell
npm run dev
```

Frontend: http://localhost:3000. Backend: http://localhost:3001. Webpack redirige las peticiones de API y WebSocket al backend local. Para probar online, abrir dos pestañas o navegadores y utilizar una misma sala.

### Pruebas y compilación

```powershell
npm test
npm run test:load
npm run test:security
npm run test:distributed
npm audit
npm run build
```

Prueba ampliada de concurrencia (50 salas):

```powershell
$env:RIFT_LOAD_ROOMS = "50"
npm run test:load
Remove-Item Env:RIFT_LOAD_ROOMS
```

La compilación de producción se genera en `dist`. GitHub Actions está configurado para instalar dependencias, ejecutar las pruebas y compilar en cada push y pull request.

## Fases de desarrollo

| Fase | Enfoque | Estado |
|---|---|---|
| 1–4 | Prototipo inicial en Phaser, física, evolución de IA, diseño visual y migración progresiva a Canvas 2D nativo | Completada |
| 5 | Efectos sonoros sintetizados y coherencia audiovisual | Completada |
| 6 | Configuración, volumen y preferencias persistentes en el cliente | Completada |
| 7 | Separación cliente-servidor y base de API REST y WebSockets | Completada |
| 8 | Salas, invitaciones, sincronización, pausa, revancha, chat, reconexión y pruebas de concurrencia (8.9) | Completada en local |
| 9 | Internacionalización (9.1), accesibilidad y usabilidad (9.2), seguridad (9.3), pruebas técnicas y correcciones (9.4) | Implementada y validada en local |
| 10 | Despliegue público (10.1), distintas redes (10.2), usuarios reales (10.3) y correcciones (10.4) | En curso |
| 11 | Documentación técnica definitiva y primera release | Pendiente |

Las primeras cuatro fases se agrupan como etapa histórica, sin asignar nombres retrospectivos a cada subfase. Se descartó mantener Phaser para reducir el acoplamiento a un motor y trabajar directamente con tecnologías web. La comunicación cliente-servidor utiliza una API REST para gestionar salas y sesiones, y WebSockets con mensajes JSON para sincronizar estados y transmitir mensajes en tiempo real.

## Validación y trabajo pendiente

Resultados locales del 29/12/2026: 131 pruebas automatizadas superadas, una prueba de integración con Redis real omitida por falta de un servicio de prueba, compilación de producción correcta y cero vulnerabilidades detectadas por `npm audit`. Las pruebas de carga con 50 salas y 100 clientes han superado los seis casos de concurrencia. Estos resultados no constituyen una garantía de capacidad de producción, seguridad absoluta o conformidad de accesibilidad.

Pendientes: verificación del despliegue en Vercel y de Redis real, HTTPS/WSS, pruebas desde redes independientes, evaluación con usuarios reales —incluidas distintas necesidades de accesibilidad—, correcciones y documentación definitiva. No se amplía el alcance a móviles, torneos ni cuentas de usuario.

## Licencia y documentación

Todos los derechos reservados. Consulta [LICENSE](LICENSE), [historial de cambios](CHANGELOG.es.md), [accesibilidad](ACCESIBILIDAD.md) y [seguridad](SEGURIDAD.md). Los componentes de terceros conservan sus licencias.
