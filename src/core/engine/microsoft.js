'use strict';

const { normalizeLanguageCode, normalizeTranslationOptions } = require('../../utils/language-codes');
const { CHROME_USER_AGENT, ensureControl, requestJSON, createApiLogger, reportApiFailure } = require('../../utils/request-timeout');
const { translationText } = require('../../utils/error-handler');

const URL_BASE = 'https://edge.microsoft.com/translate/translatetext';
const LANGUAGE_ALIASES = new Map([['no', 'nb'], ['tl', 'fil'], ['sr', 'sr-Cyrl']]);
const ESCAPED = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

function escapeHTML(text) {
    return text.replace(/[&<>"']/g, character => ESCAPED[character]);
}

function decodeHTML(text) {
    return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (entity, name) => {
        if (name[0] !== '#') return ENTITIES[name.toLowerCase()];
        const hexadecimal = name[1].toLowerCase() === 'x';
        const code = parseInt(name.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
        if (code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return entity;
        return String.fromCodePoint(code);
    });
}

function mapLanguageCode(language, role = 'target') {
    language = normalizeLanguageCode(language);
    if (role === 'source' && language === 'auto') return '';
    return LANGUAGE_ALIASES.get(language) || language;
}

async function translate(options) {
    const log = createApiLogger(options.logApiPayload, { provider: 'Microsoft' });
    let control = options.control;
    try {
        const { text, sourceLang, targetLang } = normalizeTranslationOptions(options);
        control = ensureControl(control);
        const url = new URL(URL_BASE);
        url.searchParams.set('from', mapLanguageCode(sourceLang, 'source'));
        url.searchParams.set('to', mapLanguageCode(targetLang));
        url.searchParams.set('isEnterpriseClient', 'false');
        const requestBody = [escapeHTML(text)];
        log('Request', { parameters: Object.fromEntries(url.searchParams), body: requestBody });
        const body = await requestJSON(url.toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'User-Agent': CHROME_USER_AGENT },
            body: JSON.stringify(requestBody)
        }, control, 'Microsoft', log);
        const result = translationText(body?.[0]?.translations?.[0]?.text, 'Microsoft');
        return translationText(decodeHTML(result), 'Microsoft');
    } catch (error) {
        throw reportApiFailure(log, error, control);
    }
}

module.exports = {
    providerId: 'microsoft',
    displayNameKey: 'microsoftTranslate',
    displayName: 'Microsoft',
    supportsModels: false,
    builtin: { name: 'microsoft', url: URL_BASE, key: '', models: [], extraParams: {} },
    mapLanguageCode,
    translate
};
