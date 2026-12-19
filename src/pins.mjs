// pins.mjs — session-pinned routing (opt-in via the x-free-router-session header).
// Bounded LRU cache with an idle TTL. Maps an opaque session id to the concrete
// provider/model that last successfully served it. Process-local, never persisted.
// Identifiers are never logged or exposed through diagnostics (counts only).

const MAX_ID_LEN = 128;
// Opaque token charset only. Anything else (including duplicate-header joins
// with ", ") is rejected and the request takes the legacy path.
const ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;

/** Validate and bound an incoming session header. Returns the id or null. */
export function parseSessionId(raw) {
  if (typeof raw !== "string") return null;
  const id = raw.trim();
  if (!id || id.length > MAX_ID_LEN || !ID_RE.test(id)) return null;
  return id;
}

export class SessionPins {
  constructor({ maxEntries = 10_000, idleTtlMs = 30 * 60_000, clock = () => Date.now() } = {}) {
    this.max = Math.max(1, maxEntries | 0);
    this.ttlMs = idleTtlMs;
    this.clock = clock;
    // Insertion-ordered Map: least-recently-used entry is first. Reads re-insert
    // to keep the order = recency of use.
    this.map = new Map(); // id -> { provider, model, version, lastUsed }
    this.stats = { hits: 0, misses: 0, expirations: 0, evictions: 0, writes: 0, rejectedWrites: 0 };
  }

  get size() {
    return this.map.size;
  }

  _alive(e, now) {
    return now - e.lastUsed <= this.ttlMs;
  }

  /** Snapshot of the pin for this id, or null when absent / expired. Refreshes recency. */
  get(id) {
    const e = this.map.get(id);
    if (!e) {
      this.stats.misses++;
      return null;
    }
    if (!this._alive(e, this.clock())) {
      this.map.delete(id);
      this.stats.expirations++;
      this.stats.misses++;
      return null;
    }
    this.map.delete(id);
    this.map.set(id, e);
    this.stats.hits++;
    return { provider: e.provider, model: e.model, version: e.version };
  }

  /**
   * Pin id to provider/model. When ifVersion is given and a pin already
   * exists with a different version, the write is rejected: a slow request that
   * started against an older pin must not overwrite a newer successful pin.
   * Returns true when written.
   */
  set(id, provider, model, { ifVersion = null } = {}) {
    const cur = this.map.get(id);
    if (cur && ifVersion != null && cur.version !== ifVersion) {
      this.stats.rejectedWrites++;
      return false;
    }
    const version = cur ? cur.version + 1 : 1;
    this.map.delete(id);
    this.map.set(id, { provider, model, version, lastUsed: this.clock() });
    this.stats.writes++;
    this._evict();
    return true;
  }

  /** Refresh the idle TTL of an existing pin (served-by-pin success). */
  touch(id) {
    const e = this.map.get(id);
    if (!e) return false;
    const now = this.clock();
    if (!this._alive(e, now)) {
      this.map.delete(id);
      this.stats.expirations++;
      return false;
    }
    this.map.delete(id);
    this.map.set(id, e);
    e.lastUsed = now;
    return true;
  }

  _evict() {
    if (this.map.size <= this.max) return;
    // Expired entries go first (cheap sweep in recency order), then the LRU tail.
    for (const [k, e] of this.map) {
      if (this.map.size <= this.max) break;
      if (!this._alive(e, this.clock())) {
        this.map.delete(k);
        this.stats.expirations++;
      }
    }
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
      this.stats.evictions++;
    }
  }

  clear() {
    this.map.clear();
  }

  /** Counts only — never identifiers. */
  snapshot() {
    return { entries: this.map.size, maxEntries: this.max, idleTtlMs: this.ttlMs, ...this.stats };
  }
}
