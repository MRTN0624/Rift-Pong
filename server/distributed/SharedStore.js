const { createClient } = require('redis');
const { EventEmitter } = require('node:events');

// Atomic compare-and-swap: no stale instance may overwrite a newer room.
// Keys share a hash tag, allowing the operation to run on a single Redis shard.
const CREATE = `
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', ARGV[1])
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
if redis.call('ZCARD', KEYS[2]) >= tonumber(ARGV[2]) then return -1 end
redis.call('SET', KEYS[1], ARGV[3], 'PX', ARGV[4])
redis.call('ZADD', KEYS[2], ARGV[5], ARGV[6])
return 1
`;
const COMMIT = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
if ARGV[2] == '' then
  redis.call('DEL', KEYS[1])
  redis.call('ZREM', KEYS[2], ARGV[5])
else
  redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
  redis.call('ZADD', KEYS[2], ARGV[4], ARGV[5])
end
if ARGV[6] ~= '' then redis.call('PUBLISH', KEYS[3], ARGV[6]) end
return 1
`;

class RedisSharedStore extends EventEmitter {
    constructor({ url = process.env.KV_URL || process.env.REDIS_URL, prefix = 'rift-pong:v1:{rooms}' } = {}) {
        super();
        this.url = url;
        this.prefix = prefix;
        this.channel = prefix + ':events';
        this.index = prefix + ':index';
        this.client = null;
        this.subscriber = null;
        this.connecting = null;
        this.subscribing = null;
    }
    key(code) { return this.prefix + ':room:' + code; }
    async connection() {
        if (this.client?.isReady) return this.client;
        if (!this.connecting) {
            if (!this.url || !/^rediss?:\/\//.test(this.url)) throw new Error('Redis URL unavailable');
            if (!this.client) {
                this.client = createClient({
                    url: this.url, disableOfflineQueue: true,
                    socket: { connectTimeout: 2500, reconnectStrategy: retries => retries >= 3 ? false : Math.min(1000, 100 + retries * 100) }
                });
                this.client.on('error', () => this.emit('failure'));
            }
            const c = this.client;
            // Do not call connect() on an already reconnecting client.
            if (c.isOpen && !c.isReady) throw new Error('Redis reconnecting');
            this.connecting = c.connect().then(() => c).finally(() => { this.connecting = null; });
        }
        return this.connecting;
    }
    async subscribe() {
        if (this.subscriber?.isReady && this.subscribed) return;
        if (!this.subscribing) {
            this.subscribing = (async () => {
                const c = await this.connection();
                if (this.subscriber?.isOpen) {
                    if (this.subscribed && this.subscriber.isReady) return;
                    throw new Error('Redis subscription reconnecting');
                }
                const sub = c.duplicate();
                this.subscriber = sub;
                this.subscribed = false;
                sub.on('error', () => this.emit('failure'));
                await sub.connect();
                await sub.subscribe(this.channel, raw => {
                    let events;
                    try { events = JSON.parse(raw); } catch { return; }
                    if (Array.isArray(events)) this.emit('events', events);
                });
                this.subscribed = true;
            })().finally(() => { this.subscribing = null; });
        }
        return this.subscribing;
    }
    async health() { return (await (await this.connection()).ping()) === 'PONG'; }
    async load(code) { return (await this.connection()).get(this.key(code)); }
    async create(code, raw, deadline, max, now) {
        const c = await this.connection();
        return Number(await c.eval(CREATE, {
            keys: [this.key(code), this.index],
            arguments: [String(now), String(max), raw, String(Math.max(1, deadline-now)), String(deadline), code]
        }));
    }
    async commit(code, expected, raw, deadline, events, now) {
        const c = await this.connection();
        // Pub/sub is part of the same script as persistence; an unsuccessful
        // CAS never sends events. Events carry only public payloads/target IDs.
        return Number(await c.eval(COMMIT, {
            keys: [this.key(code), this.index, this.channel],
            arguments: [expected, raw || '', String(Math.max(1,deadline-now)), String(deadline), code,
                events.length ? JSON.stringify(events) : '']
        })) === 1;
    }
    close() {
        if(this.subscriber?.isOpen)this.subscriber.destroy();
        if(this.client?.isOpen)this.client.destroy();
    }
}

// Test double: shared by multiple independent server instances, with actual
// CAS conflicts and asynchronous event broadcast, no Redis credentials needed.
class MemorySharedStore extends EventEmitter {
    constructor({ now = Date.now } = {}) { super(); this.now=now; this.rooms=new Map(); }
    async subscribe() {}
    async health() { return true; }
    prune() { for (const [k,v] of this.rooms) if (v.deadline <= this.now()) this.rooms.delete(k); }
    async load(code) { this.prune(); return this.rooms.get(code)?.raw ?? null; }
    async create(code,raw,deadline,max) {
        this.prune();
        if (this.rooms.has(code)) return 0;
        if (this.rooms.size >= max) return -1;
        this.rooms.set(code,{raw,deadline});
        return 1;
    }
    async commit(code,expected,raw,deadline,events) {
        this.prune();
        if (this.rooms.get(code)?.raw !== expected) return false;
        if (raw===null) this.rooms.delete(code); else this.rooms.set(code,{raw,deadline});
        if(events.length) this.emit('events', structuredClone(events));
        return true;
    }
    close() {}
}
module.exports={ RedisSharedStore, MemorySharedStore };
