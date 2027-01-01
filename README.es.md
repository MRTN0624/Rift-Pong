[English](README.md) | **Español**

# Rift Pong

**Aplicación web full-stack multijugador en tiempo real.**

[**Abrir Rift Pong**](https://rift-pong.vercel.app/) · Solo para navegadores de ordenador

> v0.9.0-beta.1 · Beta pública · Desplegado en Vercel · Validación con usuarios en preparación

## Descripción

Rift Pong es una aplicación web interactiva basada en la mecánica de Pong y ampliada con portales que alteran la trayectoria de la pelota. Incluye partidas individuales contra una IA, partidas locales para dos personas y partidas online en salas privadas e independientes.

El proyecto forma parte de mi portfolio de desarrollo de software. Su propósito es aplicar arquitectura cliente-servidor, APIs REST, WebSockets, concurrencia, sincronización de estado, seguridad, accesibilidad e internacionalización en un sistema desplegado y accesible desde la web.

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

### Arquitectura online

```mermaid
flowchart LR
    A["Navegador · Jugador 1"] <-->|"HTTPS / WSS"| V["Vercel · mismo dominio"]
    B["Navegador · Jugador 2"] <-->|"HTTPS / WSS"| V
    V --> F["Frontend estático · Webpack"]
    V <--> I1["Función Node.js · instancia A"]
    V <--> I2["Función Node.js · instancia B"]
    I1 <-->|"Estado atómico / Pub-Sub"| R[("Upstash Redis")]
    I2 <-->|"Estado atómico / Pub-Sub"| R
```

El diagrama representa la separación lógica: Vercel puede atender a ambos usuarios en una misma instancia o en distintas. Cada socket se mantiene en su instancia y Redis coordina el estado compartido. El modo local se ejecuta en el navegador sin depender de Redis ni de la API.

### Estructura del repositorio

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

### Decisiones de ingeniería

| Decisión | Motivo |
|---|---|
| JavaScript y Canvas 2D nativo | Control directo del renderizado, entrada y escenas; menor acoplamiento a un motor. |
| REST + WebSocket | Separar las operaciones de gestión de salas de la comunicación bidireccional continua. |
| Servidor autoritativo | Validar entradas y calcular un estado de partida común; el cliente no decide los resultados. |
| Estado Redis con operaciones atómicas | Coordinar instancias de Vercel y evitar que dos peticiones ocupen una misma plaza. |
| Salas privadas de dos jugadores | Reducir complejidad funcional sin renunciar a concurrencia entre salas independientes. |
| Recuperación de sesión | Permitir que la recarga o una interrupción temporal no obliguen a crear una sala nueva. |
| Sin cuentas ni rankings | Mantener el foco en la comunicación en tiempo real y evitar almacenar datos innecesarios. |
| Alcance de escritorio | Priorizar la interacción con teclado y ratón y la coherencia de la interfaz. |

### Patrones de diseño y programación

| Patrón | Uso en el proyecto |
|---|---|
| Observer | Eventos de `LobbyClient`, `LanguageManager` y `RoomService` notifican cambios a las escenas y servicios suscritos. |
| Factory (funciones fábrica) | `SceneManager` registra funciones que construyen escenas bajo demanda; no requiere una jerarquía Factory Method. |
| Composite | Los nodos de `CanvasScene` forman una jerarquía: los contenedores dibujan y gestionan sus hijos mediante la misma interfaz. |
| Template Method | `CanvasScene.frame()` fija el proceso de actualización y dibujado, con comportamiento especializado en las escenas. |
| Facade | `LobbyClient` ofrece una interfaz de alto nivel para las operaciones online y orquesta el cliente REST, WebSocket y la sesión. |
| Object Pool | `ObjectPool` reutiliza los registros de partículas de impactos, puntos y portales, y las muestras de posición de la estela de la pelota; se aplica en local y online. |
| **Game Loop** | Ciclo continuo de actualización y renderizado mediante `requestAnimationFrame` en el cliente; simulación independiente de paso fijo con objetivo de 60 actualizaciones por segundo en el servidor. |
| Dependency Injection | Los clientes y servicios reciben sus dependencias mediante sus constructores o configuración, incluidos los almacenes Redis y en memoria intercambiables para las pruebas. |
| Publish/Subscribe | Redis distribuye los eventos entre instancias del servidor. |

El Object Pool del cliente se utiliza por instancia de escena. La estela reserva 11 registros; la reserva de partículas conserva hasta 128 registros libres y crece bajo demanda si hay más partículas activas. No se descartan efectos por alcanzar ese límite. Los registros se devuelven al finalizar su uso, al limpiar la estela por un cambio de posición discontinuo o al liberar los efectos por movimiento reducido o salida de escena. Se mantienen los colores, las duraciones, las cantidades de partículas y la física. Las pruebas verifican la reutilización y el límite de la reserva; no constituyen una medición de mejora de FPS ni del consumo total de memoria.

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
| 10.1 | Despliegue del frontend y backend en Vercel, con Redis compartido | Desplegado; comprobación inicial realizada |
| 10.2 | Pruebas desde redes independientes y recuperación en condiciones reales | Pendiente de validación ampliada |
| 10.3 | Evaluación de accesibilidad y usabilidad con usuarios reales | Pendiente |
| 10.4 | Correcciones a partir de las observaciones de los usuarios | Pendiente |
| 11 | Documentación técnica bilingüe y publicación del repositorio; mantenimiento continuo | Completada; documentación viva |

Las primeras cuatro fases se agrupan como etapa histórica, sin asignar nombres retrospectivos a cada subfase. Se descartó mantener Phaser para reducir el acoplamiento a un motor y trabajar directamente con tecnologías web. La comunicación cliente-servidor utiliza una API REST para gestionar salas y sesiones, y WebSockets con mensajes JSON para sincronizar estados y transmitir mensajes en tiempo real.

## Validación y trabajo pendiente

**Despliegue y versión:** la aplicación está accesible en Vercel y se ha realizado una comprobación inicial de funcionamiento. La versión `v0.9.0-beta.1` es la primera pre-release pública prevista para ampliar la validación, no una versión 1.0 estable.

**Resultados locales del 29/12/2026:**

| Comprobación | Resultado |
|---|---|
| Pruebas automatizadas | 132 superadas, 0 fallidas; 1 prueba opcional con Redis real omitida |
| Compilación de producción | Correcta |
| Auditoría de dependencias de la fase 10.1 | 0 vulnerabilidades detectadas por `npm audit` |
| Concurrencia local | 50 salas, 100 clientes y 500 pings, con seis casos de prueba superados |
| Navegador | Chromium: navegación, pausa, partida online local, chat y recuperación de conexión |

**Validación del 01/01/2027 (Object Pool):** 139 pruebas superadas, ninguna fallida y una prueba opcional con Redis real omitida. Compilación correcta. La comprobación manual confirmó el funcionamiento de Object Pool en la aplicación. Se añadieron siete pruebas: cuatro del pool y tres de integración de las escenas. En 1.000 actualizaciones de la estela se reutilizan 11 registros; no se ha medido todavía la mejora de FPS en un navegador.

La prueba automatizada con Redis real requiere un servicio de pruebas independiente; no se ejecutó contra la base de producción. Las cifras de concurrencia corresponden al servidor local y no constituyen una garantía de capacidad de Vercel o Upstash.

Quedan por ampliar las pruebas desde distintas redes, medir la latencia y el consumo de recursos en producción, evaluar la accesibilidad con usuarios reales y aplicar las correcciones resultantes. No se afirma una conformidad WCAG ni seguridad absoluta. El desarrollo continuará mediante commits, nuevas versiones preliminares cuando proceda y actualizaciones de esta documentación. La versión estable 1.0 llegará tras la validación y las correcciones necesarias.

## Documentación

| Documento | Contenido |
|---|---|
| [Historial de desarrollo](CHANGELOG.es.md) | Evolución del proyecto por fases |
| [Despliegue](DESPLIEGUE.md) | Vercel, Redis, configuración y validación |
| [Seguridad](SEGURIDAD.md) | Validaciones, credenciales, límites y pruebas |
| [Accesibilidad y usabilidad](ACCESIBILIDAD.md) | Controles, opciones, limitaciones y evaluación |

## Licencia

Todos los derechos reservados. Consulta [LICENSE](LICENSE). Los componentes de terceros conservan sus licencias.
