'use strict';

const capabilities = require('./reasoning-capabilities.json');

const DEFAULT_THINKING_MODE = 'default';
const DEFAULT_THINKING_CONFIG = Object.freeze({
    receiveMode: DEFAULT_THINKING_MODE,
    sendMode: DEFAULT_THINKING_MODE,
    fallbackMode: DEFAULT_THINKING_MODE
});
const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor']);
const normalizeModel = model => typeof model === 'string'
    ? model.trim().toLowerCase().split('/').pop()
    : '';
const normalizeMode = mode => typeof mode === 'string' && mode.trim()
    ? mode.trim().toLowerCase()
    : DEFAULT_THINKING_MODE;
const clone = value => JSON.parse(JSON.stringify(value));

function compilePatterns(patterns, kind) {
    return (patterns || []).map(pattern => {
        if (!pattern.startsWith('^') || !pattern.endsWith('$')) {
            throw new Error(`Thinking ${kind} pattern must be anchored: ${pattern}`);
        }
        return new RegExp(pattern, 'i');
    });
}

const modelIndex = new Map();
const rules = (capabilities.rules || []).map(rule => {
    const entry = { ...rule, patterns: compilePatterns(rule.patterns, 'model') };
    for (const model of rule.models || []) {
        const normalized = normalizeModel(model);
        if (normalized && !modelIndex.has(normalized)) modelIndex.set(normalized, entry);
    }
    return entry;
});
const interfaces = (capabilities.interfaces || []).map(api => ({
    ...api, hostPatterns: compilePatterns(api.hostPatterns, 'interface host')
}));

function identifyInterface(endpoint) {
    if (!endpoint || typeof endpoint.url !== 'string') return null;
    let host;
    try { host = new URL(endpoint.url).hostname.toLowerCase(); } catch (_) { return null; }
    return interfaces.find(item => (item.hosts || []).some(candidate => candidate.toLowerCase() === host)) ||
        interfaces.find(item => item.hostPatterns.some(pattern => pattern.test(host))) || null;
}

function resolveControl({ endpoint, model, mode } = {}) {
    if (endpoint && endpoint.builtin === true && (capabilities.excludedProviderIds || []).includes(endpoint.providerId)) {
        return { rule: null, control: null, options: [], mode: DEFAULT_THINKING_MODE, note: '' };
    }
    const name = normalizeModel(model);
    const rule = modelIndex.get(name) || (name && rules.find(item => item.patterns.some(pattern => pattern.test(name))));
    if (!rule) return { rule: null, control: null, options: [], mode: DEFAULT_THINKING_MODE, note: '' };

    const requested = normalizeMode(mode);
    const unsupportedNote = requested === DEFAULT_THINKING_MODE
        ? 'thinkingInterfaceUnsupportedNote' : 'thinkingModeUnsupportedNote';
    const api = identifyInterface(endpoint);
    const override = api && rule.overrides && rule.overrides[api.id];
    const nativeInterface = api && api.id === rule.interface &&
        (!Array.isArray(api.families) || api.families.includes(rule.family));
    if (api && !nativeInterface && !override) {
        return { rule, control: null, options: [DEFAULT_THINKING_MODE], mode: DEFAULT_THINKING_MODE,
            note: unsupportedNote };
    }
    const profile = override && override.profile && capabilities.profiles && capabilities.profiles[override.profile];
    if (override && override.profile && !profile) {
        return { rule, control: null, options: [DEFAULT_THINKING_MODE], mode: DEFAULT_THINKING_MODE,
            note: unsupportedNote };
    }
    // A protocol profile replaces native parameters; only explicit override fields take precedence over it.
    const control = { ...rule, ...profile, ...override };
    const parameters = control.parameters || {};
    const options = [DEFAULT_THINKING_MODE, ...(control.options || []).filter(option =>
        option !== DEFAULT_THINKING_MODE && typeof option === 'string' &&
        owns(parameters, option) && parameters[option] && typeof parameters[option] === 'object')];
    const available = [...new Set(options)];
    const supported = available.includes(requested);
    return {
        rule, control, options: available,
        mode: supported ? requested : DEFAULT_THINKING_MODE,
        note: supported ? (control.note || '') : 'thinkingModeUnsupportedNote'
    };
}

function getThinkingCapability(options = {}) {
    const resolved = resolveControl(options);
    return {
        matched: !!resolved.rule,
        options: resolved.options.slice(),
        effectiveMode: resolved.mode,
        note: resolved.note,
        ruleId: resolved.rule ? resolved.rule.id : ''
    };
}

