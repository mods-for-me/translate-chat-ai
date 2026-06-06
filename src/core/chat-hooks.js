/**
 * chat-hooks.js
 * 
 * Chat Hook Management - Handles translation of incoming and outgoing messages
 * 
 * Responsibilities:
 * - Set up incoming message hooks (S_CHAT, S_WHISPER, S_PRIVATE_CHAT)
 * - Set up outgoing message hooks (C_CHAT, C_WHISPER)
 * - Use independent endpoint configurations for both directions
 */

'use strict';

const { normalize } = require('../utils/normalize');

// Channel number to config key mapping (receive only)
const CHANNEL_KEY_MAP = Object.freeze({
    0: 'say',      // Say
    1: 'party',    // Party
    2: 'guild',    // Guild
    4: 'trade',    // Trade
    21: 'team',    // Team
    27: 'global'   // Global
});

/**
 * Normalize text for NA region
 * @param {string} str - Original text
 * @returns {string}
 */
function normalizeNa(str) {
    return normalize(str)
        .replace(/[^\x00-\x7F]/g, '')
        .replace(/\s+$/, '');
}

/**
 * Simplify model name, remove common prefixes and suffixes, limit length
 * @param {string} modelName - Original model name
 * @param {number} maxLength - Max length, default 18
 * @returns {string} Simplified model name
 * 
 * Example:
 * - moonshotai/kimi-k2-instruct → kimi-k2
 * - openai/gpt-4o-mini-2024-07-18 → gpt-4o..
 * - deepseek-chat → deepseek
 */
function simplifyModelName(modelName, maxLength = 18) {
    if (!modelName) return 'Google';
    if (modelName === 'Google') return 'Google';

    let name = modelName;

    // Remove org/ prefix (e.g. moonshotai/kimi-k2)
    if (name.includes('/')) {
        name = name.split('/').pop();
    }

    // Remove common suffixes
    const suffixPatterns = [
        /-chat$/i,
        /-turbo$/i,
        /-latest$/i,
        /-\d{4}-\d{2}-\d{2}$/,  // Date suffix -2024-07-18
        /-\d{8}$/,              // Compact date -20241022
        /-\d{4}$/               // Year suffix -2024
    ];

    for (const pattern of suffixPatterns) {
        name = name.replace(pattern, '');
    }

    // Limit length
    if (name.length > maxLength) {
        name = name.substring(0, maxLength - 2) + '..';
    }

    return name;
}

function formatProviderLabel(provider, contextCount = 0) {
    if (provider && typeof provider === 'object') {
        const info = provider;
        const fallbackLabel = formatProviderLabel(info.provider, contextCount);
        if (info.usedFallback && info.primaryProvider && info.primaryErrorType) {
            return `${fallbackLabel}, ${info.primaryErrorType}`;
        }
        return fallbackLabel;
    }

    if (!contextCount || provider === 'Cache' || provider === 'Google') {
        return provider;
    }

    return `${provider} +${contextCount}`;
}

function formatFallbackFailure(error) {
    if (!error || !error.primaryErrorType || !error.fallbackErrorType) return '';

    return `${error.primaryErrorType} / ${error.fallbackErrorType}`;
}

/**
 * Chat hooks management class
 */
class ChatHooks {
    /**
     * @param {Object} mod - TeraToolbox module instance
     * @param {TranslationService} translationService - Translation service instance
     * @param {Object} i18n - I18n instance
     * @param {ContextManager} contextManager - Context manager instance
     */
    constructor(mod, translationService, i18n, contextManager = null) {
        this.mod = mod;
        this.translationService = translationService;
        this.i18n = i18n;
        this.contextManager = contextManager;
    }

    /**
     * Setup all hooks
     */
    setup() {
        this._setupIncomingHooks();
        this._setupOutgoingHooks();
    }

