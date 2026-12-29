import { menuDirection, menuHorizontalDirection } from '../accessibility/Preferences.mjs';
// Los controles HTML reflejan los botones dibujados en Canvas.
// La interacción de ratón sigue pasando por la escena original.
export function mountArenaControls(element, doc = document) {
    const chat = doc.getElementById?.('rift-chat');
    if (chat?.parentNode) chat.parentNode.insertBefore(element, chat);
    else doc.body.append(element);
}

export class KeyboardControls {
    constructor(canvas, input, onEscape, doc = globalThis.document) {
        Object.assign(this, { canvas, input, onEscape, doc, items: [], suspended: false });
        if (!doc?.createElement || !canvas?.getBoundingClientRect) return;
        this.root = doc.createElement('div');
        this.root.className = 'rift-ui-overlay';
        Object.assign(this.root.style, {
            position: 'fixed', width: '800px', height: '600px', transformOrigin: 'top left',
            pointerEvents: 'none', zIndex: '10'
        });
        mountArenaControls(this.root, doc);
    }

    add(key, options) {
        if (!this.root) return null;
        const element = this.doc.createElement(options.range ? 'input' : 'button');
        element.type = options.range ? 'range' : 'button';
        element.className = 'rift-canvas-control' + (options.range ? ' rift-canvas-range' : '');
        Object.assign(element.style, { position: 'absolute', pointerEvents: 'none' });
        const item = { key, element, ...options };
        if (options.range) {
            Object.assign(element, { min: '0', max: '100', step: '1' });
            element.addEventListener('input', () => {
                if (!this.suspended && !element.hidden) options.action(Number(element.value));
            });
        } else element.addEventListener('click', () => {
            if (!this.suspended && !element.hidden && !element.disabled) options.action();
        });
        element.addEventListener('focus', () => this.input?.releaseAll?.());
        element.addEventListener('keydown', event => {
            // Evita que la navegación de la interfaz llegue a la arena.
            event.stopPropagation();
            if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
            if (event.code && event.key !== 'Tab') this.input?.suppressUntilRelease?.(event.code);
            const horizontal = menuHorizontalDirection(event,this.input);
            if (event.key === 'Escape' && this.onEscape) {
                event.preventDefault();
                if (!event.repeat) this.onEscape();
            } else if (event.repeat && ['Enter', ' '].includes(event.key)) event.preventDefault();
            else if (options.range && horizontal) {
                event.preventDefault();
                options.action(Math.max(0, Math.min(100, Number(element.value) +
                    (horizontal === 'ArrowLeft' ? -5 : 5))));
                this.sync();
            } else if (horizontal && !options.range) {
                // Solo desplazamiento lateral entre botones de una misma fila.
                const next = this.horizontalNeighbor(item,horizontal);
                if (next) {
                    event.preventDefault();
                    if (!event.repeat) this.focus(next.key);
                }
            } else if (menuDirection(event,this.input)) {
                event.preventDefault();
                // Una flecha mantenida en la arena no desplaza la selección
                // al abrir la pausa. Cada pulsación nueva mueve un puesto.
                if (!event.repeat) this.moveFocus(menuDirection(event,this.input));
            }
        });
        this.items.push(item);
        this.root.append(element);
        return element;
    }

    addButton(key, button, action, visible = () => true) {
        return this.add(key, { label: () => button.texto, geometry: () => ({
            x: button.x ?? 400, y: button.y, width: button.ancho ?? 310, height: button.alto ?? 58
        }), action, visible });
    }

    addNode(key, node, visible = () => true) {
        if (!node) return null;
        const bg = node.children[0];
        return this.add(key, {
            label: () => node.children.at(-1).args[0],
            geometry: () => {
                let x = node.x, y = node.y;
                for (let p = node.parent; p; p = p.parent) { x += p.x; y += p.y; }
                return { x, y, width: bg.width, height: bg.height };
            },
            visible: () => {
                for (let p = node; p; p = p.parent) if (!p.visible || p.dead) return false;
                return visible() && bg.input?.enabled !== false;
            },
            action: () => bg.handlers.pointerdown?.()
        });
    }