function pathParts(path) {
    if (typeof path !== 'string' || !path) throw new Error('Invalid thinking parameter path');
    const parts = path.split('.');
    if (parts.some(part => !part || unsafeKeys.has(part))) {
        throw new Error(`Unsafe thinking parameter path: ${path}`);
    }
    return parts;
}

function readPath(object, path) {
    let current = object;
    for (const part of pathParts(path)) {
        if (!current || typeof current !== 'object' || !owns(current, part)) return undefined;
        current = current[part];
    }
    return current;
}

function setPath(object, path, value) {
    const parts = pathParts(path);
    let current = object;
    for (const part of parts.slice(0, -1)) {
        if (!owns(current, part) || !current[part] || typeof current[part] !== 'object' || Array.isArray(current[part])) {
            current[part] = {};
        }
        current = current[part];
    }
    current[parts[parts.length - 1]] = clone(value);
}

function deletePath(object, path) {
    const parts = pathParts(path);
    const parents = [];
    let current = object;
    for (const part of parts.slice(0, -1)) {
        if (!current || typeof current !== 'object' || !owns(current, part)) return;
        parents.push([current, part]);
        current = current[part];
    }
    const leaf = parts[parts.length - 1];
    if (!current || typeof current !== 'object' || !owns(current, leaf)) return;
    delete current[leaf];
    // Remove only containers emptied by this deletion, leaving unrelated sibling fields intact.
    for (let index = parents.length - 1; index >= 0; index--) {
        const [parent, key] = parents[index];
        if (!parent[key] || typeof parent[key] !== 'object' || Object.keys(parent[key]).length) break;
        delete parent[key];
    }
}

function ensureOutputLimit(body, limit, mode) {
    if (!limit || !Array.isArray(limit.options) || !limit.options.includes(mode)) return;
    let present = false;
    const validate = (field, value) => {
        if (!Number.isSafeInteger(value) || value <= limit.minimumExclusive) {
            throw new Error(`Thinking budget requires ${field} to be an integer greater than ${limit.minimumExclusive}`);
        }
    };
    for (const field of limit.fields || []) {
        const value = readPath(body, field);
        if (value === undefined) continue;
        present = true;
        validate(field, value);
    }
    if (!present) {
        validate(limit.defaultField, limit.defaultValue);
        setPath(body, limit.defaultField, limit.defaultValue);
    }
}

function isThinkingEnabled(body, control) {
    const parameters = control.parameters || {};
    const matches = values => Object.keys(values).length > 0 && Object.entries(values)
        .every(([path, value]) => readPath(body, path) === value);
    if (matches(parameters.off || {})) return false;
    const offPaths = Object.keys(parameters.off || {});
    // Manual controls can use a declared protocol mapping that is not shown as a UI option.
    for (const option of Object.keys(parameters)) {
        if (option === DEFAULT_THINKING_MODE || option === 'off') continue;
        const values = parameters[option] || {};
        const shared = Object.entries(values).filter(([path]) => offPaths.includes(path));
        // Shared control paths identify the state without requiring an exact budget preset.
        if (matches(shared.length ? Object.fromEntries(shared) : values)) return true;
    }
    return control.defaultThinking === true;
}

function applyThinkingControl(body, options = {}) {
    const result = clone(body);
    const resolved = resolveControl(options);
    if (!resolved.control) return result;
    const { control, mode } = resolved;
    const thinking = mode === DEFAULT_THINKING_MODE ? isThinkingEnabled(result, control) : mode !== 'off';
    if (mode !== DEFAULT_THINKING_MODE) {
        for (const path of control.clearPaths || []) deletePath(result, path);
        for (const [path, value] of Object.entries(control.parameters[mode] || {})) setPath(result, path, value);
        ensureOutputLimit(result, control.outputLimit, mode);
    }
    for (const path of control.omitAlways || []) deletePath(result, path);
    if (thinking) {
        for (const path of control.omitWhenThinking || []) deletePath(result, path);
    }
    for (const [presentPath, omitPaths] of Object.entries(control.omitWhenPresent || {})) {
        if (readPath(result, presentPath) !== undefined) {
            for (const path of omitPaths) deletePath(result, path);
        }
    }
    return result;
}

module.exports = {
    getThinkingCapability,
    applyThinkingControl,
    DEFAULT_THINKING_MODE,
    DEFAULT_THINKING_CONFIG
};
