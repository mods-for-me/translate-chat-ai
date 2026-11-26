'use strict';

const { normalizeLanguageCode, normalizeTranslationOptions } = require('../../utils/language-codes');
const { CHROME_USER_AGENT, ensureControl, requestJSON, createApiLogger, reportApiFailure } = require('../../utils/request-timeout');
const { responseError, unsupportedTarget, translationText } = require('../../utils/error-handler');

const URL_BASE = 'https://webapi.laratranslate.com/translate/segmented';
const LANGUAGE_ALIASES = new Map([['zh-Hans', 'zh-CN'], ['zh-Hant', 'zh-TW'], ['no', 'nb-NO']]);
const UNSUPPORTED_TARGETS = new Set(['ku', 'sr']);

function mapLanguageCode(language, role = 'target') {
    language = normalizeLanguageCode(language);
    if (role === 'source' && language === 'auto') return '';
    return LANGUAGE_ALIASES.get(language) || language;
}

async function translate(options) {
    const log = createApiLogger(options.logApiPayload, { provider: 'Lara' });
    let control = options.control;
    try {
        const { text, sourceLang, targetLang } = normalizeTranslationOptions(options);
        control = ensureControl(control);
        if (UNSUPPORTED_TARGETS.has(targetLang)) throw unsupportedTarget('Lara', targetLang);
        const requestBody = {
            q: text,
            source: mapLanguageCode(sourceLang, 'source'),
            target: mapLanguageCode(targetLang),
            source_hint: '',
            style: 'faithful',
            content_type: 'text/plain',
            adapt_to: [],
            glossaries: [],
            instructions: []
        };
        log('Request', { body: requestBody });
        const body = await requestJSON(URL_BASE, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Lara-Client': 'Webapp',
                'User-Agent': CHROME_USER_AGENT
            },
            body: JSON.stringify(requestBody)
        }, control, 'Lara', log);
        if (body?.status !== 200) throw responseError('Lara', body, body?.status);
        const translations = body?.content?.translations;
        if (!Array.isArray(translations) || !translations.length || translations.some(item => typeof item?.translation !== 'string' || !item.translation.trim())) {
            throw new Error('Invalid Lara translation response');
        }
        return translationText(translations.map(item => item.translation).join(''), 'Lara');
    } catch (error) {
        throw reportApiFailure(log, error, control);
    }
}

module.exports = {
    providerId: 'lara',
    displayNameKey: 'laraTranslate',
    displayName: 'Lara',
    supportsModels: false,
    builtin: { name: 'lara', url: URL_BASE, key: '', models: [], extraParams: {} },
    mapLanguageCode,
    translate
};