    /**
     * Setup incoming message hooks
     * @private
     */
    _setupIncomingHooks() {
        const handler = async (packet, version, event) => {
            if (!this.mod.settings.enabled) return;
            if (this.mod.game.me.is(event.gameId)) return;
            if (!this._isReceiveChannelEnabled(event.channel)) return;

            const result = await this._handleIncoming(event, packet);
            if (!result) return;

            const provider = formatProviderLabel(
                {
                    provider: simplifyModelName(result.provider),
                    usedFallback: result.usedFallback,
                    primaryProvider: simplifyModelName(result.primaryProvider),
                    primaryErrorType: result.primaryErrorType
                },
                result.contextCount
            );
            this.mod.send(packet, version, {
                ...event,
                message: `<FONT>(${provider}) ${result.text}</FONT>`
            });
        };

        const INCOMING_PACKETS = [
            ['S_CHAT', 3],
            ['S_WHISPER', 3],
            ['S_PRIVATE_CHAT', 1]
        ];

        for (const [packet, version] of INCOMING_PACKETS) {
            this.mod.hook(packet, version, { order: 100 }, event => handler(packet, version, event));
        }
    }

    /**
     * Setup outgoing message hooks
     * @private
     */
    _setupOutgoingHooks() {
        const handler = (packet, version, event) => {
            if (!this.mod.settings.enabled || !this.mod.settings.sendMode) return;

            // Check if message contains game special link tags
            if (event.message.includes('ChatLinkAction') || event.message.includes('chatLinkAction')) {
                this.mod.send(packet, version, event);
                return false;
            }

            // Extract plain text content
            const plainText = event.message.replace(/<[^>]*>/g, '').replace(/&[a-z]+;/gi, '');

            // Check if ends with # (skip translation marker)
            if (plainText.endsWith('#')) {
                const newPlainText = plainText.slice(0, -1);
                this.mod.send(packet, version, {
                    ...event,
                    message: event.message.replace(plainText, newPlainText)
                });
                return false;
            }

            // Async translation
            this._handleOutgoing(event, packet, version);
            return false;
        };

        const OUTGOING_PACKETS = [
            ['C_WHISPER', 1],
            ['C_CHAT', 1]
        ];

        for (const [packet, version] of OUTGOING_PACKETS) {
            this.mod.hook(packet, version, {}, event => handler(packet, version, event));
        }
    }

    /**
     * Check whether receive translation is enabled for channel
     * @private
     * @param {number} channel
     * @returns {boolean}
     */
    _isReceiveChannelEnabled(channel) {
        if (channel === undefined || channel === null) return true;
        const key = CHANNEL_KEY_MAP[channel];
        if (!key) return true;
        const cfg = this.mod.settings.receiveChannel || {};
        return cfg[key] !== false;
    }

    _isContextEnabled() {
        return !!this.contextManager;
    }

    _getChannelKey(packet, event) {
        return this.contextManager
            ? this.contextManager.getChannelKey(packet, event)
            : `chat_${event?.channel ?? 0}`;
    }

    _getChannelName(packet, event) {
        if (packet === 'S_WHISPER' || packet === 'C_WHISPER') return 'Whisper';
        if (packet === 'S_PRIVATE_CHAT') return 'Private';

        const channelNames = {
            0: 'General',
            1: 'Party',
            2: 'Guild',
            4: 'Trade',
            21: 'Team',
            27: 'Global'
        };

        return channelNames[event?.channel] || null;
    }

    _getContextHistory(channelKey, direction) {
        if (!this._isContextEnabled()) return [];
        return this.contextManager.getContextArray(channelKey, direction);
    }

    _isContextPromptEnabled(direction) {
        if (!this.contextManager || typeof this.contextManager.getConfig !== 'function') return false;

        const config = this.contextManager.getConfig();
        const maxMessages = direction === 'send'
            ? config.sendMaxMessages
            : config.receiveMaxMessages;
        return maxMessages !== 0;
    }

