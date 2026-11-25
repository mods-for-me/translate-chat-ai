'use strict';

const {
    requestWithTimeout, CHROME_USER_AGENT, ensureControl, readErrorJSON, httpError,
    assertActiveControl, getRemainingTime
} = require('../../utils/request-timeout');
const { normalizeLanguageCode, normalizeTranslationOptions } = require('../../utils/language-codes');

const AI_PROMPT = `As a veteran TERA player with extensive experience on the RU, EU, NA, KR, JP and TW servers, you are acting as a translation plugin assistant.
Your task is to translate real-time in-game chat messages according to the following rules:
1. Above all, translation accuracy is the top priority.
2. Translation style:
Use the natural communication style of MMORPG players.
Prefer concise and colloquial wording.
Do not over-translate.
3. Do not add quotes, explanations, or notes.
4. Output ONLY the translation.`;

function buildTranslationPrompt(text, targetLang, sourceLang, contextOptions = {}) {
    targetLang = normalizeLanguageCode(targetLang);
    sourceLang = normalizeLanguageCode(sourceLang);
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

function getThinkingParams(model, direction = 'receive', thinkingConfig = {}) {
    const normalizedDirection = ['send', 'fallback'].includes(direction) ? direction : 'receive';
    const configKey = normalizedDirection === 'send'
        ? 'sendMode'
        : (normalizedDirection === 'fallback' ? 'fallbackMode' : 'receiveMode');
    const mode = thinkingConfig[configKey] || 'off';
    const isDeepSeekV4Model = String(model || '').toLowerCase().includes('deepseek-v4');

    if (mode !== 'off' || !isDeepSeekV4Model) {
        return {};
    }

    return {
        thinking: { type: 'disabled' }
    };
}

function createMessages(options) {
    const { text, sourceLang, targetLang } = normalizeTranslationOptions(options);
    return [
        { role: 'system', content: AI_PROMPT },
        { role: 'user', content: buildTranslationPrompt(text, targetLang, sourceLang, options.contextOptions) }
    ];
}

// Bilibili shares this request protocol and applies its fixed parameters last.
async function translateChat(options, fixedParams = {}, parseContent = value => value, userAgent = CHROME_USER_AGENT) {
    const { endpoint, model, logApiPayload = () => {} } = options;
    const control = ensureControl(options.control);
    if (!endpoint || !endpoint.url) throw new Error('Endpoint URL not configured');
    if (!endpoint.key) throw new Error('Endpoint API key not configured');
    if (!model) throw new Error('Model not specified');

    const messages = options.messages === undefined ? createMessages(options) : options.messages;
    const thinkingParams = options.thinkingParams === undefined
        ? getThinkingParams(model, options.direction, options.thinkingConfig)
        : options.thinkingParams;
    const requestBody = {
        model,
        messages,
        temperature: 1,
        ...endpoint.extraParams,
        ...thinkingParams,
        ...fixedParams
    };
    logApiPayload('Request', { model, body: requestBody });

    try {
        const result = await requestWithTimeout(`${endpoint.url}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${endpoint.key}`,
                'User-Agent': userAgent
            },
            body: JSON.stringify(requestBody)
        }, getRemainingTime(control), async response => {
            assertActiveControl(control);
            if (!response.ok) {
                const body = await readErrorJSON(response, control);
                logApiPayload('Error Response', { model, status: response.status, statusText: response.statusText || '', body });
                throw httpError('', response, body);
            }
            const body = await response.json();
            assertActiveControl(control);
            logApiPayload('Response', { model, status: response.status, body });
            const content = parseContent(body.choices?.[0]?.message?.content);
            if (typeof content !== 'string' || !content.trim()) throw new Error('Invalid AI translation response');
            return content.trim();
        }, control);
        assertActiveControl(control);
        return result;
    } catch (error) {
        assertActiveControl(control);
        logApiPayload('Request Failed', { model, error: error.message || String(error) });
        throw error;
    }
}

module.exports = {
    providerId: 'ai',
    displayName: 'AI',
    supportsModels: true,
    translate: options => translateChat(options),
    translateChat
};
