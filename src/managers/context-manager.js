'use strict';

const CONTEXT_MAX_MESSAGES_LIMIT = 2000;

function clampContextMaxMessages(value) {
  const num = parseInt(value, 10);
  if (isNaN(num)) return 0;
  if (num === -1) return CONTEXT_MAX_MESSAGES_LIMIT;
  return Math.max(0, Math.min(CONTEXT_MAX_MESSAGES_LIMIT, num));
}

class ContextManager {
  constructor(config = {}) {
    this.history = new Map();
    this._entrySeq = new WeakMap();
    this._nextSeq = 0;
    this._revision = 0;
    this.config = {
      receiveMaxMessages: 0,
      sendMaxMessages: 0,
      includeOriginal: true
    };
    this.updateConfig(config);
  }

  _clampMaxMessages(value) {
    return clampContextMaxMessages(value);
  }

  getChannelKey(packet, event) {
    if (packet === 'S_WHISPER') {
      return `whisper_${event?.name || 'unknown'}`;
    }

    if (packet === 'C_WHISPER') {
      return `whisper_${event?.target || 'unknown'}`;
    }

    if (packet === 'S_PRIVATE_CHAT') {
      return `private_${event?.channel ?? 'unknown'}`;
    }

    return `chat_${event?.channel ?? 0}`;
  }

  addMessage(channelKey, name, message, isOwn = false, originalMessage = null) {
    if (!channelKey || !message) return;
    if (this._getStorageMaxMessages() === 0) return;

    const text = String(message).trim();
    if (!text) return;

    let list = this.history.get(channelKey);
    if (!list) {
      list = [];
      this.history.set(channelKey, list);
    }

    const entry = {
      name: name || 'Unknown',
      message: text,
      timestamp: Date.now(),
      isOwn
    };

    const original = originalMessage ? String(originalMessage).trim() : '';
    if (original && original !== text) {
      entry.originalMessage = original;
    }

    this._entrySeq.set(entry, ++this._nextSeq);
    list.push(entry);
    this._trimHistory(list);
    this._trimGlobalHistory();
    this._revision++;
  }

  getContextArray(channelKey, direction = 'receive') {
    if (!channelKey) return [];
    const maxMessages = this._getMaxMessages(direction);
    if (maxMessages === 0) return [];

    const list = this.history.get(channelKey);
    if (!list || list.length === 0) return [];
    return this._applyOriginalPolicy(list.slice(-maxMessages));
  }

  clearChannel(channelKey) {
    if (!channelKey) return false;
    if (!this.history.delete(channelKey)) return false;
    this._revision++;
    return true;
  }

  clearAll() {
    if (this.history.size > 0) {
      this.history.clear();
      this._revision++;
    }
  }

  updateConfig(config = {}) {
    const legacyMaxMessages = config.maxMessages !== undefined
      ? this._clampMaxMessages(config.maxMessages)
      : null;

    if (config.receiveMaxMessages !== undefined) {
      this.config.receiveMaxMessages = this._clampMaxMessages(config.receiveMaxMessages);
    } else if (legacyMaxMessages !== null) {
      this.config.receiveMaxMessages = legacyMaxMessages;
    }

    if (config.sendMaxMessages !== undefined) {
      this.config.sendMaxMessages = this._clampMaxMessages(config.sendMaxMessages);
    } else if (legacyMaxMessages !== null) {
      this.config.sendMaxMessages = legacyMaxMessages;
    }

    if (typeof config.includeOriginal === 'boolean') {
      this.config.includeOriginal = config.includeOriginal;
    }

    if (this._getStorageMaxMessages() === 0) {
      this.clearAll();
      return;
    }

    let trimmed = false;
    for (const [channelKey, list] of this.history) {
      if (this._trimHistory(list)) trimmed = true;
      if (!list.length) {
        this.history.delete(channelKey);
        trimmed = true;
      }
    }
    if (this._trimGlobalHistory()) trimmed = true;
    if (trimmed) this._revision++;
  }

  getConfig() {
    return { ...this.config };
  }

  getRevision() {
    return this._revision;
  }

