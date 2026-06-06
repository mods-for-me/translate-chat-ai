'use strict';

const request = require('node-fetch');

const TRANSLATION_REQUEST_TIMEOUT_MS = 90000;
const TRANSLATION_REQUEST_TIMEOUT_CODE = 'TRANSLATION_REQUEST_TIMEOUT';

function createTimeoutError(timeoutMs) {
  const error = new Error(`Translation request timed out after ${timeoutMs}ms`);
  error.code = TRANSLATION_REQUEST_TIMEOUT_CODE;
  error.timeoutMs = timeoutMs;
  return error;
}

function isTimeoutError(error) {
  return error && (
    error.code === TRANSLATION_REQUEST_TIMEOUT_CODE ||
    error.name === 'AbortError' ||
    error.type === 'request-timeout' ||
    error.code === 'ETIMEDOUT' ||
    (error.cause && error.cause.code === 'ETIMEDOUT')
  );
}

async function requestWithTimeout(url, options = {}, timeoutMs = TRANSLATION_REQUEST_TIMEOUT_MS) {
  const timeout = Number(timeoutMs) > 0 ? Number(timeoutMs) : TRANSLATION_REQUEST_TIMEOUT_MS;
  const fetchOptions = { ...options, timeout };
  const AbortControllerImpl = typeof AbortController !== 'undefined' ? AbortController : null;
  let timer = null;

  if (AbortControllerImpl && !fetchOptions.signal) {
    const controller = new AbortControllerImpl();
    fetchOptions.signal = controller.signal;
    timer = setTimeout(() => controller.abort(), timeout);
  }

  try {
    return await request(url, fetchOptions);
  } catch (error) {
    if (isTimeoutError(error)) {
      throw createTimeoutError(timeout);
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

module.exports = {
  requestWithTimeout,
  TRANSLATION_REQUEST_TIMEOUT_CODE,
  TRANSLATION_REQUEST_TIMEOUT_MS
};
