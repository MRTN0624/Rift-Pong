export class WebSocketClient extends EventTarget {
    constructor(url = `ws://${window.location.hostname}:3001`) {
        super();
        this.url = url;
        this.socket = null;
    }
    connect() {
        if (this.socket && this.socket.readyState < WebSocket.CLOSING) return;
        const socket = new WebSocket(this.url);
        this.socket = socket;
        for (const type of ['open', 'close', 'error']) {
            socket.addEventListener(type, () => {
                if (this.socket === socket) this.dispatchEvent(new Event(type));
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
        if (this.socket?.readyState !== WebSocket.OPEN) return false;
        this.socket.send(JSON.stringify({ type, payload }));
        return true;
    }
    ping() { return this.send('ping'); }
    disconnect() { this.socket?.close(); }
}