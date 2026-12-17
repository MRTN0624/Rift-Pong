export class SceneManager {
    constructor(renderer) {
        this.renderer = renderer;
        this.scenes = new Map();
        this.current = null;
        this.suspended = null;
    }
    register(name, factory) { this.scenes.set(name, factory); }
    start(name, data = {}) {
        const factory = this.scenes.get(name);
        if (!factory) return false;
        this.current?.destroy?.();
        this.suspended?.destroy?.();
        this.suspended = null;
        this.current = factory();
        this.current.create(data);
        return true;
    }
    openTemporary(name, data = {}) {
        const factory = this.scenes.get(name);
        if (!factory || !this.current || this.suspended) return false;
        const next = factory();
        this.suspended = this.current;
        this.current = next;
        next.create(data);
        return true;
    }
    closeTemporary() {
        if (!this.suspended) return false;
        this.current?.destroy?.();
        this.current = this.suspended;
        this.suspended = null;
        this.current.onReturn?.();
        return true;
    }
    update(time, delta, pointer) { this.current?.frame(time, delta, pointer); }
    press(pointer) { this.current?.press?.(pointer); }
}