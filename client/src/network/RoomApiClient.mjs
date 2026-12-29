// Cliente HTTP de las salas de Rift Pong. Sin dependencias adicionales.
export class RoomApiError extends Error {
    constructor(message, { status = 0, code = 'NETWORK_ERROR' } = {}) {
        super(message);
        this.name = 'RoomApiError';
        this.status = status;
        this.code = code;
    }
}

export class RoomApiClient {
    constructor(baseURL = '/api', { timeoutMs = 8000, fetchImpl = globalThis.fetch.bind(globalThis) } = {}) {
        this.baseURL = baseURL.replace(/\/+$/, '');
        this.timeoutMs = timeoutMs;
        this.fetchImpl = fetchImpl;
    }

    async health() {
        return this.request('/health');
    }

    async createRoom(name) {
        return this.request('/rooms', 'POST', {}, name === undefined ? undefined : { name });
    }

    async getRoom(code) {
        return this.request('/rooms/' + this.normalizeCode(code));
    }

    async joinRoom(code, name) {
        return this.request('/rooms/' + this.normalizeCode(code) + '/join', 'POST', {}, name === undefined ? undefined : { name });
    }

    async leaveRoom(code, token) {
        return this.request('/rooms/' + this.normalizeCode(code) + '/session', 'DELETE', {
            Authorization: 'Bearer ' + token
        });
    }

    normalizeCode(code) {
        const normalized = typeof code === 'string' ? code.trim().toUpperCase() : '';
        if (!/^[A-HJ-NP-Z2-9]{6}$/.test(normalized)) {
            throw new RoomApiError('Introduce un código válido de seis caracteres.', {
                status: 400,
                code: 'INVALID_CODE'
            });
        }
        return normalized;
    }

    async request(path, method = 'GET', headers = {}, body) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);

        try {
            // No reintentamos POST automáticamente: podría duplicar una sala.
            const response = await this.fetchImpl(this.baseURL + path, {
                method,
                headers: { Accept: 'application/json', ...headers,
                    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
                ...(body === undefined ? {} : { body: JSON.stringify(body) }),
                cache: 'no-store',
                redirect: 'error',
                credentials: 'omit',
                signal: controller.signal
            });

            // El proxy puede responder con texto si el backend está apagado.
            let data;
            try {
                data = await response.json();
            } catch {
                if (controller.signal.aborted) {
                    throw new RoomApiError('El servidor no ha respondido a tiempo.', {
                        code: 'TIMEOUT'
                    });
                }
                throw new RoomApiError(
                    response.ok ? 'Respuesta inválida del servidor.' : 'No se ha podido contactar con la API.',
                    {
                        status: response.status,
                        code: response.ok ? 'INVALID_RESPONSE' : 'HTTP_ERROR'
                    }
                );
            }

            if (!response.ok) {
                throw new RoomApiError(
                    typeof data?.error?.message === 'string'
                        ? data.error.message
                        : 'La petición no se ha podido completar.',
                    {
                        status: response.status,
                        code: typeof data?.error?.code === 'string' ? data.error.code : 'HTTP_ERROR'
                    }
                );
            }

            if (data === null || typeof data !== 'object' || Array.isArray(data)) {
                throw new RoomApiError('Respuesta inválida del servidor.', {
                    status: response.status,
                    code: 'INVALID_RESPONSE'
                });
            }

            return data;
        } catch (error) {
            if (error instanceof RoomApiError) throw error;

            if (controller.signal.aborted) {
                throw new RoomApiError('El servidor no ha respondido a tiempo.', {
                    code: 'TIMEOUT'
                });
            }

            throw new RoomApiError('No se ha podido conectar con el servidor.', {
                code: 'NETWORK_ERROR'
            });
        } finally {
            clearTimeout(timer);
        }
    }
}
