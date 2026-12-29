[English](DEPLOYMENT.md) | **Español**

# Despliegue en Vercel (fase 10.1)

El frontend se compila con Webpack y se sirve desde `dist`. La función Node.js `api/rift.mjs` recibe REST y WebSocket bajo el mismo dominio. El almacenamiento temporal compartido utiliza Upstash Redis; no requiere mantener encendido el ordenador de desarrollo ni otro servidor propio.

Aplicación pública: [https://rift-pong.vercel.app/](https://rift-pong.vercel.app/)

## Configuración

1. Importar el repositorio de GitHub en Vercel, con el directorio raíz del repositorio y Framework Preset **Other**. Se usa Node.js 24.x.
2. Crear Upstash for Redis en Frankfurt (`fra1`), conectar a Production y conservar sus credenciales en variables sensibles. La función utiliza `KV_URL` o `REDIS_URL` (URL Redis TCP/TLS), no las variables REST. No copiar los valores al repositorio, frontend ni documentación.
3. `vercel.json` establece `npm ci`, `npm run build`, `dist`, Fluid compute, Frankfurt y 300 segundos de duración máxima. Los WebSockets se cierran preventivamente a los 270 segundos para aprovechar la recuperación de sesión existente.
4. No definir `RIFT_API_ORIGIN`: el frontend usa el mismo dominio para API y WSS. Si se usa un dominio personalizado no reconocido automáticamente, definir `RIFT_ALLOWED_ORIGINS` con el origen HTTPS exacto, sin barra final. No utilizar comodines.
5. Subir los cambios a GitHub y esperar el despliegue de Vercel. Las variables nuevas se aplican al nuevo despliegue.

## Verificación

- Abrir `/api/health` en el dominio público; debe devolver HTTP 200 y `{"status":"ok","service":"rift-pong"}`. Si Redis está inaccesible, se devuelve 503.
- Abrir dos pestañas; crear una sala, unirse, chatear, iniciar, pausar, continuar y terminar una partida. Comprobar la revancha y salida del anfitrión.
- Recargar una pestaña y verificar recuperación de sesión. Mantener ambas pestañas conectadas más de cinco minutos para comprobar el cierre y reconexión periódicos.
- Probar una segunda sala y, después, dos ordenadores en redes distintas. Verificar que la comunicación usa HTTPS/WSS y que no existe dependencia del servidor local.
- Consultar uso de Vercel y comandos de Upstash. El plan gratuito tiene cuotas; diez salas es un límite inicial del código, no capacidad garantizada ni uso ilimitado. El coste en comandos de la sincronización aumenta con el tiempo de partida y el número de salas. Mantener desactivada la subida automática de plan si se desea evitar cambios de tarifa.

## Pruebas

`npm test` incluye seis casos de coordinación entre instancias con un almacenamiento de prueba compartido. La prueba opcional con Redis real requiere un servicio de pruebas independiente; no apuntarla a la base de producción. Con una URL de pruebas configurada localmente en `RIFT_TEST_REDIS_URL`, ejecutar `npm run test:distributed`. No publicar el valor de esa variable. La simulación tiene un objetivo de 60 pasos/s; la difusión en Vercel agrupa los pasos hasta unas 30 instantáneas/s. La latencia real y las cuotas deben medirse en producción.

Despliegue público operativo con comprobación inicial de funcionamiento. Queda pendiente la prueba automatizada con Redis real en un entorno de pruebas independiente y la validación ampliada desde distintas redes.
