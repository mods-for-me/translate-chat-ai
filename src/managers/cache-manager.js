const fs = require('fs').promises;
const path = require('path');
const { normalizeLanguageCode } = require('../utils/language-codes');

function normalizeCacheKey(key) {
  if (typeof key !== 'string') return key;
  const parts = key.split(':');
  const langStartIndex = parts[0] === 'SEND' || parts[0] === 'RECV' ? 1 : 0;
  if (parts.length < langStartIndex + 3 || !parts[langStartIndex] || !parts[langStartIndex + 1]) return key;
  parts[langStartIndex] = normalizeLanguageCode(parts[langStartIndex]);
  parts[langStartIndex + 1] = normalizeLanguageCode(parts[langStartIndex + 1]);
  return parts.join(':');
}

/**
 * Cache key parser utilities
 */
const CacheKeyParser = {
  parse(key) {
    if (!key || typeof key !== 'string') {
      return { context: '', from: 'unknown', to: 'unknown', text: '' };
    }

    const parts = key.split(':');
    let context = '';
    let langStartIndex = 0;

    if (parts.length > 0 && (parts[0] === 'SEND' || parts[0] === 'RECV')) {
      context = parts[0];
      langStartIndex = 1;
    }

    return {
      context,
      from: normalizeLanguageCode(parts[langStartIndex]) || 'unknown',
      to: normalizeLanguageCode(parts[langStartIndex + 1]) || 'unknown',
      text: parts.length > langStartIndex + 2 ? parts.slice(langStartIndex + 2).join(':') : ''
    };
  },

  generate(from, to, text, context = '') {
    let prefix = '';
    if (context === 'send') prefix = 'SEND:';
    else if (context === 'receive') prefix = 'RECV:';
    else if (context) prefix = `${context.toUpperCase()}:`;
    return `${prefix}${normalizeLanguageCode(from)}:${normalizeLanguageCode(to)}:${text}`;
  },

  matches(key, criteria) {
    if (!criteria) return true;
    const parsed = this.parse(key);

    if (criteria.from && parsed.from !== normalizeLanguageCode(criteria.from)) return false;
    if (criteria.to && parsed.to !== normalizeLanguageCode(criteria.to)) return false;
    if (criteria.context && parsed.context !== criteria.context.toUpperCase()) return false;
    return true;
  }
};

class CacheManager {
  constructor(config = {}) {
    this.config = {};
    this.cache = new Map();
    this.head = {};
    this.tail = {};
    this.head.next = this.tail;
    this.tail.prev = this.head;
    this.stats = {
      hits: 0,          // Cache hits
      misses: 0,        // Cache misses
      saves: 0,         // Save to file count
      errors: 0,        // Error count 
      evicted: 0,       // Entries evicted by LRU
      added: 0          // Newly added entries
    };
    this.modified = false;
    this.modCount = 0;
    this.autoSaveTimer = null;
    this.writeLock = false;
    this._saveFinished = null;
    this._revision = 0;

    // Initialize config
    this.updateConfig(config);
  }

  // Logging disabled - no-op
  log() { }

  // Initialization and config management
  async init() {
    try {
      await this.loadFromFile();
      this._startAutoSaveTimer();
      this.log('info', 'Cache initialized');
    } catch (error) {
      this.log('error', `Failed to initialize cache: ${error.message}`);
    }
    return this;
  }

  updateConfig(newConfig) {
    const oldInterval = this.config.autoSaveInterval;
    const oldMaxSize = Number.isSafeInteger(this.config.maxSize) && this.config.maxSize > 0 ? this.config.maxSize : 20000;
    Object.assign(this.config, newConfig);

    // Set defaults if missing
    if (!Number.isSafeInteger(this.config.maxSize) || this.config.maxSize <= 0) this.config.maxSize = oldMaxSize;
    if (this.config.autoSaveInterval === undefined) this.config.autoSaveInterval = 10;
    if (this.config.writeThreshold === undefined) this.config.writeThreshold = 100;
    if (this.config.cleanupPercentage === undefined) this.config.cleanupPercentage = 0.2;

    // Use provided cachePath directly (can be absolute or relative)
    if (this.config.cachePath) {
      this.cacheFilePath = this.config.cachePath;
    }

    this._trimToSize(this.config.maxSize);
    if (oldInterval !== this.config.autoSaveInterval) this._startAutoSaveTimer();
  }

  _startAutoSaveTimer() {
    if (this.autoSaveTimer) clearInterval(this.autoSaveTimer);

    // Config stores minutes, convert to ms
    const intervalMinutes = this.config.autoSaveInterval;
    if (intervalMinutes > 0) {
      // Simply convert to ms
      const intervalMs = intervalMinutes * 60 * 1000;

      this.log('info', `Set auto-save interval: ${intervalMinutes} minutes`);
      this.autoSaveTimer = setInterval(() => {
        if (this.modified) this.saveToFile();
      }, intervalMs);

      if (this.autoSaveTimer.unref) this.autoSaveTimer.unref();
    }
  }

