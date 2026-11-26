'use strict';

const { randomBytes } = require('crypto');
const { normalizeLanguageCode, normalizeTranslationOptions } = require('../../utils/language-codes');
const { CHROME_USER_AGENT, ensureControl, requestJSON, assertActiveControl, createApiLogger, reportApiFailure } = require('../../utils/request-timeout');
const { responseError, translationText } = require('../../utils/error-handler');

const URL_BASE = 'https://translate.alibaba.com';
const LANGUAGE_ALIASES = new Map([['zh-Hans', 'zh'], ['zh-Hant', 'zh-tw']]);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

function decodeHTML(text) {
    return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (entity, name) => {
        if (name[0] !== '#') return ENTITIES[name.toLowerCase()];
        const hexadecimal = name[1].toLowerCase() === 'x';
        const code = parseInt(name.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
        if (code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return entity;
        return String.fromCodePoint(code);
    });
}

function mapLanguageCode(language) {
    language = normalizeLanguageCode(language);
    return LANGUAGE_ALIASES.get(language) || language;
}

async function translate(options) {
    const log = createApiLogger(options.logApiPayload, { provider: 'Alibaba' });
    let control = options.control;
    try {
        const { text, sourceLang, targetLang } = normalizeTranslationOptions(options);
        control = ensureControl(control);
        const headers = { 'User-Agent': CHROME_USER_AGENT, 'Referer': `${URL_BASE}/`, 'Origin': URL_BASE };
        const csrf = await requestJSON(`${URL_BASE}/api/translate/csrftoken`, { headers }, control, 'Alibaba');
        if (typeof csrf?.token !== 'string' || !/^[A-Za-z0-9-]{1,128}$/.test(csrf.token) ||
            typeof csrf.headerName !== 'string' || !/^X-[A-Za-z0-9_-]{1,80}$/i.test(csrf.headerName)) {
            throw new Error('Invalid Alibaba session response');
        }
        assertActiveControl(control);
        const boundary = `----TranslateChat${randomBytes(16).toString('hex')}`;
        const fields = {
            query: text,
            srcLang: mapLanguageCode(sourceLang),
            tgtLang: mapLanguageCode(targetLang),
            domain: 'general',
            _csrf: csrf.token
        };
        const multipart = Object.keys(fields).map(name =>
            `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${fields[name]}\r\n`
        ).join('') + `--${boundary}--\r\n`;
        log('Request', { body: { query: fields.query, srcLang: fields.srcLang, tgtLang: fields.tgtLang, domain: fields.domain } });
        const body = await requestJSON(`${URL_BASE}/api/translate/text`, {
            method: 'POST',
            headers: { ...headers, [csrf.headerName]: csrf.token, 'Content-Type': `multipart/form-data; boundary=${boundary}` },
            body: multipart
        }, control, 'Alibaba', log);
        if (body?.success !== true) throw responseError('Alibaba', body, body?.code);
        const result = translationText(body?.data?.translateText, 'Alibaba');
        return translationText(decodeHTML(result), 'Alibaba');
    } catch (error) {
        throw reportApiFailure(log, error, control);
    }
}

module.exports = {
    providerId: 'alibaba',
    displayNameKey: 'alibabaTranslate',
    displayName: 'Alibaba Web',
    supportsModels: false,
    builtin: { name: 'alibaba', url: URL_BASE, key: '', models: [], extraParams: {} },
    mapLanguageCode,
    translate
};
