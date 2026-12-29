[English](CHANGELOG.md) | **Español**

# Historial de cambios

## Unreleased — v1.0.0

Primera versión pública en preparación. Las fases de desarrollo son hitos internos; no representan releases anteriores.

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

### Fase 10 — Preparación de la publicación

- Repositorio depurado de archivos generados y dependencias instaladas; Node.js 24 fijado, GitHub Actions configurado, metadatos actualizados y documentación bilingüe inicial.
- Función Node.js para REST/WebSocket en Vercel, estado compartido en Redis, actualización atómica de salas, recuperación de conexión y pruebas multiinstancia.
- Pendientes de completar: validación del despliegue con Redis real, pruebas desde distintas redes y evaluación con usuarios reales.

### Validación

El 29/12/2026 se verificaron 125 pruebas automatizadas superadas, instalación limpia y compilación de producción correctas, y cero vulnerabilidades detectadas por `npm audit`. Las seis pruebas de concurrencia con 50 salas y 100 clientes también se superaron en local. La validación en producción y la evaluación de accesibilidad con usuarios siguen pendientes.

La adaptación Vercel añade seis pruebas superadas y una prueba opcional con Redis real pendiente de ejecución (131 superadas en total).