    /**
     * Handle incoming message
     * @private
     */
    async _handleIncoming(event, packet) {
        const sanitized = event.message.replace(/<(.+?)>|&rt;|&lt;|&gt;/g, '').replace(/\s+$/, '');
        if (sanitized === '') return null;

        try {
            const channelKey = this._getChannelKey(packet, event);
            const senderName = event.name || event.authorName || 'Unknown';
            const myName = this.mod.game.me.name || null;
            const contextHistory = this._getContextHistory(channelKey, 'receive');

            if (this._isContextEnabled()) {
                this.contextManager.addMessage(channelKey, senderName, sanitized, false);
            }

            const result = await this.translationService.translateForReceive(
                sanitized,
                this.mod.settings.targetLang,
                this.mod.settings.sourceLang,
                this.mod.settings.useCache,
                {
                    contextHistory,
                    includeContext: this._isContextPromptEnabled('receive'),
                    senderName,
                    myName,
                    channelName: this._getChannelName(packet, event),
                    direction: 'receive'
                }
            );

            // Skip display if translation was skipped or result is same as original
            if (result.provider === 'Skip' || result.text === sanitized) return null;

            // EME region text normalization
            if (this.mod.publisher === 'eme') {
                result.text = normalizeNa(result.text);
            }

            result.contextCount = contextHistory.length;
            return result;
        } catch (e) {
            this.mod.error('Incoming message translation failed:', e);
            const fallbackFailure = formatFallbackFailure(e);
            if (fallbackFailure) {
                this.mod.command.message(`(${fallbackFailure})`);
            }
            return null;
        }
    }

    /**
     * Handle outgoing message
     * @private
     */
    async _handleOutgoing(event, packet, version) {
        const sanitized = event.message.replace(/<(.+?)>|&rt;|&lt;|&gt;/g, '').replace(/\s+$/, '');
        if (sanitized === '') {
            this.mod.send(packet, version, event);
            return;
        }

        try {
            const channelKey = this._getChannelKey(packet, event);
            const senderName = this.mod.game.me.name || 'Me';
            const myName = senderName;
            const contextHistory = this._getContextHistory(channelKey, 'send');

            const result = await this.translationService.translateForSend(
                sanitized,
                this.mod.settings.sendLang,
                'auto',
                this.mod.settings.useCache,
                {
                    contextHistory,
                    includeContext: this._isContextPromptEnabled('send'),
                    senderName,
                    myName,
                    channelName: this._getChannelName(packet, event),
                    direction: 'send'
                }
            );

            // Skip if translation was skipped or result is same as original
            if (!result || !result.text || result.provider === 'Skip' || result.text === sanitized) {
                this.mod.send(packet, version, event);
                return;
            }

            this.mod.send(packet, version, {
                ...event,
                message: `<FONT>${result.text}</FONT>`
            });

            if (this._isContextEnabled()) {
                this.contextManager.addMessage(channelKey, senderName, result.text, true, sanitized);
            }

            const provider = formatProviderLabel(
                {
                    provider: simplifyModelName(result.provider),
                    usedFallback: result.usedFallback,
                    primaryProvider: simplifyModelName(result.primaryProvider),
                    primaryErrorType: result.primaryErrorType
                },
                contextHistory.length
            );
            this.mod.command.message(`(${provider}) ${sanitized}`);
        } catch (e) {
            this.mod.error('Outgoing message translation failed:', e);
            const fallbackFailure = formatFallbackFailure(e);
            if (fallbackFailure) {
                this.mod.command.message(`(${fallbackFailure})`);
                return;
            }
            this.mod.send(packet, version, event);
        }
    }

    /**
     * Get provider name for incoming direction
     * @returns {string}
     */
    getReceiveProvider() {
        return this.translationService.getReceiveProvider();
    }

    /**
     * Get provider name for outgoing direction
     * @returns {string}
     */
    getSendProvider() {
        return this.translationService.getSendProvider();
    }
}

module.exports = ChatHooks;
