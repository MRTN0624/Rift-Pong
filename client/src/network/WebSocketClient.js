export class WebSocketClient extends EventTarget {
    constructor(url = new URL('/rift-ws', window.location.href).href.replace(/^http/, 'ws'),
        { heartbeatIntervalMs = 5000, heartbeatTimeoutMs = 10000 } = {}) {
        super();
        this.url = url;
        this.socket = null;
        this.heartbeatIntervalMs = heartbeatIntervalMs;
        this.heartbeatTimeoutMs = heartbeatTimeoutMs;
        this.heartbeatTimer = null;
        this.pongTimer = null;
    }
    get isOpen() { return this.socket?.readyState === WebSocket.OPEN; }

    clearHeartbeat() {
        clearTimeout(this.heartbeatTimer);
        clearTimeout(this.pongTimer);
        this.heartbeatTimer = this.pongTimer = null;
    }

    scheduleHeartbeat(socket) {
        this.clearHeartbeat();
        if (this.socket !== socket || !this.isOpen) return;
        this.heartbeatTimer = setTimeout(() => {
            this.heartbeatTimer = null;
            if (this.socket !== socket || !this.isOpen) return;
            if (!this.ping()) {
                this.dropUnresponsive(socket);
                return;
            }
            this.pongTimer = setTimeout(() => this.dropUnresponsive(socket), this.heartbeatTimeoutMs);
        }, this.heartbeatIntervalMs);
    }

    dropUnresponsive(socket) {
        if (this.socket !== socket) return;
        this.clearHeartbeat();
        // El navegador no ofrece terminate(). Invalidamos el transporte
        // local para que un cierre TCP retrasado no bloquee la recuperación.
        this.socket = null;
        try { socket.close(); } catch {}
        this.dispatchEvent(new CustomEvent('close', { detail: { code: 1006, reason: '' } }));
    }

    connect() {
        if (this.socket && this.socket.readyState < WebSocket.CLOSING) return;
        this.clearHeartbeat();
        const socket = new WebSocket(this.url);
        this.socket = socket;
        for (const type of ['open', 'close', 'error']) {
            socket.addEventListener(type, event => {
                if (this.socket !== socket) return;
                if (type === 'open') this.scheduleHeartbeat(socket);
                if (type === 'close') {
                    this.clearHeartbeat();
                    this.dispatchEvent(new CustomEvent(type, { detail: { code: event.code, reason: event.reason } }));
                } else this.dispatchEvent(new Event(type));
            });
        }
        socket.addEventListener('message', event => {
            if (this.socket !== socket) return;
            try {
                if (typeof event.data !== 'string') throw new Error('Se esperaba JSON');
                const message = JSON.parse(event.data);
                if (!message || typeof message.type !== 'string' || !message.payload ||
                    typeof message.payload !== 'object' || Array.isArray(message.payload)) {
                    throw new Error('Mensaje inválido');
                }
                if (message.type === 'pong' && this.pongTimer !== null) this.scheduleHeartbeat(socket);
                this.dispatchEvent(new CustomEvent('message', { detail: message }));
            } catch (error) {
                this.dispatchEvent(new CustomEvent('messageerror', { detail: error }));
            }
        });
    }
    send(type, payload = {}) {
        if (!this.isOpen) return false;
        try {
            this.socket.send(JSON.stringify({ type, payload }));
            return true;
        } catch { return false; }
    }
    ping() { return this.send('ping'); }
    disconnect() {
        this.clearHeartbeat();
        this.socket?.close();
    }
}
