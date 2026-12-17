const { WebSocketServer, WebSocket } = require('ws');
const { randomUUID } = require('node:crypto');

const port = 3001;
const server = new WebSocketServer({ port, host: '0.0.0.0', maxPayload: 4096 });
server.on('listening', () => console.log(`Rift Pong WebSocket: puerto ${port}`));
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
server.on('connection', socket => {
    const id = randomUUID();
    const send = (type, payload = {}) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, payload }));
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