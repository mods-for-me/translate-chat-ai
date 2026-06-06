/**
 * translation-service.js
 * 
 * Translation Service - Handles actual translation logic
 * 
 * Responsibilities:
 * - Coordinating endpoint manager and cache manager
 * - Execute AI translation and Google translation
 * - Handle translation errors and fallback logic
 */

'use strict';

const { defaultCacheManager } = require('../managers/cache-manager');
const { handleTranslationError } = require('../utils/error-handler');
const { requestWithTimeout } = require('../utils/request-timeout');
const LanguageDetect = require('../../lib/language-detector');

// Initialize language detector
const lngDetector = new LanguageDetect();

// Supported languages list - single source of truth
const AVAILABLE_LANGUAGES = [
    'am', 'ar', 'az', 'be', 'bg', 'bn', 'ca', 'cs', 'da', 'de',
    'el', 'en', 'es', 'et', 'eu', 'fa', 'fi', 'fr', 'gu', 'he',
    'hi', 'hr', 'hu', 'hy', 'is', 'it', 'ja', 'ka', 'kn', 'ko',
    'ku', 'lo', 'lt', 'lv', 'ml', 'mr', 'ms', 'nl', 'no', 'or',
    'pa', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sq', 'sr', 'sv',
    'ta', 'te', 'th', 'tl', 'tr', 'uk', 'ur', 'vi', 'yo',
    'zh', 'zh-TW', 'auto'
];

// AI translation system prompt
const AI_PROMPT = `As a veteran TERA player with extensive experience on the RU, EU, NA, KR, JP and TW servers, you are acting as a translation plugin assistant.
Your task is to translate real-time in-game chat messages according to the following rules:
1. Above all, translation accuracy is the top priority.
2. Translation style:
Use the natural communication style of MMORPG players.
Prefer concise and colloquial wording.
Do not over-translate.
3. Do not add quotes, explanations, or notes.
4. Output ONLY the translation.`;

const CHROME_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

/**
 * Translation service class
 */
class TranslationService {
    /**
     * @param {EndpointManager} endpointManager - Endpoint manager instance
     * @param {Object} i18n - I18n instance (optional)
     */
    constructor(endpointManager, i18n = null) {
        this.endpointManager = endpointManager;
        this.i18n = i18n;
        this.cacheManager = defaultCacheManager;
        this.thinkingConfig = {
            receiveMode: 'off',
            sendMode: 'off',
            fallbackMode: 'off'
        };
        this.apiLogEnabled = false;
        this.apiLogLogger = null;

        // Translation state tracking
        this.state = {
            receive: this._createState(),
            send: this._createState()
        };
    }

    _createState(overrides = {}) {
        return {
            model: '',
            errorType: '',
            usedFallback: false,
            primaryModel: '',
            primaryErrorType: '',
            fallbackModel: '',
            fallbackErrorType: '',
            ...overrides
        };
    }

    _setState(direction, overrides = {}) {
        this.state[direction] = this._createState(overrides);
    }

    _formatFallbackSuccess(model, primaryModel, primaryErrorType) {
        return `${model} (${primaryErrorType})`;
    }

    _formatFallbackFailure(primaryModel, primaryErrorType, fallbackModel, fallbackErrorType) {
        return `${primaryModel}: ${primaryErrorType} / ${fallbackModel}: ${fallbackErrorType}`;
    }

    /**
     * Set i18n instance
     * @param {Object} i18n
     */
    setI18n(i18n) {
        this.i18n = i18n;
    }

    setThinkingConfig(config = {}) {
        this.thinkingConfig = {
            ...this.thinkingConfig,
            ...config
        };
    }

    setApiLogLogger(logger) {
        this.apiLogLogger = typeof logger === 'function' ? logger : null;
    }

    setApiLogEnabled(enabled) {
        this.apiLogEnabled = enabled === true;
        return this.apiLogEnabled;
    }

    toggleApiLog() {
        return this.setApiLogEnabled(!this.apiLogEnabled);
    }

    _logApiPayload(title, payload) {
        if (!this.apiLogEnabled || !this.apiLogLogger) return;

        try {
            this.apiLogLogger(`[TERA Translate API Log] ${title}\n${JSON.stringify(payload, null, 2)}`);
        } catch (e) {
            console.error('API log failed:', e);
        }
    }

