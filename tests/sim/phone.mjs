// A pretend phone for tests without a browser: storage, sound, and the files of the site.
import { readFileSync } from 'node:fs';

const DOCS = new URL('../../docs/', import.meta.url);

/** An IndexedDB that lives in memory. Returns its shelves, for a look inside: { kv, clips }. */
export function installStorage() {
  const shelves = { kv: new Map(), clips: new Map() };
  const soon = (fn) => queueMicrotask(fn);
  const ask = (result) => {
    const request = { result };
    soon(() => request.onsuccess?.({ target: request }));
    return request;
  };
  const shelf = (map) => ({
    get: (k) => ask(map.get(k)),
    put: (v, k) => ask(void map.set(k, v)),
    delete: (k) => ask(void map.delete(k)),
    clear: () => ask(void map.clear()),
    getAllKeys: () => ask([...map.keys()]),
    getAll: () => ask([...map.values()]),
  });
  const transaction = (name) => {
    const t = { objectStore: () => shelf(shelves[name]) };
    soon(() => soon(() => t.oncomplete?.()));
    return t;
  };
  globalThis.indexedDB = { open: () => ask({ transaction, createObjectStore() {} }) };
  return shelves;
}

/**
 * Files of the site are read from the disk, unless they are "lost". Everything else goes to "net", or fails like a
 * phone without a connection.
 */
export function installFiles(net = null, docs = DOCS, lost = () => false) {
  globalThis.fetch = async (url, options) => {
    if (/^https?:/.test(url)) {
      if (!net) throw new TypeError('no connection');
      return net(url, options);
    }
    if (/\.mp3/.test(url)) await new Promise((ok) => setTimeout(ok, 3)); // one after the other, as on a phone
    if (lost(url)) return { ok: false, status: 404, json: async () => null, text: async () => 'not found' };
    const b = readFileSync(new URL(url, docs));
    return {
      ok: true,
      status: 200,
      json: async () => JSON.parse(b.toString('utf8')),
      text: async () => b.toString('utf8'),
      arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
      blob: async () => new Blob([b]),
    };
  };
}

/** Loudspeaker: every sound takes as long as its recording. heard(name, rate) is told what begins to play. */
export function installSound(heard = () => {}) {
  const urls = new Map();
  let made = 0;
  URL.createObjectURL = (blob) => {
    const url = `blob:${++made}`;
    urls.set(url, blob);
    return url;
  };
  URL.revokeObjectURL = () => {};

  globalThis.Audio = class {
    loop = false;
    paused = true;
    ended = false;
    currentTime = 0;
    duration = NaN;
    playbackRate = 1;
    error = null;
    #src = '';
    #timers = [];

    constructor(src = '') {
      this.#src = src;
    }
    get src() {
      return this.#src;
    }
    set src(url) {
      this.#halt();
      this.#src = url;
      this.duration = NaN;
      this.ended = false;
    }
    #halt() {
      this.#timers.forEach(clearTimeout);
      this.#timers = [];
      this.paused = true;
    }
    play() {
      const blob = urls.get(this.#src);
      const seconds = blob?.seconds ?? Math.max(0.01, ((blob?.size ?? 0) - 44) / 48000);
      this.paused = this.ended = false;
      if (!this.loop) heard(blob?.name ?? `sound of ${seconds.toFixed(2)} s`, this.playbackRate);
      const loaded = () => {
        this.duration = seconds;
        this.onloadedmetadata?.();
      };
      const over = () => {
        this.paused = this.ended = true;
        this.onended?.();
      };
      this.#timers = [setTimeout(loaded, 4)];
      if (!this.loop) this.#timers.push(setTimeout(over, 5 + (seconds * 1000) / this.playbackRate));
      return Promise.resolve();
    }
    pause() {
      if (this.paused) return;
      this.#halt();
      queueMicrotask(() => this.onpause?.());
    }
  };
}

/** What else the app asks a browser for. */
export function installPage() {
  const page = new EventTarget();
  Object.assign(page, { hidden: false, title: '' });
  globalThis.document = page;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { onLine: true, userAgent: 'test', permissions: { query: async () => ({ state: 'denied' }) } },
  });
  globalThis.location = new URL('https://example.org/Arabic/');
  return page;
}

/** A recording as the app keeps it, of so many seconds, without a real sound in it. */
export function recording(key, seconds = 1) {
  const wav = Object.assign(new Blob(['x']), { name: key, seconds });
  return { key, lang: key.slice(0, 2), text: key.slice(3), say: key.slice(3), size: 'long', at: 0, wav };
}
