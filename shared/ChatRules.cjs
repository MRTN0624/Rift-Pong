// Reglas compartidas de interfaz y servidor. El servidor siempre revalida.
const MAX_LENGTH = 240;
const HISTORY_LIMIT = 50;
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10000;
const REQUEST_ID = /^[a-zA-Z0-9_-]{1,64}$/;

function normalizeMessage(text) {
    if (typeof text !== 'string' || text.length > MAX_LENGTH ||
        /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/u.test(text)) return null;
    return text.trim() || null;
}

module.exports = { MAX_LENGTH, HISTORY_LIMIT, RATE_LIMIT, RATE_WINDOW_MS, REQUEST_ID, normalizeMessage };