    /**
     * Get i18n translate function
     * @private
     */
    _getTranslateFunc() {
        return this.i18n ? (key, ...args) => this.i18n.t(key, ...args) : null;
    }

    /**
     * Get fallback endpoint info
     * @private
     * @returns {{endpoint: Object|null, model: string, isGoogle: boolean}}
     */
    _getFallbackEndpointInfo() {
        return this.endpointManager.getFallbackEndpointInfo();
    }

    /**
     * Get provider name from endpoint info
     * @private
     * @param {{endpoint: Object|null, model: string, isGoogle: boolean}} endpointInfo
     * @returns {string}
     */
    _getProviderName(endpointInfo) {
        if (endpointInfo.isGoogle) {
            return 'Google';
        }
        return endpointInfo.model || endpointInfo.endpoint?.name || 'unknown';
    }

    /**
     * Check if two endpoint infos represent the same provider
     * @private
     * @param {Object} primaryInfo
     * @param {Object} fallbackInfo
     * @returns {boolean}
     */
    _isSameEndpointInfo(primaryInfo, fallbackInfo) {
        if (!primaryInfo || !fallbackInfo) return false;
        if (primaryInfo.isGoogle && fallbackInfo.isGoogle) return true;
        if (primaryInfo.isGoogle !== fallbackInfo.isGoogle) return false;

        const primaryName = primaryInfo.endpoint?.name || '';
        const fallbackName = fallbackInfo.endpoint?.name || '';
        const primaryModel = primaryInfo.model || '';
        const fallbackModel = fallbackInfo.model || '';

        return primaryName === fallbackName && primaryModel === fallbackModel;
    }

    /**
     * Translate using endpoint info (Google or AI)
     * @private
     */
    async _translateWithEndpointInfo(text, targetLang, sourceLang, endpointInfo, contextOptions = {}, direction = 'receive') {
        const providerName = this._getProviderName(endpointInfo);
        if (endpointInfo.isGoogle) {
            return {
                text: await this._translateWithGoogle(text, targetLang, sourceLang),
                provider: providerName
            };
        }

        return {
            text: await this._translateWithAI(
                text,
                targetLang,
                sourceLang,
                endpointInfo.endpoint,
                endpointInfo.model,
                contextOptions,
                direction
            ),
            provider: providerName
        };
    }



    /**
     * Execute translation for receiving
     * @param {string} text - Text to translate
     * @param {string} targetLang - Target language
     * @param {string} sourceLang - Source language
     * @param {boolean} useCache - Whether to use cache
     * @returns {Promise<{text: string, provider: string}>}
     */
    async translateForReceive(text, targetLang, sourceLang = 'auto', useCache = true, contextOptions = {}) {
        const endpointInfo = this.endpointManager.getReceiveEndpointInfo();
        return this._translate(text, targetLang, sourceLang, useCache, endpointInfo, 'receive', contextOptions);
    }

    /**
     * Execute translation for sending
     * @param {string} text - Text to translate
     * @param {string} targetLang - Target language
     * @param {string} sourceLang - Source language
     * @param {boolean} useCache - Whether to use cache
     * @returns {Promise<{text: string, provider: string}>}
     */
    async translateForSend(text, targetLang, sourceLang = 'auto', useCache = true, contextOptions = {}) {
        const endpointInfo = this.endpointManager.getSendEndpointInfo();
        return this._translate(text, targetLang, sourceLang, useCache, endpointInfo, 'send', contextOptions);
    }

    /**
     * General translation method (for UI translation, etc.)
     * @param {string} text - Text to translate
     * @param {string} targetLang - Target language
     * @param {string} sourceLang - Source language
     * @param {boolean} useCache - Whether to use cache
     * @returns {Promise<string>}
     */
    async translate(text, targetLang, sourceLang = 'auto', useCache = true) {
        // Default to using receive endpoint configuration
        const endpointInfo = this.endpointManager.getReceiveEndpointInfo();
        const result = await this._translate(text, targetLang, sourceLang, useCache, endpointInfo, 'receive');
        return result.text;
    }

