'use strict';

const {
    requestWithTimeout, CHROME_USER_AGENT, ensureControl, assertActiveControl,
    getRemainingTime, isCancelledError
} = require('../../utils/request-timeout');
const { toGoogleLanguageCode } = require('../../utils/language-codes');

async function gtx({ text, targetLang, sourceLang = 'auto', control }) {
    control = ensureControl(control);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${toGoogleLanguageCode(sourceLang)}&tl=${toGoogleLanguageCode(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
    const result = await requestWithTimeout(url, {
        headers: { 'User-Agent': CHROME_USER_AGENT }
    }, getRemainingTime(control), async response => {
        assertActiveControl(control);
        if (!response.ok) {
            const error = new Error(`Google GTX API Error ${response.status}`);
            error.statusCode = response.status;
            throw error;
        }
        const body = await response.text();
        assertActiveControl(control);
        const data = JSON.parse(body);
        if (!data || !Array.isArray(data[0])) throw new Error('Invalid Google GTX response');
        return data[0].map(item => item[0]).filter(Boolean).join('');
    }, control);
    assertActiveControl(control);
    return result;
}

async function dict({ text, targetLang, sourceLang = 'auto', control }) {
    control = ensureControl(control);
    const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${toGoogleLanguageCode(sourceLang)}&tl=${toGoogleLanguageCode(targetLang)}&q=${encodeURIComponent(text)}`;
    const result = await requestWithTimeout(url, {
        headers: { 'User-Agent': CHROME_USER_AGENT }
    }, getRemainingTime(control), async response => {
        assertActiveControl(control);
        if (!response.ok) {
            const error = new Error(`Google Dict API Error ${response.status}`);
            error.statusCode = response.status;
            throw error;
        }
        const body = await response.text();
        assertActiveControl(control);
        const data = JSON.parse(body);
        if (Array.isArray(data)) return data[0] || '';
        if (Array.isArray(data?.sentences)) return data.sentences.map(sentence => sentence.trans).join('');
        throw new Error('Invalid Google Dict response');
    }, control);
    assertActiveControl(control);
    return result;
}

async function translate(options) {
    const control = ensureControl(options.control);
    try {
        const result = await gtx({ ...options, control });
        assertActiveControl(control);
        return result;
    } catch (error) {
        assertActiveControl(control);
        if (isCancelledError(error)) throw error;
    }
    const result = await dict({ ...options, control });
    assertActiveControl(control);
    return result;
}

module.exports = {
    providerId: 'google',
    displayNameKey: 'googleTranslate',
    displayName: 'Google',
    supportsModels: false,
    mapLanguageCode: toGoogleLanguageCode,
    translate,
    gtx,
    dict
};
