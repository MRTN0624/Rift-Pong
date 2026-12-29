const KEY = 'rift-pong.settings.v1';
const normalize = (value, fallback = 50) => Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value))) : fallback;

export class SettingsManager extends EventTarget {
    constructor(sound) {
        super();
        this.sound = sound;
        let saved = {};
        try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
        const volume = normalize(saved.volume);
        this.lastVolume = normalize(saved.lastVolume) || volume || 50;
        this.volume = saved.enabled === false ? 0 : volume;
        if (volume > 0) this.lastVolume = volume;
        this.enabled = this.volume > 0;
        this.chatEnabled = saved.chatEnabled !== false;
        this.apply();
    }

    apply() {
        this.sound.setVolume(this.volume / 100);
        this.sound.setEnabled(this.enabled);
    }

    save() {
        try { localStorage.setItem(KEY, JSON.stringify({
            enabled: this.enabled, volume: this.volume, lastVolume: this.lastVolume,
            chatEnabled: this.chatEnabled
        })); } catch {}
    }

    setChatEnabled(value) {
        if (typeof value !== 'boolean' || value === this.chatEnabled) return;
        this.chatEnabled = value;
        this.save();
        this.dispatchEvent(new Event('chatvisibilitychange'));
    }

    setEnabled(value) {
        this.setVolume(value ? (this.volume || this.lastVolume) : 0);
    }

    setVolume(value) {
        if (!Number.isFinite(value)) return;
        this.volume = normalize(value);
        this.enabled = this.volume > 0;
        if (this.enabled) this.lastVolume = this.volume;
        this.apply();
        this.save();
    }
}