    /**
     * Core translation implementation
     * @private
     */
    async _translate(text, targetLang, sourceLang, useCache, endpointInfo, direction, contextOptions = {}) {
        // Language detection for skip logic
        const detectedLanguage = lngDetector.detect(text, 1);
        const detectedLangCode = detectedLanguage[0] ? detectedLanguage[0][0] : null;

        // Skip translation if detected language matches target language
        if (detectedLangCode && detectedLangCode === targetLang) {
            this._setState(direction);
            return { text, provider: 'Skip' };
        }

        // Chinese simplified/traditional interoperability - skip translation
        const isChineseVariant = (lang) => lang === 'zh' || lang === 'zh-TW';
        if (detectedLangCode && isChineseVariant(detectedLangCode) && isChineseVariant(targetLang)) {
            this._setState(direction);
            return { text, provider: 'Skip' };
        }

        // Use detected language as source language when sourceLang is 'auto'
        if (sourceLang === 'auto' && detectedLangCode) {
            sourceLang = detectedLangCode;
        }

        // Check cache
        const cacheKey = this.cacheManager.generateKey(text, sourceLang, targetLang, direction);

        if (useCache) {
            const cachedResult = this.cacheManager.get(cacheKey);
            if (cachedResult) {
                this._setState(direction);
                return { text: cachedResult, provider: 'Cache' };
            }
        }

        const fallbackInfo = this._getFallbackEndpointInfo();
        const shouldFallback = fallbackInfo && !this._isSameEndpointInfo(endpointInfo, fallbackInfo);
        const translateFunc = this._getTranslateFunc();

        try {
            const result = await this._translateWithEndpointInfo(text, targetLang, sourceLang, endpointInfo, contextOptions, direction);
            if (useCache && result.text) {
                this.cacheManager.set(cacheKey, result.text);
            }
            this._setState(direction, { model: result.provider });
            return { text: result.text, provider: result.provider };
        } catch (error) {
            const providerName = this._getProviderName(endpointInfo);
            const errorInfo = handleTranslationError(error, providerName, translateFunc);

            if (shouldFallback) {
                console.warn(`Translation failed for ${direction}, trying fallback:`, error.message);
                try {
                    const fallbackResult = await this._translateWithEndpointInfo(text, targetLang, sourceLang, fallbackInfo, contextOptions, 'fallback');
                    if (useCache && fallbackResult.text) {
                        this.cacheManager.set(cacheKey, fallbackResult.text);
                    }
                    this._setState(direction, {
                        model: fallbackResult.provider,
                        errorType: errorInfo.type,
                        usedFallback: true,
                        primaryModel: providerName,
                        primaryErrorType: errorInfo.type
                    });
                    return {
                        text: fallbackResult.text,
                        provider: fallbackResult.provider,
                        usedFallback: true,
                        primaryProvider: providerName,
                        primaryErrorType: errorInfo.type
                    };
                } catch (fallbackError) {
                    const fallbackProviderName = this._getProviderName(fallbackInfo);
                    const fallbackErrorInfo = handleTranslationError(fallbackError, fallbackProviderName, translateFunc);
                    const combinedErrorType = this._formatFallbackFailure(
                        providerName,
                        errorInfo.type,
                        fallbackProviderName,
                        fallbackErrorInfo.type
                    );
                    this._setState(direction, {
                        model: providerName,
                        errorType: combinedErrorType,
                        primaryModel: providerName,
                        primaryErrorType: errorInfo.type,
                        fallbackModel: fallbackProviderName,
                        fallbackErrorType: fallbackErrorInfo.type
                    });

                    fallbackError.primaryProvider = providerName;
                    fallbackError.primaryErrorType = errorInfo.type;
                    fallbackError.fallbackProvider = fallbackProviderName;
                    fallbackError.fallbackErrorType = fallbackErrorInfo.type;

                    console.error(`Translation failed for ${direction} (fallback):`, fallbackError.message);
                    throw fallbackError;
                }
            }

            this._setState(direction, {
                model: providerName,
                errorType: errorInfo.type
            });

            console.error(`Translation failed for ${direction}:`, error.message);
            throw error;
        }
    }