    sync() {
        if (!this.root || this.suspended) return;
        const rect = this.canvas.getBoundingClientRect();
        const rectKey = [rect.left, rect.top, rect.width, rect.height].join(':');
        if (this.rectKey !== rectKey) {
            this.rectKey = rectKey;
            Object.assign(this.root.style, {
                left: rect.left + 'px', top: rect.top + 'px',
                transform: 'scale(' + rect.width / 800 + ', ' + rect.height / 600 + ')'
            });
        }
        const focused = this.focused();
        for (const item of this.items) {
            const { element } = item;
            const hidden = item.visible?.() === false;
            if (element.hidden !== hidden) element.hidden = hidden;
            const label = item.label();
            if (item.lastLabel !== label) {
                item.lastLabel = label;
                if (item.range) element.setAttribute('aria-label', label);
                else element.textContent = label;
            }
            if (item.range && Number(element.value) !== item.value()) element.value = String(item.value());
            const { x, y, width, height } = item.geometry();
            const geometry = [x, y, width, height].join(':');
            if (item.rect !== geometry) {
                item.rect = geometry;
                Object.assign(element.style, {
                    left: (x - width / 2) + 'px', top: (y - height / 2) + 'px',
                    width: width + 'px', height: height + 'px'
                });
            }
        }
        if (focused && focused.element.hidden) this.focusFirst();
    }

    available() { return this.items.filter(i => !i.element.hidden && !i.element.disabled); }

    horizontalNeighbor(item, direction) {
        const { x, y } = item.geometry();
        const sign = direction === 'ArrowLeft' ? -1 : 1;
        return this.available().filter(candidate => !candidate.range && candidate !== item)
            .map(candidate => ({candidate, ...candidate.geometry()}))
            .filter(candidate => Math.abs(candidate.y-y) < 1 && (candidate.x-x)*sign > 0)
            .sort((a,b) => Math.abs(a.x-x)-Math.abs(b.x-x))[0]?.candidate;
    }

    moveFocus(key) {
        if (this.suspended) return false;
        const list = this.available();
        if (!list.length) return false;
        const index = list.indexOf(this.focused());
        const direction = key === 'ArrowDown' ? 1 : -1;
        const next = index < 0 ? (direction === 1 ? 0 : list.length - 1) :
            (index + direction + list.length) % list.length;
        return this.focus(list[next].key);
    }

    // El primer uso del teclado funciona también si el foco está en el
    // Canvas o en el documento (p. ej. al abrir el menú con el ratón).
    handleUnfocused(event) {
        if (!this.root || this.suspended || this.focused()) return false;
        if (event.key === 'Escape' && this.onEscape) {
            if (!event.repeat) {
                if (event.code) this.input?.suppressUntilRelease?.(event.code);
                this.onEscape();
            }
            return true;
        }
        if (!menuDirection(event,this.input) && !['Enter',' '].includes(event.key)) return false;
        if (!event.repeat) {
            if (event.code) this.input?.suppressUntilRelease?.(event.code);
            if (menuDirection(event,this.input)) this.moveFocus(menuDirection(event,this.input));
            else this.focusFirst(); // Primero mostrar qué acción se selecciona.
        }
        return true;
    }

    focused() { return this.items.find(i => i.element === this.doc?.activeElement); }
    focus(key) {
        const item = this.items.find(i => i.key === key && !i.element.hidden && !i.element.disabled);
        if (!this.suspended && item) { item.element.focus({ preventScroll: true }); return true; }
        return false;
    }
    focusFirst() { return this.focus(this.items.find(i => !i.element.hidden && !i.element.disabled)?.key); }
    clear() {
        for (const item of this.items) item.element.remove();
        this.items = [];
    }
    suspend() {
        this.savedKey = this.focused()?.key;
        this.suspended = true;
        if (this.root) this.root.hidden = true;
    }
    resume() {
        this.suspended = false;
        if (this.root) this.root.hidden = false;
        this.sync();
        if (!this.focus(this.savedKey)) this.focusFirst();
    }
    destroy() { this.clear(); this.root?.remove(); }
}
