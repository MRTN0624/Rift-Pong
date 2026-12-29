import { menuDirection } from '../accessibility/Preferences.mjs';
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
        const transfer = !!this.current?.focusLayer?.focused() ||
            !!this.current?.overlay?.contains?.(globalThis.document?.activeElement) ||
            globalThis.document?.activeElement === this.renderer.canvas;
        this.input?.releaseAll?.();
        this.current?.destroy?.();
        this.suspended?.destroy?.();
        this.suspended = null;
        this.current = factory();
        const created = this.current;
        created.routeName = name;
        created.create(data);
        if (this.current === created) this.syncCanvasTab();
        if (transfer && this.current === created && created.focusLayer) {
            if (created.botonPausa && !created.enPausa) this.renderer.canvas.focus?.({ preventScroll: true });
            else created.focusLayer.focusFirst();
        }
        return true;
    }
    openTemporary(name, data = {}) {
        const factory = this.scenes.get(name);
        if (!factory || !this.current || this.suspended) return false;
        const next = factory();
        next.routeName = name;
        this.current.focusLayer?.suspend();
        this.input?.releaseAll?.();
        this.suspended = this.current;
        this.current = next;
        next.create(data);
        if (this.current === next) this.syncCanvasTab();
        if (this.current === next) next.focusLayer?.focusFirst();
        return true;
    }
    closeTemporary() {
        if (!this.suspended) return false;
        this.current?.destroy?.();
        this.current = this.suspended;
        this.suspended = null;
        this.input?.releaseAll?.();
        this.current.onReturn?.();
        this.current.focusLayer?.resume();
        this.syncCanvasTab();
        if (this.current.botonPausa && !this.current.enPausa)
            this.renderer.canvas.focus?.({ preventScroll: true });
        return true;
    }
    navigate(event) {
        const scene = this.current;
        if (!scene || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return false;
        // La arena activa tiene prioridad: Enter/Esc pausan y las flechas
        // siguen controlando las palas. Al pausar, pasan a la interfaz.
        if (scene.botonPausa && !scene.enPausa) return false;
        if (scene.focusLayer) return scene.focusLayer.handleUnfocused(event);
        // Las pantallas online ya cuentan con sus controles HTML. Recuperar
        // la selección desde el Canvas (por ejemplo, después de salir del chat).
        if (scene.overlay && typeof scene.handleKey === 'function' &&
            (menuDirection(event,this.input) || event.key==='Escape')) {
            if (!scene.overlay.contains?.(globalThis.document?.activeElement)) {
                scene.handleKey(event);
                return true;
            }
        }
        return false;
    }
    syncCanvasTab() {
        // La arena en marcha es un destino de Tab para volver desde el chat o Pausa.
        const tabIndex = this.current?.botonPausa && !this.current.enPausa ? 0 : -1;
        if (this.renderer.canvas.tabIndex !== tabIndex) this.renderer.canvas.tabIndex = tabIndex;
        if (tabIndex < 0) this.renderer.canvas.classList?.remove('rift-tab-focus');
    }
    update(time, delta, pointer) { this.current?.frame(time, delta, pointer); }
    press(pointer) { this.current?.press?.(pointer); }
}