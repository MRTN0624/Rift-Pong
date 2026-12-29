const express = require('express');
const { createServer } = require('node:http');
const { createLobbySockets } = require('./services/LobbySocketService.js');
const healthRoutes = require('./routes/health.routes.js');
const { createRoomsRouter } = require('./routes/rooms.routes.js');
const { RoomService, RoomError } = require('./services/RoomService.js');

const { createSecurityPolicy, securityHeaders, apiGuard } = require('./security/policy.js');

function createRiftServer({ roomService = new RoomService(), socketOptions, securityOptions } = {}) {
    const app = express();

    app.disable('x-powered-by');
    const policy = createSecurityPolicy(app, securityOptions);
    app.use(securityHeaders);
    app.use('/api', apiGuard(policy));
    app.use('/api', express.json({ limit: '4kb', inflate: false }));

    app.use('/api/health', healthRoutes);
    app.use('/api/rooms', createRoomsRouter(roomService));

    app.use((req, res) => {
        res.status(404).json({
            error: { code: 'NOT_FOUND', message: 'Ruta no encontrada.' }
        });
    });

    app.use((error, req, res, next) => {
        if (res.headersSent) return next(error);

        if (error instanceof RoomError) {
            return res.status(error.status).json({
                error: { code: error.code, message: error.message }
            });
        }

        if (error.type === 'entity.parse.failed' || error instanceof URIError) {
            return res.status(400).json({
                error: { code: 'INVALID_REQUEST', message: 'Petición o JSON inválido.' }
            });
        }

        if (error.type === 'entity.too.large') {
            return res.status(413).json({
                error: { code: 'BODY_TOO_LARGE', message: 'El cuerpo supera el límite de 4 KB.' }
            });
        }

        if (error.status === 415) {
            return res.status(415).json({
                error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Formato no admitido.' }
            });
        }

        if (error.status === 400) {
            return res.status(400).json({
                error: { code: 'INVALID_REQUEST', message: 'Petición inválida.' }
            });
        }

        // No registrar cuerpos, cabeceras, credenciales ni mensajes de chat.
        console.error('Error interno procesando una petición.');
        return res.status(500).json({
            error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor.' }
        });
    });

    // HTTP y WebSocket comparten el mismo servidor y puerto.
    const server = createServer({ headersTimeout: 10_000, requestTimeout: 15_000, keepAliveTimeout: 5000,
        maxHeaderSize: 8192 }, app);
    server.maxHeadersCount = 64;
    const { wss, matchService, getStats } = createLobbySockets(server, roomService, socketOptions, policy);

    // El servicio se expone solo internamente para las pruebas de integración.
    return { app, server, wss, roomService, matchService, getStats };
}

if (require.main === module) {
    const port = Number(process.env.PORT || 3001);
    const { server, wss } = createRiftServer();

    server.on('error', error => {
        console.error(error.message);
        process.exitCode = 1;
    });
    wss.on('error', error => console.error('WebSocket:', error.message));

    server.listen(port, '0.0.0.0', () => {
        console.log('Rift Pong HTTP y WebSocket: puerto ' + server.address().port);
    });
}

module.exports = { createRiftServer };
