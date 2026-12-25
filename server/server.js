const express = require('express');
const { createServer } = require('node:http');
const { randomUUID } = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');
const healthRoutes = require('./routes/health.routes.js');
const { createRoomsRouter } = require('./routes/rooms.routes.js');
const { RoomService, RoomError } = require('./services/RoomService.js');

function createRiftServer({ roomService = new RoomService() } = {}) {
    const app = express();

    app.disable('x-powered-by');
    app.use('/api', (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });
    app.use('/api', express.json({ limit: '4kb' }));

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

        console.error(error);
        return res.status(500).json({
            error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor.' }
        });
    });

    // HTTP y WebSocket comparten el mismo servidor y puerto.
    const server = createServer(app);
    const wss = new WebSocketServer({ server, maxPayload: 4096 });

    // Conservamos los mensajes JSON de la fase 7.1.
    wss.on('connection', socket => {
        const id = randomUUID();

        const send = (type, payload = {}) => {
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type, payload }));
            }
        };

        socket.on('error', error => console.error(id, error.message));
        socket.on('close', () => console.log('Desconectado:', id));

        socket.on('message', (raw, binary) => {
            try {
                if (binary) throw new Error('Solo se admite JSON');
                const message = JSON.parse(raw.toString());
                if (message?.type !== 'ping') throw new Error('Tipo no admitido');
                send('pong');
            } catch {
                send('error', { message: 'Mensaje inválido o no admitido' });
            }
        });

        console.log('Conectado:', id);
        send('welcome', { id });
    });

    return { app, server, wss, roomService };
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
