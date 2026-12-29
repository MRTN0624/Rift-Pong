[English](SECURITY.md) | **Español**

# Rift Pong · Fase 9.3 — Seguridad

## Alcance

Aplicación de escritorio web, sin cuentas, con salas privadas por invitación de dos personas. El código de seis caracteres es un **identificador compartible**, no una credencial de autenticación. Quien conozca el código puede consultar la información pública de la sala (estado y alias) y solicitar la plaza libre. No publicar datos personales como alias.

### Controles existentes que se conservaron

- Credenciales de sesión aleatorias de 256 bits, almacenadas como hash SHA-256 en memoria del servidor, comparadas mediante `timingSafeEqual`. El cliente conserva la credencial en `sessionStorage` para recuperar la sesión; no se añade a enlaces ni a URLs.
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

El objetivo de despliegue es alojar frontend y backend en Vercel. La implementación actual del servidor HTTP/WebSocket mantiene el estado en memoria de proceso y la simulación mediante un temporizador; la adaptación al ciclo de vida de Vercel, el estado compartido entre instancias y la recuperación de conexiones siguen pendientes. Los ejemplos siguientes documentan la configuración del servidor Node actual; son dominios ficticios, no endpoints ni configuración Vercel ya validados.

Variables del backend:

```powershell
$env:NODE_ENV = "production"
$env:RIFT_ALLOWED_ORIGINS = "https://rift-pong.example"
npm run server
```

Usar el dominio HTTPS real, sin barra final. Separar mediante comas orígenes concretos si son necesarios; nunca utilizar comodines. En producción el servidor no arranca sin la configuración de orígenes.

La configuración de proxy es opcional, pero necesaria para contabilizar por IP real si todas las conexiones llegan desde un proxy. Configurar `RIFT_TRUST_PROXY` únicamente con las IP/CIDR verificadas del proxy de despliegue. No confiar en cabeceras de clientes directos, ni habilitar toda una red sin comprobar la infraestructura. El destino detrás del proxy debe estar protegido frente al acceso directo.

Variable de **compilación del frontend** en Vercel (si frontend y backend son de orígenes diferentes):

```powershell
$env:RIFT_API_ORIGIN = "https://api.rift-pong.example"
npm run build
```

La API se deriva como /api y el WebSocket como wss://…/rift-ws a partir de ese origen. El bundle no contiene secretos. Si frontend y backend comparten origen, no se necesita la variable. `vercel.json` contiene cabeceras estáticas, no la infraestructura del backend.

**Pendiente:** adaptar el backend a Vercel y comprobar en producción HTTPS/WSS, certificados, terminación TLS, acceso directo al backend bloqueado cuando corresponda, orígenes, IP real, límites, CSP y pruebas desde redes diferentes. El backend Node de desarrollo usa HTTP; TLS se debe configurar en el servicio/proxy público. No se debe presentar la configuración local como una validación de seguridad de producción.

## Evidencias de pruebas

- `npm run test:security`: 10 pruebas de seguridad (orígenes, preflight, límites, JSON malformado, tramas, capacidad, suplantaciones y credenciales).
- `npm test`: 125 pruebas superadas.
- `npm run build`: compilación correcta.
- `npm audit`: 0 avisos tras instalación limpia.
- Carga local con 50 salas y 100 clientes: las 6 pruebas de concurrencia superadas.
- Chromium local con bundle de producción y CSP: creación de sala, conexión WebSocket, chat mostrado literalmente e inicio de partida.

No constituyen una auditoría externa ni una certificación. Quedan fuera del alcance los sistemas de cuentas, moderación global, alta disponibilidad multiinstancia, almacenamiento persistente y protección DDoS a nivel de infraestructura. La documentación inicial está en el README; se actualizará con las evidencias del despliegue en las fases 10 y 11.

## Referencias

- OWASP WebSocket Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html
- Express Production Best Practices: Security: https://expressjs.com/advanced/best-practice-security/
- Express Proxies and client identity: https://expressjs.com/en/security/proxies/
- ws API documentation: https://github.com/websockets/ws/blob/master/doc/ws.md