  destroy() {
    if (this.autoSaveTimer) {
      clearInterval(this.autoSaveTimer);
      this.autoSaveTimer = null;
    }
  }

  // Generate cache key
  generateKey(text, from, to, context) {
    return CacheKeyParser.generate(from, to, text, context);
  }

  // Simplified LRU operation
  _moveToFront(node) {
    if (node.prev) {
      node.prev.next = node.next;
      node.next.prev = node.prev;
    }
    node.next = this.head.next;
    node.prev = this.head;
    this.head.next.prev = node;
    this.head.next = node;
    this.modified = true;
    this._revision++;
  }

  // Cache operations
  get(key) {
    if (this.config.enabled === false) return null;
    key = normalizeCacheKey(key);

    const node = this.cache.get(key);
    if (node) {
      this._moveToFront(node);
      this.stats.hits++;
      this.log('debug', `Hit: ${key.substring(0, 20)}...`);
      return node.value.result;
    }

    this.stats.misses++;
    this.log('debug', `Miss: ${key.substring(0, 20)}...`);
    return null;
  }

  set(key, result) {
    if (this.config.enabled === false) return;
    key = normalizeCacheKey(key);

    let node = this.cache.get(key);
    let cleaned = false;

    if (node) {
      // Update existing node
      node.value = { result: result, time: Date.now() };
    } else {
      // Create new node
      if (this.cache.size >= this.config.maxSize) cleaned = this._batchCleanup() > 0;
      node = {
        key,
        value: { result: result, time: Date.now() }
      };
      this.cache.set(key, node);
      this.stats.added++;
    }

    this._moveToFront(node);
    this.modified = true;

    const writeThreshold = this.config.writeThreshold;
    if (++this.modCount >= writeThreshold || cleaned) {
      this.saveToFile();
      this.modCount = 0;
    }
  }

  _batchCleanup() {
    const maxSize = this.config.maxSize;
    const cleanupPercentage = this.config.cleanupPercentage;
    const cleanupCount = Math.max(1, Math.floor(maxSize * cleanupPercentage) || 0, this.cache.size - maxSize + 1);

    this.log('info', `Cleanup ${cleanupCount} least recently used entries`);
    return this._trimToSize(Math.max(0, this.cache.size - cleanupCount));
  }

  _trimToSize(maxSize) {
    let removed = 0;
    while (this.cache.size > maxSize && this.tail.prev !== this.head) {
      const node = this.tail.prev;
      node.prev.next = this.tail;
      this.tail.prev = node.prev;
      this.cache.delete(node.key);
      node.prev = node.next = null;
      removed++;
    }

    if (removed > 0) {
      this.stats.evicted += removed;
      this.modified = true;
      this._revision++;
    }
    return removed;
  }

  clear() {
    const oldSize = this.cache.size;
    this.cache.clear();
    this.head.next = this.tail;
    this.tail.prev = this.head;
    this.stats = {
      hits: 0,
      misses: 0,
      saves: 0,
      errors: 0,
      evicted: 0,
      added: 0
    };
    this.modified = true;
    this._revision++;

    this.log('info', `Cache cleared (${oldSize} entries)`);
    this.saveToFile();
  }

  // Search cache content by keyword
  search(keyword, limit = 10) {
    if (!keyword || typeof keyword !== 'string') return [];

    const results = [];
    const lowerKeyword = keyword.toLowerCase();

    for (let node = this.head.next; node !== this.tail && results.length < limit; node = node.next) {
      const key = node.key || '';
      const result = node.value.result || '';

      if (key.toLowerCase().includes(lowerKeyword) || result.toLowerCase().includes(lowerKeyword)) {
        const parsed = CacheKeyParser.parse(key);

        results.push({
          from: parsed.from,
          to: parsed.to,
          context: parsed.context,
          text: parsed.text.substring(0, 50) + (parsed.text.length > 50 ? '...' : ''),
          result: result.substring(0, 50) + (result.length > 50 ? '...' : ''),
          time: new Date(node.value.time).toLocaleString()
        });
      }
    }

    return results;
  }

