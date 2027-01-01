[English](CHANGELOG.md) | **Español**

# Historial de cambios

Las fases documentan la evolución del proyecto; las versiones identifican hitos disponibles para validación.

### Fases 1–4 — Prototipo y migración

- Implementación inicial con Phaser; evolución de física, colisiones, portales, IA y presentación visual.
- Migración progresiva a JavaScript y Canvas 2D nativo, con gestión propia de escenas, entrada y renderizado.
- Estética retrowave espacial, coherencia entre pantallas, contornos semánticos de botones y renderizado adaptado a la densidad de la pantalla.

### Fases 5–6 — Sonido y configuración

- Efectos sintetizados para interacción, rebotes, puntos, portales y resultados, sin música de fondo.
- Configuración de volumen, silencio y preferencias persistentes en el navegador. Volumen inicial del 50 %.

### Fases 7–8 — Arquitectura cliente-servidor y multijugador

- Backend Node.js/Express, API REST para sesiones y salas y WebSockets para sincronización y mensajería en tiempo real.
- Salas independientes de dos plazas, alias, códigos y enlaces de invitación que se copian al portapapeles.
- Simulación autoritativa del servidor, física compartida, interpolación y predicción de la pala local.
- Pausa sincronizada, pantallas individuales de victoria y derrota, revancha por consentimiento de ambos participantes.
- Credenciales de sesión, recuperación tras recarga o desconexión, heartbeat y cierre de salas; abandonar como anfitrión invalida la sala.
- Chat opcional en sala de espera y partida, ocultable desde configuración.
- **8.9:** pruebas de concurrencia, aislamiento de salas, limpieza de conexiones y validación de carga con 50 salas / 100 clientes.

### Fase 9 — Calidad

- **9.1 — Internacionalización:** interfaz ES/EN, elección inicial según navegador y preferencia guardada.
- **9.2 — Accesibilidad y usabilidad:** navegación por teclado, WASD y flechas, reasignación con detección de conflictos, campos de alias unificados, lectura por voz integrada, paletas alternativas, alto contraste, ampliación de texto, reducción de movimiento, avisos visuales y orientación sonora experimental.
- **9.3 — Seguridad:** validación de REST y WebSocket, autorización de acciones, límites, políticas de origen, CSP, tratamiento seguro del chat y revisión de dependencias.
- **9.4 — Pruebas técnicas:** corrección del foco amarillo al pulsar con ratón fuera de los botones; se conserva el indicador para navegación por teclado. Validación local de compilación y regresiones.

### Fase 10 — Despliegue y validación

- Repositorio depurado de archivos generados y dependencias instaladas; Node.js 24 fijado, GitHub Actions configurado, metadatos actualizados y documentación bilingüe inicial.
- Función Node.js para REST/WebSocket en Vercel, estado compartido en Redis, actualización atómica de salas, recuperación de conexión y pruebas multiinstancia.
- **10.1:** aplicación desplegada en [Vercel](https://rift-pong.vercel.app/); comprobación inicial de funcionamiento.
- Corrección global del foco: el Canvas no muestra un marco amarillo exterior, tampoco al reconectar. Indicador compacto al entrar con Tab y foco visible en controles.
- **10.2–10.4:** quedan pendientes pruebas ampliadas desde distintas redes, evaluación con usuarios reales y correcciones derivadas.

### Fase 11 — Documentación y publicación del repositorio

- README bilingüe con acceso directo a la aplicación, arquitectura, decisiones técnicas, funcionalidades y evolución por fases.
- Guías de despliegue, seguridad y accesibilidad; documentación viva mantenida junto al código. El repositorio se publicó inicialmente sin una release formal.

### Mantenimiento — 01/01/2027

- Incorporación de Object Pool a las partículas y la estela de la pelota en local y online, con reserva libre limitada y pruebas de reutilización y limpieza. Se mantiene la presentación visual y no se modifica la lógica de partida.
- Documentación bilingüe de los patrones de diseño y programación presentes en el código.

### v0.9.0-beta.1 — Beta pública

- Primera pre-release prevista en GitHub para ampliar la validación de la aplicación desplegada.
- Incluye modos local y online, salas privadas de dos jugadores, invitaciones, chat en tiempo real, reconexión, accesibilidad, interfaz bilingüe y arquitectura nativa Canvas 2D y Node.js.
- Incluye Object Pool, Game Loop y los demás patrones de programación documentados. Object Pool también ha superado la comprobación funcional manual.
- La versión estable 1.0 queda pendiente de pruebas ampliadas desde distintas redes, evaluación con usuarios reales y correcciones derivadas.

### Validación

Validación local del 29/12/2026: 132 pruebas superadas y ninguna fallida; una prueba opcional con Redis real omitida. Compilación correcta y auditoría de dependencias de la fase 10.1 sin vulnerabilidades detectadas. Las seis pruebas de concurrencia con 50 salas y 100 clientes se superaron en local. Chromium comprobó desconexión y recuperación de ambos jugadores con el servidor local.

Validación local del 01/01/2027: 139 pruebas superadas, ninguna fallida; una prueba opcional omitida y compilación correcta tras incorporar Object Pool.

El despliegue público cuenta con una comprobación funcional inicial. La evaluación ampliada en producción y con usuarios seguirá documentándose.
