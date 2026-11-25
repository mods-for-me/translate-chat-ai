'use strict';

const CONTEXT_MAX_MESSAGES_UNLIMITED = -1;
const CONTEXT_MAX_MESSAGES_LIMIT = 100;

function clampContextMaxMessages(value) {
  const num = parseInt(value, 10);
  if (isNaN(num)) return 0;
  if (num === CONTEXT_MAX_MESSAGES_UNLIMITED) return CONTEXT_MAX_MESSAGES_UNLIMITED;
  return Math.max(0, Math.min(CONTEXT_MAX_MESSAGES_LIMIT, num));
}

class ContextManager {
  constructor(config = {}) {
    this.history = new Map();
    this.config = {
      receiveMaxMessages: 0,
      sendMaxMessages: 0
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

    let list = this.history.get(channelKey);
    if (!list) {
      list = [];
      this.history.set(channelKey, list);
    }

    const text = String(message).trim();
    if (!text) return;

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

    list.push(entry);
    this._trimHistory(list);
  }

  getContextArray(channelKey, direction = 'receive') {
    if (!channelKey) return [];
    const maxMessages = this._getMaxMessages(direction);
    if (maxMessages === 0) return [];

    const list = this.history.get(channelKey);
    if (!list || list.length === 0) return [];
    if (maxMessages === CONTEXT_MAX_MESSAGES_UNLIMITED) {
      return this._applyOriginalPolicy(list.slice(), direction);
    }

    return this._applyOriginalPolicy(
      list.slice(-maxMessages),
      direction
    );
  }

  clearAll() {
    this.history.clear();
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

    if (this._getStorageMaxMessages() === 0) {
      this.history.clear();
      return;
    }

    for (const list of this.history.values()) {
      this._trimHistory(list);
    }
  }

  getConfig() {
    return { ...this.config };
  }

  getStats() {
    const stats = {
      receiveMaxMessages: this.config.receiveMaxMessages,
      sendMaxMessages: this.config.sendMaxMessages,
      totalChannels: this.history.size,
      totalMessages: 0
    };

    for (const list of this.history.values()) {
      stats.totalMessages += list.length;
    }

    return stats;
  }

  _getMaxMessages(direction) {
    return direction === 'send'
      ? this.config.sendMaxMessages
      : this.config.receiveMaxMessages;
  }

  _getStorageMaxMessages() {
    if (
      this.config.receiveMaxMessages === CONTEXT_MAX_MESSAGES_UNLIMITED ||
      this.config.sendMaxMessages === CONTEXT_MAX_MESSAGES_UNLIMITED
    ) {
      return CONTEXT_MAX_MESSAGES_UNLIMITED;
    }

    return Math.max(this.config.receiveMaxMessages, this.config.sendMaxMessages);
  }

  _applyOriginalPolicy(list, direction) {
    if (direction === 'send') return list;

    return list.map(entry => {
      if (!entry.originalMessage) return entry;

      const cloned = { ...entry };
      delete cloned.originalMessage;
      return cloned;
    });
  }

  _trimHistory(list) {
    const maxMessages = this._getStorageMaxMessages();
    if (maxMessages === CONTEXT_MAX_MESSAGES_UNLIMITED) return;

    while (list.length > maxMessages) {
      list.shift();
    }
  }
}

module.exports = { ContextManager, clampContextMaxMessages };
