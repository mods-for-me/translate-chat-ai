'use strict';

const { normalizeLanguageCode, normalizeTranslationOptions } = require('../../utils/language-codes');
const { ensureControl, requestJSON, assertActiveControl, createApiLogger, reportApiFailure } = require('../../utils/request-timeout');
const { unsupportedTarget, translationText } = require('../../utils/error-handler');

const MAX_REQUEST_BYTES = 128 * 1024;

function normalizeBaseUrl(value) {
    if (typeof value !== 'string' || !/^https:\/\/api(?:-free)?\.deepl\.com(?::443)?\/?$/i.test(value.trim())) {
        throw new Error('Invalid DeepL API base URL');
    }
    return new URL(value.trim()).origin;
}

function mapLanguageCode(language, role = 'target') {
    const code = normalizeLanguageCode(language).toUpperCase();
    if (code === 'AUTO') {
        if (role === 'source') return undefined;
        throw unsupportedTarget('DeepL', language);
    }
    if (code === 'NO') return 'NB';
    if (role === 'source') {
        if (['ZH', 'ZH-HANS', 'ZH-HANT', 'ZH-TW'].includes(code)) return 'ZH';
        if (['EN-US', 'EN-GB'].includes(code)) return 'EN';
        if (['PT-PT', 'PT-BR'].includes(code)) return 'PT';
    } else {
        if (code === 'EN') return 'EN-US';
        if (code === 'PT') return 'PT-PT';
        if (code === 'ZH') return 'ZH-HANS';
        if (code === 'ZH-TW') return 'ZH-HANT';
    }
    return code;
}

function oversizedRequest() {
    const error = new Error('DeepL request body exceeds 128 KiB');
    error.statusCode = 413;
    return error;
}

function buildRequestBody(text, sourceLang, targetLang, contextOptions) {
    const body = { text: [text], target_lang: mapLanguageCode(targetLang) };
    const source = mapLanguageCode(sourceLang, 'source');
    if (source) body.source_lang = source;

    const baseBytes = Buffer.byteLength(JSON.stringify(body), 'utf8');
    if (baseBytes > MAX_REQUEST_BYTES) throw oversizedRequest();

    const history = Array.isArray(contextOptions?.contextHistory) ? contextOptions.contextHistory : [];
    const retained = [];
    let usedBytes = baseBytes + Buffer.byteLength(',"context":""', 'utf8');
    // Count JSON escapes once per entry and keep the newest continuous history suffix.
    for (let index = history.length - 1; index >= 0; index--) {
        const entry = history[index];
        if (!entry || typeof entry.message !== 'string' || !entry.message.trim()) continue;
        const name = typeof entry.name === 'string' && entry.name ? entry.name : 'Unknown';
        const original = typeof entry.originalMessage === 'string' && entry.originalMessage
            ? `${entry.originalMessage} -> ` : '';
        const line = `[${name}]: ${original}${entry.message}`;
        const addedBytes = Buffer.byteLength(JSON.stringify(line), 'utf8') - 2 + (retained.length ? 2 : 0);
        if (usedBytes + addedBytes > MAX_REQUEST_BYTES) break;
        usedBytes += addedBytes;
        retained.push(line);
    }
    if (retained.length) body.context = retained.reverse().join('\n');

    const serialized = JSON.stringify(body);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_REQUEST_BYTES) throw oversizedRequest();
    return { body, serialized };
}

async function translate(options) {
    const log = createApiLogger(options.logApiPayload, { provider: 'DeepL' });
    let control = options.control;
    try {
        control = ensureControl(control);
        const { text, sourceLang, targetLang } = normalizeTranslationOptions(options);
        const baseUrl = normalizeBaseUrl(options.endpoint?.url);
        const key = typeof options.endpoint?.key === 'string' ? options.endpoint.key.trim() : '';
        if (!key) throw new Error('Endpoint API key not configured');

        const { body, serialized } = buildRequestBody(text, sourceLang, targetLang, options.contextOptions);
        log('Request', { body });
        const response = await requestJSON(`${baseUrl}/v2/translate`, {
            method: 'POST',
            redirect: 'error',
            headers: { 'Content-Type': 'application/json', 'Authorization': `DeepL-Auth-Key ${key}` },
            body: serialized
        }, control, 'DeepL', log);
        assertActiveControl(control);
        if (!Array.isArray(response?.translations) || response.translations.length !== 1) {
            throw new Error('Invalid DeepL translation response');
        }
        return translationText(response.translations[0]?.text, 'DeepL');
    } catch (error) {
        throw reportApiFailure(log, error, control);
    }
}

module.exports = {
    providerId: 'deepl',
    displayName: 'DeepL',
    supportsModels: false,
    supportsContext: true,
    normalizeBaseUrl,
    mapLanguageCode,
    translate
};
