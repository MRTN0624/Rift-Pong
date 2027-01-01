// Reutiliza objetos de vida corta. El límite afecta solo a la reserva libre:
// si todos están ocupados, se crean más sin descartar efectos activos.
export class ObjectPool {
    #factory;
    #maxRetained;
    #available = [];
    #inUse = new Set();
    #createdCount = 0;

    constructor(factory, { maxRetained = 128, initialSize = 0 } = {}) {
        if (typeof factory !== 'function') throw new TypeError('Expected an object factory');
        if (!Number.isSafeInteger(maxRetained) || maxRetained < 0 ||
            !Number.isSafeInteger(initialSize) || initialSize < 0 || initialSize > maxRetained) {
            throw new RangeError('Invalid pool capacity');
        }
        this.#factory = factory;
        this.#maxRetained = maxRetained;
        for (let i = 0; i < initialSize; i++) this.#available.push(this.#create());
    }

    #create() {
        const item = this.#factory();
        this.#createdCount++;
        return item;
    }

    acquire() {
        const item = this.#available.length ? this.#available.pop() : this.#create();
        this.#inUse.add(item);
        return item;
    }

    release(item) {
        // Evita duplicar entradas o incorporar objetos ajenos a la reserva.
        if (!this.#inUse.delete(item)) return false;
        if (this.#available.length < this.#maxRetained) this.#available.push(item);
        return true;
    }

    releaseAll() {
        for (const item of this.#inUse) this.release(item);
    }

    get activeCount() { return this.#inUse.size; }
    get availableCount() { return this.#available.length; }
    get createdCount() { return this.#createdCount; }
}
