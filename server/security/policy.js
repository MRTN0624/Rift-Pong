const { isIP } = require('node:net');
const { performance } = require('node:perf_hooks');

// Token bucket con ráfaga limitada, reloj monotónico y memoria acotada.
class RateLimiter {
    constructor({ capacity, windowMs, maxEntries = 4096, now = () => performance.now() }) {
        if (!Number.isSafeInteger(capacity) || capacity < 1 || !Number.isFinite(windowMs) || windowMs <= 0 ||
            !Number.isSafeInteger(maxEntries) || maxEntries < 1) throw new Error('Límite inválido.');
        Object.assign(this, { capacity, windowMs, maxEntries, now });
        this.entries = new Map();
        this.nextSweep = 0;
    }
    take(key) {
        const now = this.now();
        if (now >= this.nextSweep) {
            for (const [k, item] of this.entries) if (now - item.at >= this.windowMs) this.entries.delete(k);
            this.nextSweep = now + Math.min(this.windowMs, 30_000);
        }
        let item = this.entries.get(key);
        if (!item) {
            if (this.entries.size >= this.maxEntries) return false;
            item = { tokens: this.capacity, at: now };
            this.entries.set(key, item);
        }
        item.tokens = Math.min(this.capacity, item.tokens + Math.max(0, now - item.at) * this.capacity / this.windowMs);
        item.at = now;
        if (item.tokens < 1) return false;
        item.tokens--;
        return true;
    }
    retryAfter() { return Math.max(1, Math.ceil(this.windowMs / 1000)); }
}

function exactOrigin(value) {
    if (typeof value !== 'string') return null;
    try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) && url.origin === value ? url.origin : null;
    } catch { return null; }
}

