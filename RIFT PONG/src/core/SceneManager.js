export class SceneManager {
    constructor(renderer) { this.renderer=renderer; this.scenes=new Map(); this.current=null; }
    register(name, factory) { this.scenes.set(name,factory); }
    start(name, data={}) {
        const factory=this.scenes.get(name);
        if (!factory) return false;
        this.current?.destroy?.();
        this.current=factory(); this.current.create(data); return true;
    }
    update(time, delta, pointer) { this.current?.frame(time,delta,pointer); }
    press(pointer) { this.current?.press?.(pointer); }
}
