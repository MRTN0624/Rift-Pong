export class WebSocketClient extends EventTarget {
    constructor(url = new URL('/rift-ws', window.location.href).href.replace(/^http/, 'ws')) {
        super();
        this.url = url;
        this.socket = null;
    }
    get isOpen() { return this.socket?.readyState === WebSocket.OPEN; }
    connect() {
        if (this.socket && this.socket.readyState < WebSocket.CLOSING) return;
        const socket = new WebSocket(this.url);
        this.socket = socket;
        for (const type of ['open', 'close', 'error']) {
            socket.addEventListener(type, event => {
                if (this.socket === socket) {
                    if (type === 'close') this.dispatchEvent(new CustomEvent(type, { detail: { code: event.code, reason: event.reason } }));
                    else this.dispatchEvent(new Event(type));
                }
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
    disconnect() { this.socket?.close(); }
}