function localDevelopmentOrigin(value) {
    if (!exactOrigin(value)) return false;
    const url = new URL(value);
    if (url.protocol !== 'http:' || url.port !== '3000') return false;
    const host = url.hostname;
    if (host === 'localhost' || host === '[::1]') return true;
    if (isIP(host) !== 4) return false;
    const [a,b] = host.split('.').map(Number);
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

const cleanIP = address => String(address || '').replace(/^::ffff:(?=\d+\.)/i, '');
function requestIP(req, trust) {
    const direct = req.socket.remoteAddress || '';
    if (!trust || !trust(direct, 0)) return cleanIP(direct);
    const header = req.headers['x-forwarded-for'];
    if (typeof header !== 'string') return cleanIP(direct);
    const chain = header.split(',').map(s => s.trim()).reverse();
    // Una cabecera no válida nunca amplía la confianza.
    if (chain.length > 32 || chain.some(ip => !isIP(ip))) return cleanIP(direct);
    let ip = direct;
    for (let i=0; i<chain.length && trust(ip, i); i++) ip = chain[i];
    return cleanIP(ip);
}

function createSecurityPolicy(app, options = {}) {
    const production = options.production ?? process.env.NODE_ENV === 'production';
    const raw = options.allowedOrigins ?? (process.env.RIFT_ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    if (!Array.isArray(raw) || raw.some(o => !exactOrigin(o) || (production && !o.startsWith('https://')))) {
        throw new Error('RIFT_ALLOWED_ORIGINS debe contener orígenes exactos (HTTPS en producción), sin rutas ni barras finales.');
    }
    if (production && !raw.length) throw new Error('Configura RIFT_ALLOWED_ORIGINS antes de iniciar producción.');
    const trusted = options.trustProxy ?? (process.env.RIFT_TRUST_PROXY || '').split(',').map(s => s.trim()).filter(Boolean);
    if (!Array.isArray(trusted) || trusted.some(s => {
        if (typeof s !== 'string') return true;
        const [ip, bits, extra] = s.split('/');
        const family = isIP(ip);
        return !family || extra !== undefined || (bits !== undefined &&
            (!/^\d+$/.test(bits) || Number(bits) < 1 || Number(bits) > (family===4?32:128)));
    })) throw new Error('RIFT_TRUST_PROXY solo admite IP o CIDR explícitos.');
    if (trusted.length) app.set('trust proxy', trusted);
    const trust = app.get('trust proxy fn');
    const allowed = new Set(raw);
    const originAllowed = (origin, websocket = false) => {
        if (origin === undefined) return !websocket || !production;
        return exactOrigin(origin) !== null && (allowed.has(origin) || (!production && localDevelopmentOrigin(origin)));
    };
    const wsMax = options.maxSockets ?? (production ? 512 : 512);
    const ipMax = options.maxSocketsPerIP ?? (production ? 64 : 256);
    for (const n of [wsMax, ipMax]) if (!Number.isSafeInteger(n) || n < 1) throw new Error('Límite de conexiones inválido.');
    const limiter = (config, defaults) => new RateLimiter({ ...defaults, ...config });
    const http = limiter(options.httpRate, {capacity:production?180:1000,windowMs:60_000});
    const create = limiter(options.createRate, {capacity:production?20:120,windowMs:60_000});
    const totalHttp = limiter(options.globalHttpRate, {capacity:production?1200:5000,windowMs:1000,maxEntries:1});
    const upgrades = limiter(options.upgradeRate, {capacity:production?60:500,windowMs:60_000});
    const totalUpgrades = limiter(options.globalUpgradeRate, {capacity:production?120:600,windowMs:1000,maxEntries:1});
    const socketRate = options.socketRate ?? {capacity:240,windowMs:1000,maxEntries:1};
    const unattachedRate = options.unattachedRate ?? {capacity:20,windowMs:1000,maxEntries:1};
    // Valida también los límites por socket al iniciar.
    new RateLimiter(socketRate); new RateLimiter(unattachedRate);
    return {
        production, originAllowed, ip: req => requestIP(req, trust), http, create, totalHttp, upgrades, totalUpgrades,
        maxSockets: wsMax, maxSocketsPerIP: ipMax, socketRate, unattachedRate
    };
}

function securityHeaders(req, res, next) {
    res.set({
        'Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'no-referrer',
        'X-Frame-Options':'DENY',
        'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
        'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
    });
    next();
}

function apiGuard(policy) {
    const methods = new Set(['GET','HEAD','POST','DELETE']);
    const headers = new Set(['accept','content-type','authorization']);
    const err = (res,status,code,message) => res.status(status).json({error:{code,message}});
    return (req,res,next) => {
        // Incluso orígenes rechazados y preflight consumen presupuesto.
        const ip=policy.ip(req);
        if (!policy.totalHttp.take('all') || !policy.http.take(ip)) {
            res.set('Retry-After', String(policy.http.retryAfter()));
            return err(res,429,'RATE_LIMIT','Demasiadas peticiones. Inténtalo más tarde.');
        }
        const origin=req.get('origin');
        res.vary('Origin');
        if (!policy.originAllowed(origin)) return err(res,403,'ORIGIN_FORBIDDEN','Origen no autorizado.');
        if (origin !== undefined) res.set('Access-Control-Allow-Origin',origin);
        if (req.method==='OPTIONS') {
            res.vary('Access-Control-Request-Method');res.vary('Access-Control-Request-Headers');
            const method=req.get('access-control-request-method');
            const requested=(req.get('access-control-request-headers')||'').split(',').map(h=>h.trim().toLowerCase()).filter(Boolean);
            if (!origin || !methods.has(method) || requested.some(h=>!headers.has(h))) {
                return err(res,403,'ORIGIN_FORBIDDEN','Solicitud CORS no autorizada.');
            }
            res.set({'Access-Control-Allow-Methods':'GET, HEAD, POST, DELETE',
                'Access-Control-Allow-Headers':'Accept, Content-Type, Authorization','Access-Control-Max-Age':'600'});
            return res.sendStatus(204);
        }
        if (!methods.has(req.method)) {
            res.set('Allow','GET, HEAD, POST, DELETE, OPTIONS');
            return err(res,405,'METHOD_NOT_ALLOWED','Método no admitido.');
        }
        if (req.method==='POST' && /^\/rooms\/?$/i.test(req.path) && !policy.create.take(ip)) {
            res.set('Retry-After',String(policy.create.retryAfter()));
            return err(res,429,'RATE_LIMIT','Demasiadas salas creadas. Inténtalo más tarde.');
        }
        next();
    };
}

module.exports={RateLimiter,exactOrigin,localDevelopmentOrigin,requestIP,createSecurityPolicy,securityHeaders,apiGuard};