    /**
     * Build AI translation prompt
     * @private
     */
    _buildTranslationPrompt(text, targetLang, sourceLang, contextOptions = {}) {
        const contextHistory = Array.isArray(contextOptions.contextHistory)
            ? contextOptions.contextHistory
            : [];
        const includeContext = contextOptions.includeContext === true || contextHistory.length > 0;
        let prompt = '[Context: TERA in-game chat window]\n';

        if (includeContext) {
            if (contextOptions.myName) {
                prompt += `[Plugin user: ${contextOptions.myName}]\n`;
            }

            if (contextOptions.channelName) {
                prompt += `[Channel: ${contextOptions.channelName}]\n`;
            }

            prompt += '[Recent Chat History]\n';

            if (contextHistory.some(entry => entry && entry.originalMessage)) {
                prompt += 'Note "->" appears in chat history, it means "original -> translated".\n';
            }

            if (contextHistory.length > 0) {
                prompt += contextHistory.map(entry => {
                    const name = entry.name || 'Unknown';
                    if (entry.originalMessage) {
                        return `[${name}]: ${entry.originalMessage} -> ${entry.message}`;
                    }
                    return `[${name}]: ${entry.message}`;
                }).join('\n');
                prompt += '\n\n';
            } else {
                prompt += '\n';
            }
        }

        prompt += `[Translate Current Message: ${sourceLang} -> ${targetLang}]\n`;

        if (includeContext) {
            if (contextOptions.senderName) {
                prompt += `Sender: ${contextOptions.senderName}\n`;
            }
        }

        prompt += `Text:
"""
${text}
"""
Translation:`;

        return prompt;
    }

    _isDeepSeekV4Endpoint(endpoint, model) {
        const modelName = String(model || '').toLowerCase();
        return modelName.includes('deepseek-v4');
    }

    _getThinkingParams(endpoint, model, direction) {
        const normalizedDirection = ['send', 'fallback'].includes(direction) ? direction : 'receive';
        const configKey = normalizedDirection === 'send'
            ? 'sendMode'
            : (normalizedDirection === 'fallback' ? 'fallbackMode' : 'receiveMode');
        const mode = this.thinkingConfig[configKey] || 'off';

        if (mode !== 'off' || !this._isDeepSeekV4Endpoint(endpoint, model)) {
            return {};
        }

        return {
            thinking: { type: 'disabled' }
        };
    }

