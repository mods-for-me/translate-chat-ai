'use strict';

const {
    requestWithTimeout, CHROME_USER_AGENT, ensureControl, assertActiveControl,
    getRemainingTime, isCancelledError, createApiLogger, reportApiFailure,
    readJSONResponse, runWithTimeout, createCancelledError
} = require('../../utils/request-timeout');
const { toGoogleLanguageCode } = require('../../utils/language-codes');

function googleHTTPError(provider, response) {
    const error = new Error(`${provider} API Error ${response.status}`);
    error.statusCode = response.status;
    return error;
}

function destroyErrorBody(response) {
    try { response.body?.destroy?.(); } catch (_) {}
}

function readErrorBody(response, control, log, errorReads, release) {
    let logged = false;
    let stopped = false;
    let destroyed = false;
    let finished = false;
    let rejectStopped;
    const emit = (_title, payload) => {
        if (logged || stopped) return;
        logged = true;
        log('Error Response', { ...payload, status: response.status, statusText: response.statusText || '' });
    };
    const unavailable = error => emit('Error Response', {
        bodyUnavailable: true,
        message: String(error?.message || error).replace(/https?:\/\/[^\s"'<>]+/gi, '[URL]'),
        type: error?.type || error?.name,
        code: error?.code
    });
    const cleanup = error => {
        if (destroyed) return;
        destroyed = true;
        if (typeof release === 'function') {
            try { release(error); } catch (_) {}
        } else destroyErrorBody(response);
    };
    const stoppedRead = new Promise((resolve, reject) => { rejectStopped = reject; });
    stoppedRead.catch(() => {});
    const read = {
        stop() {
            if (finished || stopped) return;
            const error = createCancelledError('Google error response diagnostic stopped');
            unavailable(error);
            stopped = true;
            rejectStopped(error);
            cleanup(error);
        },
        done: null
    };
    // Consume once in the existing budget, without holding up the Dict request.
    // The local stop promise also works when AbortController is unavailable.
    read.done = runWithTimeout(diagnosticControl => {
        let originalTimeout;
        let restoreTimeout = false;
        try {
            if (typeof response.timeout === 'number') {
                originalTimeout = response.timeout;
                restoreTimeout = true;
                response.timeout = 0;
            }
        } catch (_) {}
        let bodyRead;
        try {
            // node-fetch creates its own timer synchronously in text(). Our
            // existing diagnostic budget already bounds this same body read.
            bodyRead = readJSONResponse(response, diagnosticControl, emit);
        } finally {
            if (restoreTimeout) {
                try { response.timeout = originalTimeout; } catch (_) {}
            }
        }
        return Promise.race([bodyRead, stoppedRead]);
    }, getRemainingTime(control), control).catch(error => {
        unavailable(error);
        cleanup(error);
    }).then(() => {
        finished = true;
        if (errorReads) errorReads.delete(read);
    });
    if (errorReads) errorReads.add(read);
}

async function readGoogleResponse(response, control, log) {
    const rawBody = await response.text();
    assertActiveControl(control);
    const status = { status: response.status, statusText: response.statusText || '' };
    let body;
    try {
        body = JSON.parse(rawBody);
    } catch (error) {
        log('Response', { ...status, rawBody, parseError: error.message });
        throw error;
    }
    log('Response', { ...status, body });
    return body;
}

async function gtx({ text, targetLang, sourceLang = 'auto', control, logApiPayload }, errorReads) {
    const log = createApiLogger(logApiPayload, { provider: 'Google GTX' });
    try {
        control = ensureControl(control);
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${toGoogleLanguageCode(sourceLang)}&tl=${toGoogleLanguageCode(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
        log('Request', { body: { client: 'gtx', sl: toGoogleLanguageCode(sourceLang), tl: toGoogleLanguageCode(targetLang), dt: 't', q: text } });
        let errorResponse;
        let releaseErrorResponse;
        const result = await requestWithTimeout(url, {
            headers: { 'User-Agent': CHROME_USER_AGENT }
        }, getRemainingTime(control), async (response, release) => {
            assertActiveControl(control);
            if (!response.ok) {
                if (typeof logApiPayload !== 'function') throw googleHTTPError('Google GTX', response);
                errorResponse = response;
                releaseErrorResponse = release;
                return null;
            }
            const data = await readGoogleResponse(response, control, log);
            if (!data || !Array.isArray(data[0])) throw new Error('Invalid Google GTX response');
            return data[0].map(item => item[0]).filter(Boolean).join('');
        }, control);
        if (errorResponse) {
            readErrorBody(errorResponse, control, log, errorReads, releaseErrorResponse);
            throw googleHTTPError('Google GTX', errorResponse);
        }
        assertActiveControl(control);
        return result;
    } catch (error) {
        throw reportApiFailure(log, error, control);
    }
}

async function dict({ text, targetLang, sourceLang = 'auto', control, logApiPayload }, errorReads) {
    const log = createApiLogger(logApiPayload, { provider: 'Google Dict' });
    try {
        control = ensureControl(control);
        const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${toGoogleLanguageCode(sourceLang)}&tl=${toGoogleLanguageCode(targetLang)}&q=${encodeURIComponent(text)}`;
        log('Request', { body: { client: 'dict-chrome-ex', sl: toGoogleLanguageCode(sourceLang), tl: toGoogleLanguageCode(targetLang), q: text } });
        let errorResponse;
        let releaseErrorResponse;
        const result = await requestWithTimeout(url, {
            headers: { 'User-Agent': CHROME_USER_AGENT }
        }, getRemainingTime(control), async (response, release) => {
            assertActiveControl(control);
            if (!response.ok) {
                if (typeof logApiPayload !== 'function') throw googleHTTPError('Google Dict', response);
                errorResponse = response;
                releaseErrorResponse = release;
                return null;
            }
            const data = await readGoogleResponse(response, control, log);
            if (Array.isArray(data)) return data[0] || '';
            if (Array.isArray(data?.sentences)) return data.sentences.map(sentence => sentence.trans).join('');
            throw new Error('Invalid Google Dict response');
        }, control);
        if (errorResponse) {
            readErrorBody(errorResponse, control, log, errorReads, releaseErrorResponse);
            throw googleHTTPError('Google Dict', errorResponse);
        }
        assertActiveControl(control);
        return result;
    } catch (error) {
        throw reportApiFailure(log, error, control);
    }
}

async function translate(options) {
    let control;
    try {
        control = ensureControl(options.control);
    } catch (error) {
        throw reportApiFailure(createApiLogger(options.logApiPayload, { provider: 'Google GTX' }), error, options.control);
    }
    const errorReads = new Set();
    try {
        try {
            const result = await gtx({ ...options, control }, errorReads);
            assertActiveControl(control);
            return result;
        } catch (error) {
            assertActiveControl(control);
            if (isCancelledError(error)) throw error;
        }
        const result = await dict({ ...options, control }, errorReads);
        assertActiveControl(control);
        return result;
    } finally {
        // Waiting for these stopped diagnostics never waits for their body reader.
        await Promise.all([...errorReads].map(read => { read.stop(); return read.done; }));
    }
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
