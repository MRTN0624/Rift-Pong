[English](SECURITY.md) | **Español**

# Rift Pong · Fase 9.3 — Seguridad

## Alcance

Aplicación de escritorio web, sin cuentas, con salas privadas por invitación de dos personas. El código de seis caracteres es un **identificador compartible**, no una credencial de autenticación. Quien conozca el código puede consultar la información pública de la sala (estado y alias) y solicitar la plaza libre. No publicar datos personales como alias.

### Controles existentes que se conservaron

- Credenciales de sesión aleatorias de 256 bits, almacenadas como hash SHA-256 en el estado privado del servidor (memoria local o Redis), comparadas mediante `timingSafeEqual`. El cliente conserva la credencial en `sessionStorage` para recuperar la sesión; no se añade a enlaces ni a URLs.
- Vinculación de WebSocket a una sesión y plaza; comprobación de pertenencia y conexión vigente para cada acción de partida o chat. Solo el anfitrión inicia una partida. La salida del anfitrión invalida la sala y sus credenciales. El invitado nunca hereda su plaza.
- Física, puntuación, ganadores y velocidad de palas calculados en el servidor. Las entradas del navegador contienen únicamente dirección, identificador y, cuando procede, revisión de pausa; el servidor no acepta puntuaciones del cliente.
- Alias validados; chat mostrado como texto (`textContent`) y no como HTML. Chat temporal por sala: hasta 50 mensajes y 5 envíos por jugador cada 10 segundos; se elimina al cambiar de invitado/cerrar sala.
- Heartbeat, plazo de vinculación, expiración de reservas y salas, reconexión y expulsión de conexiones reemplazadas. Máximo de 2 jugadores por sala.

### Cambios de 9.3

1. **API REST:** límite de cuerpo JSON de 4 KiB, rechazo de cuerpos JSON comprimidos, métodos permitidos, cabeceras restrictivas, sin caché de respuestas, sin detalles internos de excepciones. Timeout de recepción de cabeceras y petición en Node (10 y 15 segundos respectivamente; no son límites de procesamiento de una respuesta); máximo de 8 KiB para cabeceras HTTP. No se siguen redirecciones en las solicitudes de la API del cliente ni se envían cookies.
2. **Orígenes:** lista exacta de orígenes para REST/CORS y WebSocket. En producción se exigen orígenes HTTPS configurados (sin comodines) y un Origin autorizado para la apertura WebSocket. Los clientes REST no navegadores pueden no enviar Origin: deben superar los mismos límites y autenticación de acciones privadas. CORS no reemplaza la autorización.
3. **WebSocket:** solo acepta `/rift-ws` sin parámetros. Verifica la forma del JSON y los campos exactos antes del despacho. Rechaza tramas binarias, tipos no admitidos y estructuras inesperadas; mantiene errores de partida/chat en su canal correspondiente. Limita la trama de aplicación a 4 KiB, deshabilita la compresión y acota la fragmentación. Cierra conexiones que superan presupuesto de mensajes o envían mensajes malformados reiteradamente. Limita también ping/pong y el búfer de salida. Los errores no reflejan datos no confiables.
4. **Control de abuso:** presupuestos mediante token bucket, memoria acotada, limpieza de entradas inactivas, límite total y por IP de sockets, limitaciones de solicitudes y apertura. No acepta una IP proporcionada por X-Forwarded-For salvo que venga de un proxy confiable explícitamente configurado.
5. **Frontend:** CSP de producción (scripts solo desde el mismo origen, sin eval/inline scripts; estilos inline necesarios para Canvas/HTML), origen del backend fijo en la compilación, cabeceras de seguridad para Vercel. No hay conversión de texto de usuarios a HTML ni enlace externo automático del chat.
6. **Dependencias:** se eliminó html-webpack-plugin, que solo generaba/injectaba un bundle HTML, sustituyéndolo con un plugin pequeño basado en la API de Webpack. La instalación limpia posterior al cambio dio 0 vulnerabilidades en `npm audit` (incluyendo desarrollo). El resultado corresponde a la fecha de comprobación y no garantiza que no aparezcan avisos nuevos.

## Límites iniciales