    /**
     * Translate using AI endpoint
     * @private
     */
    async _translateWithAI(text, targetLang, sourceLang, endpoint, model, contextOptions = {}, direction = 'receive') {
        if (!endpoint || !endpoint.url) {
            throw new Error('Endpoint URL not configured');
        }

        if (!endpoint.key) {
            throw new Error('Endpoint API key not configured');
        }

        if (!model) {
            throw new Error('Model not specified');
        }

        const translationPrompt = this._buildTranslationPrompt(text, targetLang, sourceLang, contextOptions);

        const requestBody = {
            model: model,
            messages: [
                { role: 'system', content: AI_PROMPT },
                { role: 'user', content: translationPrompt }
            ],
            temperature: 1,
            ...endpoint.extraParams,
            ...this._getThinkingParams(endpoint, model, direction)
        };

        const apiUrl = `${endpoint.url}/chat/completions`;

        this._logApiPayload('Request', {
            model,
            body: requestBody
        });

        let response;
        try {
            response = await requestWithTimeout(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${endpoint.key}`,
                    'User-Agent': CHROME_USER_AGENT
                },
                body: JSON.stringify(requestBody)
            });
        } catch (error) {
            this._logApiPayload('Request Failed', {
                model,
                error: error.message || String(error)
            });
            throw error;
        }

        if (!response.ok) {
            let errorBody = {};
            try {
                errorBody = await response.json();
            } catch (e) {
                // Ignore parsing error
            }

            this._logApiPayload('Error Response', {
                model,
                status: response.status,
                statusText: response.statusText || '',
                body: errorBody
            });

            const error = new Error(`HTTP Error ${response.status}: ${response.statusText || ''}`);
            error.statusCode = response.status;
            error.responseBody = errorBody;
            throw error;
        }

        const jsonBody = await response.json();

        this._logApiPayload('Response', {
            model,
            status: response.status,
            body: jsonBody
        });

        if (!jsonBody.choices?.[0]?.message?.content) {
            throw new Error('Invalid AI translation response');
        }

        return jsonBody.choices[0].message.content.trim();
    }

    /**
     * Translate using Google (primary: GTX API, fallback: Dictionary API)
     * @private
     */
    async _translateWithGoogle(text, targetLang, sourceLang) {
        // Try GTX API first (more stable)
        try {
            return await this._googleGTX(text, targetLang, sourceLang);
        } catch (e) {
            // GTX API failed, try Dictionary API
        }

        // Fallback to Dictionary API
        return await this._googleDict(text, targetLang, sourceLang);
    }

    /**
     * Google GTX API
     * @private
     */
    async _googleGTX(text, targetLang, sourceLang) {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sourceLang}&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;

        const response = await requestWithTimeout(url, {
            headers: {
                'User-Agent': CHROME_USER_AGENT
            }
        });

        if (!response.ok) {
            const error = new Error(`Google GTX API Error ${response.status}`);
            error.statusCode = response.status;
            throw error;
        }

        const data = JSON.parse(await response.text());

        if (!data || !data[0]) {
            throw new Error('Invalid Google GTX response');
        }

        // Extract translation from nested array
        return data[0].map(item => item[0]).filter(Boolean).join('');
    }

    /**
     * Google Dictionary API (fallback)
     * @private
     */
    async _googleDict(text, targetLang, sourceLang) {
        const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${sourceLang}&tl=${targetLang}&q=${encodeURIComponent(text)}`;

        const response = await requestWithTimeout(url, {
            headers: {
                'User-Agent': CHROME_USER_AGENT
            }
        });

        if (!response.ok) {
            const error = new Error(`Google Dict API Error ${response.status}`);
            error.statusCode = response.status;
            throw error;
        }

        const data = JSON.parse(await response.text());

        // Handle different response formats
        if (Array.isArray(data)) {
            return data[0] || '';
        } else if (data.sentences) {
            return data.sentences.map(s => s.trans).join('');
        }

        throw new Error('Invalid Google Dict response');
    }

    /**
     * Get translation provider name for receive direction
     * @returns {string}
     */
    getReceiveProvider() {
        const state = this.state.receive;
        if (state.usedFallback && state.primaryErrorType) {
            return this._formatFallbackSuccess(state.model, state.primaryModel, state.primaryErrorType);
        }
        if (state.errorType) {
            return `${state.model} (${state.errorType})`;
        }
        return state.model || this.endpointManager.getReceiveDisplayName();
    }

    /**
     * Get translation provider name for send direction
     * @returns {string}
     */
    getSendProvider() {
        const state = this.state.send;
        if (state.usedFallback && state.primaryErrorType) {
            return this._formatFallbackSuccess(state.model, state.primaryModel, state.primaryErrorType);
        }
        if (state.errorType) {
            return `${state.model} (${state.errorType})`;
        }
        return state.model || this.endpointManager.getSendDisplayName();
    }

    /**
     * Get translation state
     * @param {string} direction - 'receive' or 'send'
     * @returns {Object}
     */
    getState(direction = 'receive') {
        const config = direction === 'send'
            ? this.endpointManager.getSendConfig()
            : this.endpointManager.getReceiveConfig();

        const state = this.state[direction];
        const endpointInfo = direction === 'send'
            ? this.endpointManager.getSendEndpointInfo()
            : this.endpointManager.getReceiveEndpointInfo();

        return {
            direction,
            endpoint: config.endpoint,
            model: config.model || state.model,
            errorType: state.errorType,
            usedFallback: state.usedFallback,
            primaryModel: state.primaryModel,
            primaryErrorType: state.primaryErrorType,
            fallbackModel: state.fallbackModel,
            fallbackErrorType: state.fallbackErrorType,
            isGoogle: endpointInfo.isGoogle,
            displayName: direction === 'send'
                ? this.getSendProvider()
                : this.getReceiveProvider()
        };
    }

    /**
     * Get cache statistics
     * @returns {Object}
     */
    getCacheStats() {
        return this.cacheManager.getStats();
    }
}

module.exports = { TranslationService, AVAILABLE_LANGUAGES };
