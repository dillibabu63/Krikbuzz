import { EventEmitter } from 'node:events';

/**
 * In-memory pub/sub event bus for single-instance deployment.
 */
export class InMemoryEventBus {
  constructor() {
    this.emitter = new EventEmitter();
    this.emitter.setMaxListeners(0);
    this.mode = 'memory';
  }

  async publish(channel, message) {
    this.emitter.emit(channel, message);
  }

  async subscribe(channel, handler) {
    this.emitter.on(channel, handler);
    return () => {
      this.emitter.off(channel, handler);
    };
  }

  async close() {
    this.emitter.removeAllListeners();
  }
}

/**
 * Redis pub/sub event bus for multi-instance WebSocket scaling (G1).
 * When multiple backend instances share REDIS_URL, any ball/chat/prediction
 * published on one instance is fanned out to WebSocket clients connected to ALL instances.
 */
export class RedisEventBus {
  constructor(redisUrl, instanceId) {
    this.redisUrl = redisUrl;
    this.instanceId = instanceId;
    this.mode = 'redis';
    this.handlers = new Map();
    this.pub = null;
    this.sub = null;
  }

  async connect() {
    const { default: Redis } = await import('ioredis');
    this.pub = new Redis(this.redisUrl, { maxRetriesPerRequest: 3 });
    this.sub = new Redis(this.redisUrl, { maxRetriesPerRequest: 3 });

    this.sub.on('message', (channel, raw) => {
      const listeners = this.handlers.get(channel);
      if (!listeners || listeners.size === 0) return;
      try {
        const parsed = JSON.parse(raw);
        for (const fn of listeners) {
          fn(parsed);
        }
      } catch (err) {
        console.error('[RedisEventBus] Failed to parse message:', err.message);
      }
    });

    await Promise.all([
      new Promise((resolve, reject) => {
        this.pub.once('ready', resolve);
        this.pub.once('error', reject);
      }),
      new Promise((resolve, reject) => {
        this.sub.once('ready', resolve);
        this.sub.once('error', reject);
      }),
    ]);
    return this;
  }

  async publish(channel, message) {
    const envelope = { ...message, _origin: this.instanceId };
    await this.pub.publish(channel, JSON.stringify(envelope));
  }

  async subscribe(channel, handler) {
    if (!this.handlers.has(channel)) {
      this.handlers.set(channel, new Set());
      await this.sub.subscribe(channel);
    }
    this.handlers.get(channel).add(handler);
    return () => {
      const set = this.handlers.get(channel);
      if (set) {
        set.delete(handler);
        if (set.size === 0) {
          this.handlers.delete(channel);
          this.sub.unsubscribe(channel).catch(() => {});
        }
      }
    };
  }

  async close() {
    this.handlers.clear();
    await Promise.allSettled([this.pub?.quit(), this.sub?.quit()]);
  }
}

export async function createEventBus({ redisUrl, instanceId }) {
  if (redisUrl) {
    try {
      const bus = new RedisEventBus(redisUrl, instanceId);
      await bus.connect();
      console.log(`[EventBus] Connected to Redis pub/sub (${instanceId})`);
      return bus;
    } catch (err) {
      console.warn(`[EventBus] Redis unavailable (${err.message}); falling back to in-memory bus.`);
    }
  }
  return new InMemoryEventBus();
}