  getStats() {
    const stats = {
      receiveMaxMessages: this.config.receiveMaxMessages,
      sendMaxMessages: this.config.sendMaxMessages,
      includeOriginal: this.config.includeOriginal,
      totalChannels: this.history.size,
      totalMessages: 0
    };

    for (const list of this.history.values()) {
      stats.totalMessages += list.length;
    }

    return stats;
  }

  queryHistory({ channel = '__all__', page = 1, pageSize = 20 } = {}) {
    const rawChannel = typeof channel === 'string' && channel.trim() ? channel.trim() : '__all__';
    const parsedPage = Number.isSafeInteger(Number(page)) && Number(page) >= 1 ? Number(page) : 1;
    const parsedPageSize = Number.isSafeInteger(Number(pageSize)) && Number(pageSize) >= 1
      ? Math.min(100, Number(pageSize))
      : 20;

    const channels = [];
    for (const [key, list] of this.history.entries()) {
      if (!list.length) continue;
      channels.push({
        key,
        count: list.length,
        lastTimestamp: list[list.length - 1].timestamp
      });
    }
    channels.sort((a, b) => b.lastTimestamp - a.lastTimestamp || a.key.localeCompare(b.key));

    const resolvedChannel = rawChannel !== '__all__' && this.history.has(rawChannel)
      ? rawChannel
      : '__all__';

    let entries = [];
    if (resolvedChannel === '__all__') {
      for (const [key, list] of this.history.entries()) {
        for (const entry of list) {
          entries.push({ channelKey: key, entry });
        }
      }
      entries.sort((a, b) => (b.entry.timestamp - a.entry.timestamp) ||
        ((this._entrySeq.get(b.entry) || 0) - (this._entrySeq.get(a.entry) || 0)));
    } else {
      const list = this.history.get(resolvedChannel) || [];
      entries = list.slice().reverse().map(entry => ({ channelKey: resolvedChannel, entry }));
    }

    const total = entries.length;
    const totalPages = Math.max(1, Math.ceil(total / parsedPageSize));
    const currentPage = Math.min(totalPages, parsedPage);
    const slice = entries.slice((currentPage - 1) * parsedPageSize, currentPage * parsedPageSize);

    return {
      channels,
      channel: resolvedChannel,
      page: currentPage,
      pageSize: parsedPageSize,
      total,
      totalPages,
      revision: this._revision,
      items: slice.map(({ channelKey, entry }) => {
        const item = {
          channelKey,
          name: entry.name,
          message: entry.message,
          isOwn: Boolean(entry.isOwn),
          timestamp: entry.timestamp
        };
        if (entry.originalMessage) item.originalMessage = entry.originalMessage;
        return item;
      })
    };
  }

  _getMaxMessages(direction) {
    return direction === 'send'
      ? this.config.sendMaxMessages
      : this.config.receiveMaxMessages;
  }

  _getStorageMaxMessages() {
    return Math.max(this.config.receiveMaxMessages, this.config.sendMaxMessages);
  }

  _applyOriginalPolicy(list) {
    if (this.config.includeOriginal) {
      return list.map(entry => ({ ...entry }));
    }

    return list.map(entry => {
      if (!entry.originalMessage) return { ...entry };

      const cloned = { ...entry };
      delete cloned.originalMessage;
      return cloned;
    });
  }

  _trimHistory(list) {
    const maxMessages = this._getStorageMaxMessages();
    let removed = false;
    while (list.length > maxMessages) {
      list.shift();
      removed = true;
    }
    return removed;
  }

  _trimGlobalHistory() {
    let excess = this.getStats().totalMessages - CONTEXT_MAX_MESSAGES_LIMIT;
    const trimmed = excess > 0;
    while (excess > 0) {
      let oldestChannel;
      let oldestList;
      for (const [channelKey, list] of this.history) {
        if (!list.length) continue;
        if (!oldestList || this._entrySeq.get(list[0]) < this._entrySeq.get(oldestList[0])) {
          oldestChannel = channelKey;
          oldestList = list;
        }
      }
      oldestList.shift();
      if (!oldestList.length) this.history.delete(oldestChannel);
      excess--;
    }
    return trimmed;
  }
}

module.exports = { ContextManager, CONTEXT_MAX_MESSAGES_LIMIT, clampContextMaxMessages };