  // Selectively clear cache
  clearSelected(criteria) {
    if (!criteria) return 0;

    let count = 0;
    const nodesToRemove = [];

    // Map criteria to CacheKeyParser format
    const parsedCriteria = {
      from: criteria.fromLang || criteria.from,
      to: criteria.toLang || criteria.to
    };
    const keyword = criteria.keyword ? criteria.keyword.toLowerCase() : '';

    for (let node = this.head.next; node !== this.tail; node = node.next) {
      const key = node.key || '';
      const result = node.value.result || '';

      // Check time criteria separately
      if (criteria.before !== undefined && criteria.before !== null && node.value.time >= criteria.before) {
        continue;
      }

      if (!CacheKeyParser.matches(key, parsedCriteria)) continue;
      if (keyword && !key.toLowerCase().includes(keyword) && !result.toLowerCase().includes(keyword)) {
        continue;
      }
      nodesToRemove.push(node);
    }

    // Batch delete
    for (const node of nodesToRemove) {
      if (node.prev) {
        node.prev.next = node.next;
        node.next.prev = node.prev;
        this.cache.delete(node.key);
        count++;
      }
    }

    if (count > 0) {
      this.modified = true;
      this._revision++;
      this.log('info', `Selectively cleared ${count} entries`);
      this.saveToFile();
    }

    return count;
  }

  getStats() {
    const totalRequests = this.stats.hits + this.stats.misses;
    const hitRate = totalRequests > 0 ? (this.stats.hits / totalRequests * 100).toFixed(2) + '%' : '0%';

    return {
      size: this.cache.size,
      maxSize: this.config.maxSize,
      enabled: this.config.enabled !== false,
      modified: this.modified,
      autoSaveInterval: this.config.autoSaveInterval,
      hits: this.stats.hits,
      misses: this.stats.misses,
      hitRate: hitRate,
      saves: this.stats.saves,
      added: this.stats.added
    };
  }

  setEnabled(enabled) {
    this.config.enabled = enabled;
    this.log('info', `Cache ${enabled ? 'enabled' : 'disabled'}`);
  }

  async loadFromFile() {
    try {
      const data = await fs.readFile(this.cacheFilePath, 'utf8');
      const entries = JSON.parse(data);

      if (!Array.isArray(entries)) {
        this.log('warn', 'Cache file format invalid, starting with empty cache');
        return;
      }

      this.cache.clear();
      this.head.next = this.tail;
      this.tail.prev = this.head;

      const validEntries = entries.filter(entry => entry && entry.key && entry.result);
      if (validEntries.every(entry => Number.isInteger(entry.lru) && entry.lru >= 0)) {
        validEntries.sort((a, b) => a.lru - b.lru);
      }

      let count = 0;
      let migrated = false;
      // Files store MRU first; older files without lru keep their array order.
      for (const entry of validEntries) {
        const key = normalizeCacheKey(entry.key);
        if (key !== entry.key) migrated = true;
        // The first entry has the highest saved priority, even when aliases collide.
        if (this.cache.has(key)) {
          migrated = true;
          continue;
        }
        const node = {
          key,
          value: {
            result: entry.result,
            time: entry.time ?? Date.now()
          }
        };

        this.cache.set(key, node);

        // Append so loading does not reverse the saved order.
        node.prev = this.tail.prev;
        node.next = this.tail;
        this.tail.prev.next = node;
        this.tail.prev = node;

        count++;
      }

      this._revision++;
      if (migrated || this.writeLock) this.modified = true;
      this._trimToSize(this.config.maxSize);

      this.log('info', `Loaded ${count} cache entries from file`);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        this.log('error', `Failed to load cache: ${error.message}`);
      } else {
        this.log('info', 'No cache file found, starting new');
      }
    }
  }

  async saveToFile() {
    while (this.writeLock) {
      await this._saveFinished;
    }
    if (!this.modified) return Promise.resolve(true);

    this.writeLock = true;
    let finishSave;
    this._saveFinished = new Promise(resolve => { finishSave = resolve; });
    const savedRevision = this._revision;

    try {
      const entries = [];
      // Save MRU first, with an explicit rank for restoring the order.
      let lruIndex = 0;
      for (let node = this.head.next; node !== this.tail; node = node.next) {
        entries.push({
          key: node.key,
          result: node.value.result,
          time: node.value.time,
          lru: lruIndex++
        });
      }

      await fs.mkdir(path.dirname(this.cacheFilePath), { recursive: true });

      // Format as JSON array with one entry per line, no newline after [ or before ]
      const jsonContent = '[' + entries.map(e => JSON.stringify(e)).join(',\n') + ']';
      await fs.writeFile(this.cacheFilePath, jsonContent, 'utf8');

      this.modified = savedRevision !== this._revision;
      this.stats.saves++;
      this.log('info', `Saved ${entries.length} cache entries`);

      return true;
    } catch (error) {
      this.stats.errors++;
      this.log('error', `Failed to save cache: ${error.message}`);
      return false;
    } finally {
      this.writeLock = false;
      this._saveFinished = null;
      finishSave();
    }
  }
}

// Create default instance - Use empty config, will update from settings later
const defaultCacheManager = new CacheManager();

module.exports = { CacheManager, defaultCacheManager };