Los presupuestos son ráfagas máximas que se recargan de forma continua; no son prohibiciones permanentes. Los valores más amplios de desarrollo permiten ejecutar las pruebas de concurrencia local, en las que todos los clientes tienen la misma IP. Los límites de producción deberán ajustarse con las métricas y usuarios reales; varias personas pueden compartir una IP pública.

| Control | Desarrollo/pruebas | Producción |
|---|---:|---:|
| Solicitudes API por IP | 1000/min | 180/min |
| Creaciones de sala por IP | 120/min | 20/min |
| Solicitudes API globales | 5000/s | 1200/s |
| Intentos de upgrade por IP | 500/min | 60/min |
| Intentos de upgrade globales | 600/s | 120/s |
| Sockets simultáneos | 512 | 512 |
| Sockets simultáneos por IP | 256 | 64 |
| Mensajes/tramas ping-pong, sin vincular | 20/s | 20/s |
| Mensajes/tramas ping-pong, vinculados | 240/s | 240/s |

Las acciones normales de partida enviadas por el cliente rondan 20 entradas por segundo, más los cambios de dirección. No se ha reducido la frecuencia de snapshots. Los cupos por IP son medidas contra abuso básico, no una defensa completa contra ataques distribuidos.

## Desarrollo (sin variables nuevas)

En una terminal PowerShell, abierto en la raíz:

```powershell
npm ci
npm audit
npm run test:security
npm test
npm run build
npm run server
```

En otra terminal:

```powershell
npm run dev
```

El cliente sigue usando el proxy de Webpack de puerto 3000 al backend 3001. Se admiten automáticamente orígenes HTTP en puerto 3000 de localhost, loopback e IP privadas IPv4 de LAN. Si se usa otra dirección de desarrollo, configurar su origen exacto en `RIFT_ALLOWED_ORIGINS`. No usar el modo de desarrollo para publicar el servicio.

## Preparación de producción (fase 10)

La función Node.js en Vercel comparte el estado temporal de las salas con Redis. Las actualizaciones atómicas evitan sobrescribir una sesión o plaza concurrente. Las credenciales de Redis (`KV_URL` o `REDIS_URL`) son exclusivamente variables sensibles del backend. Los hashes de sesión permanecen en el estado privado de la sala. El sistema caduca reservas y salas y limita inicialmente a diez salas simultáneas (`RIFT_MAX_ROOMS`); los límites HTTP y de sockets siguen siendo por instancia, no globales entre todas las instancias.

La API y WebSocket comparten el origen público. `RIFT_ALLOWED_ORIGINS` permite especificar orígenes HTTPS exactos sin barra final; por defecto se usan los dominios de sistema Vercel. No configurar `RIFT_API_ORIGIN` para este despliegue. No confiar en cabeceras de proxy sin verificar la infraestructura; la configuración `RIFT_TRUST_PROXY` solo admite IP/CIDR explícitos. Las reglas de protección global de infraestructura y contabilización por IP real están pendientes de validación.

Consulta [despliegue](DESPLIEGUE.md). El despliegue público cuenta con una comprobación funcional inicial. Queda pendiente ampliar la verificación de Redis real, HTTPS/WSS, orígenes, límites, CSP y conexiones desde distintas redes en producción. La validación local no es una auditoría de producción.

## Evidencias de pruebas

- `npm run test:security`: 10 pruebas de seguridad (orígenes, preflight, límites, JSON malformado, tramas, capacidad, suplantaciones y credenciales).
- `npm test`: 132 pruebas superadas; una prueba con Redis real omitida.
- `npm run build`: compilación correcta.
- `npm audit`: 0 avisos tras instalación limpia.
- Carga local con 50 salas y 100 clientes: las 6 pruebas de concurrencia superadas.
- Chromium local con bundle de producción y CSP: creación de sala, conexión WebSocket, chat mostrado literalmente e inicio de partida.

No constituyen una auditoría externa ni una certificación. Quedan fuera del alcance los sistemas de cuentas, moderación global, alta disponibilidad multiinstancia, almacenamiento persistente y protección DDoS a nivel de infraestructura. El README y esta guía se mantienen junto al código y se actualizarán con la evidencia de producción.

## Referencias

- OWASP WebSocket Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html
- Express Production Best Practices: Security: https://expressjs.com/advanced/best-practice-security/
- Express Proxies and client identity: https://expressjs.com/en/security/proxies/
- ws API documentation: https://github.com/websockets/ws/blob/master/doc/ws.md
