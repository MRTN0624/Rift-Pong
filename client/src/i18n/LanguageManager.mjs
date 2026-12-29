import es from './locales/es.json' with { type: 'json' };
import en from './locales/en.json' with { type: 'json' };

const DICTIONARIES = Object.freeze({ es: Object.freeze(es), en: Object.freeze(en) });
export const LANGUAGE_KEY = 'rift-pong.language.v1';
export const LANGUAGES = Object.freeze(['es', 'en']);

export class LanguageManager extends EventTarget {
    constructor() { super(); this.current = 'es'; }

    initialize({ storage, browserLanguage = 'en', doc } = {}) {
        this.storage = storage;
        this.doc = doc;
        let saved;
        try { saved = storage?.getItem(LANGUAGE_KEY); } catch {}
        const browser = String(browserLanguage).trim().toLowerCase().split('-')[0];
        this.current = LANGUAGES.includes(saved) ? saved : (browser === 'es' ? 'es' : 'en');
        this.apply();
        this.dispatchEvent(new Event('change'));
    }

    apply() {
        if (this.doc?.documentElement) this.doc.documentElement.lang = this.current;
    }

    setLanguage(value) {
        if (!LANGUAGES.includes(value)) return false;
        try { this.storage?.setItem(LANGUAGE_KEY, value); } catch {}
        if (value === this.current) return false;
        this.current = value;
        this.apply();
        this.dispatchEvent(new Event('change'));
        return true;
    }

    t(key, params = {}) {
        const dict = DICTIONARIES[this.current];
        const template = Object.hasOwn(dict, key) ? dict[key] :
            Object.hasOwn(es, key) ? es[key] : key;
        return String(template).replace(/\{(\w+)\}/g,
            (token, name) => Object.hasOwn(params, name) ? String(params[name]) : token);
    }
}

// Una única preferencia por instancia del frontend, nunca por sala.
export const language = new LanguageManager();
export const t = (key, params) => language.t(key, params);
export function errorKey(code, fallback) {
    const key = 'error.' + code;
    return Object.hasOwn(es, key) ? key : fallback;
}
