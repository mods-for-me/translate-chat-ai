/**
 * endpoint-manager.js
 * 
 * API Endpoint Manager - Follows Linux philosophy, modularly manages translation API endpoints
 * 
 * Responsibilities:
 * - Manage user-defined and built-in API endpoints (name, URL, key, models)
 * - Provide independent endpoint configurations for receive and send directions
 * - Persist endpoint configurations
 */

'use strict';

const request = require('node-fetch');
const { getEngine, listBuiltinEngines } = require('../core/translation-service');
const { CONTEXT_MAX_MESSAGES_LIMIT, clampContextMaxMessages } = require('./context-manager');

const CHROME_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

function isBuiltinEndpointName(name, baseName) {
    if (typeof name !== 'string') return false;
    const normalizedName = name.trim().toLowerCase();
    const alias = `builtin:${baseName}`;
    return normalizedName === baseName || normalizedName === alias ||
        (normalizedName.startsWith(`${alias}-`) && /^\d+$/.test(normalizedName.slice(alias.length + 1)));
}

function freezeBuiltinValue(value) {
    if (Array.isArray(value)) return Object.freeze(value.map(freezeBuiltinValue));
    if (value && typeof value === 'object') {
        return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, freezeBuiltinValue(item)])));
    }
    return value;
}

function isSavedContextMaxMessages(value) {
    return Number.isInteger(value) && value >= 0 && value <= CONTEXT_MAX_MESSAGES_LIMIT;
}

/**
 * Endpoint data structure
 * @typedef {Object} Endpoint
 * @property {string} name - Endpoint name used in direction configurations
 * @property {string} url - API base URL (v1 format, excluding /chat/completions)
 * @property {string} key - API key
 * @property {string[]} models - List of available models
 * @property {string[]} remoteModels - Last fetched remote model list, memory only
 * @property {Object} extraParams - Extra API parameters
 * @property {string} [type] - Custom provider type; omitted for AI endpoints
 * @property {boolean} [builtin] - Runtime-only built-in endpoint, not editable
 * @property {string} [providerId] - Runtime-only identity from the engine registry
 */

/**
 * Direction configuration
 * @typedef {Object} DirectionConfig
 * @property {string} endpoint - Endpoint name
 * @property {string} model - Model name
 */

class EndpointManager {
    /**
     * @param {Object} mod - TeraToolbox module instance
     */
    constructor(mod) {
        this.mod = mod;

        // Endpoint storage
        this.endpoints = new Map();

        // Direction configuration
        this.receiveConfig = { endpoint: 'google', model: '' };
        this.sendConfig = { endpoint: 'google', model: '' };
        this.fallbackConfig = { endpoint: 'google', model: '' };
        this._hasPersistedRemoteModels = false;

        // Load from settings
        this._loadFromSettings();
        const builtinConfigChanged = this._registerBuiltinEndpoints();
        const directionNamesChanged = this._normalizeSavedDirectionNames();
        let typedConfigChanged = false;
        for (const config of [this.receiveConfig, this.sendConfig, this.fallbackConfig]) {
            if (this.getEndpoint(config.endpoint)?.type === 'deepl' && config.model) {
                config.model = '';
                typedConfigChanged = true;
            }
        }

        if (this._hasPersistedRemoteModels || builtinConfigChanged || directionNamesChanged || typedConfigChanged) {
            this._saveToSettings();
        }
    }

    _registerBuiltinEndpoints() {
        let changed = false;
        for (const engine of listBuiltinEngines()) {
            if (this._registerBuiltinEndpoint(engine)) changed = true;
        }
        return changed;
    }

    _registerBuiltinEndpoint(engine) {
        const definition = engine.builtin;
        const baseName = definition.name;
        const configs = [this.receiveConfig, this.sendConfig, this.fallbackConfig];
        const occupiedNames = new Set(Array.from(this.endpoints.keys(), name => name.toLowerCase()));
        // A saved alias stays stable even after the conflicting custom endpoint is removed.
        let name = configs.map(config => config.endpoint)
            .find(candidate => isBuiltinEndpointName(candidate, baseName) && !occupiedNames.has(candidate.trim().toLowerCase()));
        if (name) {
            name = name.trim().toLowerCase();
        } else {
            const alias = `builtin:${baseName}`;
            name = occupiedNames.has(baseName) ? alias : baseName;
            let suffix = 1;
            while (occupiedNames.has(name)) name = `${alias}-${suffix++}`;
        }

        const models = freezeBuiltinValue(definition.models || []);
        this.endpoints.set(name, Object.freeze({
            name,
            builtin: true,
            providerId: engine.providerId,
            url: definition.url || '',
            key: definition.key || '',
            models,
            remoteModels: Object.freeze([]),
            extraParams: freezeBuiltinValue(definition.extraParams || {})
        }));

        let changed = false;
        for (const config of configs) {
            if (!isBuiltinEndpointName(config.endpoint, baseName) || occupiedNames.has(config.endpoint.trim().toLowerCase())) continue;
            if (config.endpoint !== name) {
                config.endpoint = name;
                changed = true;
            }
            const model = engine.supportsModels ? (models.includes(config.model) ? config.model : models[0] || '') : '';
            if (config.model !== model) {
                config.model = model;
                changed = true;
            }
        }
        return changed;
    }

    /**
     * Load endpoint configuration from module settings
     * @private
     */
    _loadFromSettings() {
        const settings = this.mod.settings;

        // Load endpoints
        if (settings.endpoints && typeof settings.endpoints === 'object') {
            for (const [name, endpoint] of Object.entries(settings.endpoints)) {
                if (endpoint && (endpoint.url || endpoint.type === 'deepl')) {
                    if (Object.prototype.hasOwnProperty.call(endpoint, 'remoteModels')) {
                        this._hasPersistedRemoteModels = true;
                    }

                    const loaded = {
                        name,
                        url: endpoint.url || '',
                        key: endpoint.key || '',
                        models: endpoint.type === 'deepl' ? [] : (Array.isArray(endpoint.models) ? endpoint.models : []),
                        remoteModels: [],
                        extraParams: endpoint.extraParams || {}
                    };
                    if (endpoint.type === 'deepl') loaded.type = 'deepl';
                    this.endpoints.set(name, loaded);
                }
            }
        }

        // Load direction configuration
        if (settings.receive) {
            this.receiveConfig = {
                endpoint: settings.receive.endpoint || 'google',
                model: settings.receive.model || ''
            };
        }

        if (settings.send) {
            this.sendConfig = {
                endpoint: settings.send.endpoint || 'google',
                model: settings.send.model || ''
            };
        }

        if (settings.fallback) {
            this.fallbackConfig = {
                endpoint: settings.fallback.endpoint || 'google',
                model: settings.fallback.model || ''
            };
        }
    }

    _normalizeSavedDirectionNames() {
        let changed = false;
        for (const config of [this.receiveConfig, this.sendConfig, this.fallbackConfig]) {
            if (typeof config.endpoint !== 'string' || config.endpoint === 'google') continue;
            const trimmedName = config.endpoint.trim();
            if (!trimmedName) continue;
            const normalizedName = trimmedName.toLowerCase();
            // Resolve saved references with the old lookup order before making live custom lookups exact.
            const endpoint = this.endpoints.get(trimmedName) || this.endpoints.get(normalizedName) ||
                Array.from(this.endpoints.values()).find(item => item.name.toLowerCase() === normalizedName);
            if (endpoint && config.endpoint !== endpoint.name) {
                config.endpoint = endpoint.name;
                changed = true;
            }
        }
        return changed;
    }

    /**
     * Save endpoint configuration to module settings
     * @private
     */
    _saveToSettings() {
        // Convert Map to plain object
        const endpointsObj = {};
        for (const [name, endpoint] of this.endpoints) {
            if (endpoint.builtin) continue;
            endpointsObj[name] = {
                url: endpoint.url,
                key: endpoint.key,
                models: endpoint.models,
                extraParams: endpoint.extraParams
            };
            if (endpoint.type === 'deepl') endpointsObj[name].type = 'deepl';
        }

        this.mod.settings.endpoints = endpointsObj;
        this.mod.settings.receive = { ...this.receiveConfig };
        this.mod.settings.send = { ...this.sendConfig };
        this.mod.settings.fallback = { ...this.fallbackConfig };
        return this.mod.saveSettings();
    }

    /**
     * Build endpoint config with validation and model selection
     * @private
     * @param {string} endpointName
     * @param {string} modelName
     * @param {Object} currentConfig
     * @returns {{success: boolean, message?: string, config?: Object}}
     */
    _buildConfig(endpointName, modelName, currentConfig = { endpoint: 'google', model: '' }) {
        if (typeof endpointName !== 'string' || !endpointName.trim()) {
            return { success: false, message: 'endpointNameRequired' };
        }

        let normalizedName = endpointName.trim();
        if (normalizedName.toLowerCase() === 'google') normalizedName = 'google';
        const endpoint = normalizedName === 'google' ? null : this.getEndpoint(endpointName);

        // Validate endpoint exists (google is built-in)
        if (normalizedName !== 'google' && !endpoint) {
            return { success: false, message: 'endpointNotFound' };
        }
        if (endpoint) normalizedName = endpoint.name;

        const normalizedModel = typeof modelName === 'string' ? modelName.trim() : '';
        let finalModel = '';
        if (normalizedName !== 'google') {
            if (!this.supportsModels(endpoint)) {
                if (normalizedModel) return { success: false, message: 'builtinEndpointNoModels' };
                return { success: true, config: { endpoint: normalizedName, model: '' } };
            }
            if (endpoint.builtin && normalizedModel && !endpoint.models.includes(normalizedModel)) {
                return { success: false, message: 'modelNotFound' };
            }
            if (normalizedModel) {
                finalModel = normalizedModel;
            } else if (normalizedName === currentConfig.endpoint && currentConfig.model &&
                (!endpoint.builtin || endpoint.models.includes(currentConfig.model))) {
                // Same endpoint clicked without model specified, keep current model
                finalModel = currentConfig.model;
            } else if (endpoint.models.length > 0) {
                // Different endpoint or no current model, auto-select the first one
                finalModel = endpoint.models[0];
            }
        }

        return {
            success: true,
            config: {
                endpoint: normalizedName,
                model: finalModel
            }
        };
    }

    /**
     * Normalize model list input and remove duplicates
     * @private
     * @param {string[]|string} models
     * @returns {string[]}
     */
    _normalizeModelList(models) {
        let sourceModels = [];
        if (Array.isArray(models)) {
            sourceModels = models;
        } else if (typeof models === 'string') {
            sourceModels = models.split(',');
        }

        const uniqueModels = new Set();
        const normalizedModels = [];

        for (const model of sourceModels) {
            if (typeof model !== 'string') {
                continue;
            }

            const normalizedModel = model.trim();
            if (!normalizedModel || uniqueModels.has(normalizedModel)) {
                continue;
            }

            uniqueModels.add(normalizedModel);
            normalizedModels.push(normalizedModel);
        }

        return normalizedModels;
    }

    /**
     * Keep configs stable after endpoint model list changes
     * @private
     * @param {string} endpointName
     * @param {string[]} previousModels
     * @param {string[]} nextModels
     */
    _syncConfigsForEndpointModels(endpointName, previousModels, nextModels) {
        const previousModelSet = new Set(previousModels);
        const nextModelSet = new Set(nextModels);

        const syncConfig = (config) => {
            if (!config || config.endpoint !== endpointName) {
                return config;
            }

            if (!config.model && nextModels.length > 0) {
                return {
                    ...config,
                    model: nextModels[0]
                };
            }

            if (config.model && previousModelSet.has(config.model) && !nextModelSet.has(config.model)) {
                return {
                    ...config,
                    model: nextModels[0] || ''
                };
            }

            return config;
        };

        this.receiveConfig = syncConfig(this.receiveConfig);
        this.sendConfig = syncConfig(this.sendConfig);
        this.fallbackConfig = syncConfig(this.fallbackConfig);
    }

    /**
     * Apply endpoint models and persist them
     * @private
     * @param {string} endpointName
     * @param {string[]|string} models
     * @returns {string[]}
     */
    _applyEndpointModels(endpointName, models) {
        const endpoint = this.endpoints.get(endpointName);
        const previousModels = Array.isArray(endpoint.models) ? [...endpoint.models] : [];
        const normalizedModels = this._normalizeModelList(models);

        endpoint.models = normalizedModels;
        this._syncConfigsForEndpointModels(endpointName, previousModels, normalizedModels);
        this._saveToSettings();

        return normalizedModels;
    }

    /**
     * Extract model ids from /models response
     * @private
     * @param {Object} responseBody
     * @returns {string[]}
     */
    _extractModelsFromResponse(responseBody) {
        const items = Array.isArray(responseBody?.data)
            ? responseBody.data
            : (Array.isArray(responseBody?.models) ? responseBody.models : null);

        if (!items) {
            throw new Error('Invalid models response');
        }

        return this._normalizeModelList(items.map(item => {
            if (typeof item === 'string') {
                return item;
            }

            return typeof item?.id === 'string' ? item.id : '';
        }));
    }



    /**
     * Add new endpoint
     * @param {string} name - Endpoint name
     * @param {string} url - API URL
     * @param {string} key - API key
     * @param {string} type - Custom provider type: ai or deepl
     * @returns {{success: boolean, message: string}}
     */
    addEndpoint(name, url, key, type = 'ai') {
        // Validate parameters
        if (!name || typeof name !== 'string' || name.trim() === '') {
            return { success: false, message: 'endpointNameRequired' };
        }

        if (!url || typeof url !== 'string' || url.trim() === '') {
            return { success: false, message: 'endpointUrlRequired' };
        }

        if (!key || typeof key !== 'string' || key.trim() === '') {
            return { success: false, message: 'endpointKeyRequired' };
        }
        if (type !== 'ai' && type !== 'deepl') {
            return { success: false, message: 'endpointTypeInvalid' };
        }

        // Normalize name
        const normalizedName = name.trim();

        // Check if it is a reserved name
        if (normalizedName.toLowerCase() === 'google') {
            return { success: false, message: 'endpointNameReserved' };
        }
        if (listBuiltinEngines().some(engine => isBuiltinEndpointName(normalizedName, engine.builtin.name))) {
            return { success: false, message: 'builtinEndpointReadOnly' };
        }

        // Check if already exists
        if (this.getEndpoint(normalizedName)) {
            return { success: false, message: 'endpointExists' };
        }

        // Validate URL format
        let normalizedUrl;
        try {
            normalizedUrl = this._normalizeEndpointUrl(url, type);
        } catch (e) {
            return { success: false, message: 'invalidEndpointUrl' };
        }

        // Create endpoint
        const endpoint = {
            name: normalizedName,
            url: normalizedUrl,
            key: key.trim(),
            models: [],
            remoteModels: [],
            extraParams: {}
        };
        if (type === 'deepl') endpoint.type = 'deepl';

        const previousSettings = this._snapshotSettings();
        this.endpoints.set(normalizedName, endpoint);
        try {
            if (this._saveToSettings() === false) throw new Error('Failed to save settings');
        } catch (error) {
            this.endpoints.delete(normalizedName);
            this._restoreSettings(previousSettings);
            throw error;
        }

        return { success: true, message: 'endpointAdded', name: normalizedName };
    }

    _normalizeEndpointUrl(url, type = 'ai') {
        if (type === 'deepl') return getEngine('deepl').normalizeBaseUrl(url);
        new URL(url.trim());
        return url.trim().replace(/\/+$/, '').replace(/\/chat\/completions\/?$/, '');
    }

    /**
     * Delete endpoint
     * @param {string} name - Endpoint name
     * @returns {{success: boolean, message: string}}
     */
    removeEndpoint(name) {
        if (!name) {
            return { success: false, message: 'endpointNameRequired' };
        }

        let normalizedName = name.trim();

        if (normalizedName.toLowerCase() === 'google') {
            return { success: false, message: 'endpointNameReserved' };
        }

        const endpoint = this.getEndpoint(name);
        if (!endpoint) {
            return { success: false, message: 'endpointNotFound' };
        }
        if (endpoint.builtin) {
            return { success: false, message: 'builtinEndpointReadOnly' };
        }
        normalizedName = endpoint.name;

        const previousEndpoints = new Map(this.endpoints);
        const previousConfigs = ['receive', 'send', 'fallback'].map(direction => [direction, this[`${direction}Config`]]);
        const previousSettings = this._snapshotSettings();
        const contextDirections = [];
        try {
            for (const direction of ['receive', 'send', 'fallback']) {
                if (this.getEndpoint(this[`${direction}Config`].endpoint) !== endpoint) continue;
                this[`${direction}Config`] = { endpoint: 'google', model: '' };
                if (direction !== 'fallback') contextDirections.push(direction);
            }
            this.endpoints.delete(normalizedName);
            const contextChanged = this.syncContextSettings(contextDirections);
            if (this._saveToSettings() === false) throw new Error('Failed to save settings');
            if (contextChanged && typeof this.onContextSettingsChanged === 'function') {
                this.onContextSettingsChanged(this.mod.settings.context);
            }
        } catch (error) {
            this.endpoints.clear();
            for (const [key, value] of previousEndpoints) this.endpoints.set(key, value);
            for (const [direction, config] of previousConfigs) this[`${direction}Config`] = config;
            this._restoreSettings(previousSettings);
            throw error;
        }

        return { success: true, message: 'endpointRemoved', name: normalizedName };
    }

    /**
     * Update endpoint information
     * @param {string} name - Endpoint name
     * @param {Object} updates - Updates {url?, key?, extraParams?}
     * @returns {{success: boolean, message: string}}
     */
    updateEndpoint(name, updates) {
        if (!name) {
            return { success: false, message: 'endpointNameRequired' };
        }

        const endpoint = this.getEndpoint(name);

        if (!endpoint) {
            return { success: false, message: 'endpointNotFound' };
        }
        if (endpoint.builtin) {
            return { success: false, message: 'builtinEndpointReadOnly' };
        }
        const normalizedName = endpoint.name;
        if (updates.type !== undefined && updates.type !== (endpoint.type || 'ai')) {
            return { success: false, message: 'endpointTypeInvalid' };
        }

        let normalizedUrl;
        if (updates.url !== undefined) {
            try {
                normalizedUrl = this._normalizeEndpointUrl(updates.url, endpoint.type);
            } catch (e) {
                return { success: false, message: 'invalidEndpointUrl' };
            }
        }

        if (endpoint.type === 'deepl' && updates.key !== undefined && (typeof updates.key !== 'string' || !updates.key.trim())) {
            return { success: false, message: 'endpointKeyRequired' };
        }

        const previousEndpoint = { ...endpoint };
        const previousSettings = this._snapshotSettings();
        try {
            if (normalizedUrl !== undefined) endpoint.url = normalizedUrl;
            if (updates.key !== undefined) endpoint.key = updates.key.trim();
            if (updates.extraParams !== undefined) {
                endpoint.extraParams = { ...endpoint.extraParams, ...updates.extraParams };
            }
            if (this._saveToSettings() === false) throw new Error('Failed to save settings');
        } catch (error) {
            Object.assign(endpoint, previousEndpoint);
            this._restoreSettings(previousSettings);
            throw error;
        }

        return { success: true, message: 'endpointUpdated', name: normalizedName };
    }

    /**
     * Set model list for endpoint
     * @param {string} name - Endpoint name
     * @param {string[]} models - Model list
     * @returns {{success: boolean, message: string}}
     */
    setModels(name, models) {
        if (!name) {
            return { success: false, message: 'endpointNameRequired' };
        }

        let normalizedName = name.trim();
        if (normalizedName.toLowerCase() === 'google') {
            return { success: false, message: 'builtinEndpointNoModels' };
        }
        const endpoint = this.getEndpoint(name);

        if (!endpoint) {
            return { success: false, message: 'endpointNotFound' };
        }
        if (!this.supportsModels(endpoint)) {
            return { success: false, message: 'builtinEndpointNoModels' };
        }
        if (endpoint.builtin) {
            return { success: false, message: 'builtinEndpointReadOnly' };
        }
        normalizedName = endpoint.name;

        const modelList = this._applyEndpointModels(normalizedName, models);

        return {
            success: true,
            message: 'endpointModelsSet',
            name: normalizedName,
            models: modelList
        };
    }

    /**
     * Fetch model list from OpenAI-compatible /models API
     * @param {string} name - Endpoint name
     * @returns {Promise<{success: boolean, message: string, name?: string, models?: string[], count?: number}>}
     */
    async fetchModels(name) {
        if (!name) {
            return { success: false, message: 'endpointNameRequired' };
        }

        let normalizedName = name.trim();
        if (normalizedName.toLowerCase() === 'google') {
            return { success: false, message: 'builtinEndpointNoModels' };
        }

        const endpoint = this.getEndpoint(name);
        if (!endpoint) {
            return { success: false, message: 'endpointNotFound' };
        }
        if (!this.supportsModels(endpoint)) {
            return { success: false, message: 'builtinEndpointNoModels' };
        }
        if (endpoint.builtin) {
            return { success: false, message: 'builtinEndpointReadOnly' };
        }
        normalizedName = endpoint.name;

        if (!endpoint.url) {
            return { success: false, message: 'endpointUrlRequired' };
        }

        if (!endpoint.key) {
            return { success: false, message: 'endpointKeyRequired' };
        }

        const response = await request(`${endpoint.url}/models`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${endpoint.key}`,
                'Content-Type': 'application/json',
                'User-Agent': CHROME_USER_AGENT
            }
        });

        if (!response.ok) {
            let errorMessage = `${response.status} ${response.statusText || ''}`.trim();

            try {
                const errorBody = await response.json();
                const apiMessage = errorBody?.error?.message || errorBody?.message;
                if (apiMessage) {
                    errorMessage = `${errorMessage}: ${apiMessage}`;
                }
            } catch (e) {
                // Ignore invalid error body
            }

            throw new Error(errorMessage);
        }

        const responseBody = await response.json();
        const modelList = this._extractModelsFromResponse(responseBody);
        endpoint.remoteModels = modelList;

        return {
            success: true,
            message: 'endpointModelsFetched',
            name: normalizedName,
            models: modelList,
            count: modelList.length
        };
    }

    /**
     * Get fetched remote models for endpoint
     * @param {string} name - Endpoint name
     * @returns {string[]}
     */
    getRemoteModels(name) {
        if (!name) return [];

        const endpoint = this.getEndpoint(name);
        if (!endpoint || !Array.isArray(endpoint.remoteModels)) {
            return [];
        }

        return [...endpoint.remoteModels];
    }

    /**
     * Add a model to endpoint local model list
     * @param {string} name - Endpoint name
     * @param {string} model - Model name
     * @returns {{success: boolean, message: string, name?: string, model?: string, models?: string[]}}
     */
    addModel(name, model) {
        if (!name) {
            return { success: false, message: 'endpointNameRequired' };
        }

        let normalizedName = name.trim();
        if (normalizedName.toLowerCase() === 'google') {
            return { success: false, message: 'builtinEndpointNoModels' };
        }

        const endpoint = this.getEndpoint(name);
        if (!endpoint) {
            return { success: false, message: 'endpointNotFound' };
        }
        if (!this.supportsModels(endpoint)) {
            return { success: false, message: 'builtinEndpointNoModels' };
        }
        if (endpoint.builtin) {
            return { success: false, message: 'builtinEndpointReadOnly' };
        }
        normalizedName = endpoint.name;

        const normalizedModel = typeof model === 'string' ? model.trim() : '';
        if (!normalizedModel) {
            return { success: false, message: 'modelNameRequired' };
        }

        const models = endpoint.models.includes(normalizedModel)
            ? endpoint.models
            : [...endpoint.models, normalizedModel];
        const appliedModels = this._applyEndpointModels(normalizedName, models);

        return {
            success: true,
            message: 'endpointModelAdded',
            name: normalizedName,
            model: normalizedModel,
            models: appliedModels
        };
    }

    /**
     * Remove a model from endpoint local model list
     * @param {string} name - Endpoint name
     * @param {string} model - Model name
     * @returns {{success: boolean, message: string, name?: string, model?: string, models?: string[]}}
     */
    removeModel(name, model) {
        if (!name) {
            return { success: false, message: 'endpointNameRequired' };
        }

        let normalizedName = name.trim();
        if (normalizedName.toLowerCase() === 'google') {
            return { success: false, message: 'builtinEndpointNoModels' };
        }

        const endpoint = this.getEndpoint(name);
        if (!endpoint) {
            return { success: false, message: 'endpointNotFound' };
        }
        if (!this.supportsModels(endpoint)) {
            return { success: false, message: 'builtinEndpointNoModels' };
        }
        if (endpoint.builtin) {
            return { success: false, message: 'builtinEndpointReadOnly' };
        }
        normalizedName = endpoint.name;

        const normalizedModel = typeof model === 'string' ? model.trim() : '';
        if (!normalizedModel) {
            return { success: false, message: 'modelNameRequired' };
        }

        if (!endpoint.models.includes(normalizedModel)) {
            return { success: false, message: 'modelNotFound' };
        }

        const appliedModels = this._applyEndpointModels(
            normalizedName,
            endpoint.models.filter(item => item !== normalizedModel)
        );

        return {
            success: true,
            message: 'endpointModelRemoved',
            name: normalizedName,
            model: normalizedModel,
            models: appliedModels
        };
    }

    _snapshotSettings() {
        const settings = this.mod.settings;
        return ['endpoints', 'receive', 'send', 'fallback', 'context'].map(key => ({
            key,
            exists: Object.prototype.hasOwnProperty.call(settings, key),
            value: settings[key]
        }));
    }

    _restoreSettings(snapshot) {
        for (const { key, exists, value } of snapshot) {
            if (exists) this.mod.settings[key] = value;
            else delete this.mod.settings[key];
        }
    }

    /** Save the selection and its context state together before changing runtime context. */
    _commitDirectionConfig(direction, config) {
        const configKey = `${direction}Config`;
        const previousConfig = this[configKey];
        const previousSettings = this._snapshotSettings();
        this[configKey] = config;
        try {
            const contextChanged = direction !== 'fallback' && this.syncContextSettings([direction]);
            if (this._saveToSettings() === false) throw new Error('Failed to save settings');
            if (contextChanged && typeof this.onContextSettingsChanged === 'function') {
                this.onContextSettingsChanged(this.mod.settings.context);
            }
        } catch (error) {
            this[configKey] = previousConfig;
            this._restoreSettings(previousSettings);
            throw error;
        }
    }

    /**
     * Internal method to set direction config
     * @private
     * @param {string} direction - 'receive' or 'send'
     * @param {string} endpointName - Endpoint name
     * @param {string} modelName - Model name
     * @returns {{success: boolean, message: string}}
     */
    _setDirectionConfig(direction, endpointName, modelName = '') {
        const currentConfig = direction === 'receive' ? this.receiveConfig : this.sendConfig;
        const result = this._buildConfig(endpointName, modelName, currentConfig);
        if (!result.success) {
            return result;
        }

        const config = result.config;
        this._commitDirectionConfig(direction, config);

        const messageKey = direction === 'receive' ? 'receiveEndpointSet' : 'sendEndpointSet';
        return {
            success: true,
            message: messageKey,
            endpoint: config.endpoint,
            model: config.model
        };
    }

    /**
     * Internal method to set fallback config
     * @private
     * @param {string} endpointName - Endpoint name
     * @param {string} modelName - Model name
     * @returns {{success: boolean, message: string}}
     */
    _setFallbackConfig(endpointName, modelName = '') {
        const result = this._buildConfig(endpointName, modelName, this.fallbackConfig);
        if (!result.success) {
            return result;
        }

        const config = result.config;
        this._commitDirectionConfig('fallback', config);

        return {
            success: true,
            message: 'fallbackEndpointSet',
            endpoint: config.endpoint,
            model: config.model
        };
    }

    /**
     * Set endpoint and model for receive direction
     * @param {string} endpointName - Endpoint name
     * @param {string} modelName - Model name
     * @returns {{success: boolean, message: string}}
     */
    setReceiveConfig(endpointName, modelName = '') {
        return this._setDirectionConfig('receive', endpointName, modelName);
    }

    /**
     * Set endpoint and model for send direction
     * @param {string} endpointName - Endpoint name
     * @param {string} modelName - Model name
     * @returns {{success: boolean, message: string}}
     */
    setSendConfig(endpointName, modelName = '') {
        return this._setDirectionConfig('send', endpointName, modelName);
    }

    /**
     * Set endpoint and model for fallback
     * @param {string} endpointName - Endpoint name
     * @param {string} modelName - Model name
     * @returns {{success: boolean, message: string}}
     */
    setFallbackConfig(endpointName, modelName = '') {
        return this._setFallbackConfig(endpointName, modelName);
    }



    /**
     * Get endpoint information
     * @param {string} name - Endpoint name
     * @returns {Endpoint|null}
     */
    getEndpoint(name) {
        if (typeof name !== 'string' || !name.trim()) return null;
        const trimmedName = name.trim();
        const exact = this.endpoints.get(trimmedName);
        if (exact) return exact;
        const builtin = this.endpoints.get(trimmedName.toLowerCase());
        return builtin?.builtin === true ? builtin : null;
    }

    getProviderId(nameOrEndpoint) {
        if (typeof nameOrEndpoint === 'string' && nameOrEndpoint.trim().toLowerCase() === 'google') return 'google';
        const endpoint = typeof nameOrEndpoint === 'string' ? this.getEndpoint(nameOrEndpoint) : nameOrEndpoint;
        if (endpoint?.builtin === true && this.endpoints.get(endpoint.name) === endpoint) return endpoint.providerId;
        return endpoint?.type === 'deepl' ? 'deepl' : 'ai';
    }

    /** DeepL, built-in webpage engines and Google have no selectable model. */
    supportsModels(nameOrEndpoint) {
        const endpoint = typeof nameOrEndpoint === 'string' ? this.getEndpoint(nameOrEndpoint) : nameOrEndpoint;
        if (!endpoint) return false;
        if (this.getProviderId(endpoint) === 'deepl') return false;
        return !endpoint.builtin || Boolean(getEngine(this.getProviderId(endpoint))?.supportsModels);
    }

    supportsContext(nameOrEndpoint) {
        if (typeof nameOrEndpoint === 'string' && nameOrEndpoint.trim().toLowerCase() === 'google') return false;
        const endpoint = typeof nameOrEndpoint === 'string' ? this.getEndpoint(nameOrEndpoint) : nameOrEndpoint;
        return !!endpoint && ['ai', 'deepl', 'bilibili'].includes(this.getProviderId(endpoint));
    }

    getContextSavedMaxMessages() {
        const context = this.mod.settings.context || {};
        return Object.fromEntries(['receive', 'send'].map(direction => {
            const saved = context[`${direction}SavedMaxMessages`];
            return [direction, isSavedContextMaxMessages(saved) ? saved : clampContextMaxMessages(context[`${direction}MaxMessages`])];
        }));
    }

    syncContextSettings(directions = ['receive', 'send']) {
        const previous = this.mod.settings.context;
        const context = previous && typeof previous === 'object' && !Array.isArray(previous) ? { ...previous } : {};
        for (const direction of directions) {
            if (direction !== 'receive' && direction !== 'send') continue;
            const field = `${direction}MaxMessages`;
            const savedField = `${direction}SavedMaxMessages`;
            context[field] = clampContextMaxMessages(context[field]);
            const saved = context[savedField];
            const savedCount = typeof saved === 'string' && saved.trim() ? Number(saved) : saved;
            if (Number.isInteger(savedCount) && (savedCount === -1 || savedCount >= 0)) {
                context[savedField] = clampContextMaxMessages(savedCount);
            }
            if (this.supportsContext(this[`${direction}Config`].endpoint)) {
                if (isSavedContextMaxMessages(context[savedField])) context[field] = context[savedField];
                delete context[savedField];
            } else {
                if (!isSavedContextMaxMessages(context[savedField])) {
                    context[savedField] = clampContextMaxMessages(context[field]);
                }
                context[field] = 0;
            }
        }
        const changed = Object.keys(context).length !== Object.keys(previous || {}).length ||
            Object.keys(context).some(key => context[key] !== previous?.[key]);
        if (changed) this.mod.settings.context = context;
        return changed;
    }

    getEndpointDisplayName(nameOrEndpoint, t = null) {
        if (typeof nameOrEndpoint === 'string' && nameOrEndpoint.trim().toLowerCase() === 'google') {
            return t ? t('googleTranslate') : 'Google';
        }
        const endpoint = typeof nameOrEndpoint === 'string' ? this.getEndpoint(nameOrEndpoint) : nameOrEndpoint;
        if (!endpoint) return typeof nameOrEndpoint === 'string' ? nameOrEndpoint : '';
        const engine = endpoint.builtin ? getEngine(endpoint.providerId) : null;
        return engine ? (t ? t(engine.displayNameKey) : engine.displayName) : endpoint.name;
    }

    /**
     * Get list of all endpoints
     * @returns {Endpoint[]}
     */
    listEndpoints() {
        return Array.from(this.endpoints.values());
    }

    /**
     * Get receive direction configuration
     * @returns {DirectionConfig}
     */
    getReceiveConfig() {
        return { ...this.receiveConfig };
    }

    /**
     * Get send direction configuration
     * @returns {DirectionConfig}
     */
    getSendConfig() {
        return { ...this.sendConfig };
    }

    /**
     * Get fallback configuration
     * @returns {DirectionConfig}
     */
    getFallbackConfig() {
        return { ...this.fallbackConfig };
    }

    /**
     * Internal method to get endpoint info for a direction
     * @private
     * @param {string} direction - 'receive' or 'send'
     * @returns {{endpoint: Endpoint|null, model: string, isGoogle: boolean}}
     */
    _getEndpointInfo(direction) {
        const config = direction === 'receive' ? this.receiveConfig : this.sendConfig;
        return this._getEndpointInfoFromConfig(config);
    }

    /**
     * Internal method to get endpoint info from config
     * @private
     * @param {DirectionConfig} config
     * @returns {{endpoint: Endpoint|null, model: string, isGoogle: boolean}}
     */
    _getEndpointInfoFromConfig(config) {
        if (config.endpoint === 'google') {
            return { endpoint: null, model: '', isGoogle: true };
        }

        const endpoint = this.getEndpoint(config.endpoint);
        if (!endpoint) {
            // Endpoint not found, fallback to Google
            return { endpoint: null, model: '', isGoogle: true };
        }
        if (!this.supportsModels(endpoint)) {
            return { endpoint, model: '', isGoogle: false };
        }

        // Missing models and unsupported built-in models use the first available model.
        let model = config.model;
        if ((!model || (endpoint.builtin && !endpoint.models.includes(model))) && endpoint.models.length > 0) {
            model = endpoint.models[0];
        }

        return { endpoint, model, isGoogle: false };
    }

    /**
     * Get complete endpoint info for receive direction (for translation)
     * @returns {{endpoint: Endpoint|null, model: string, isGoogle: boolean}}
     */
    getReceiveEndpointInfo() {
        return this._getEndpointInfo('receive');
    }

    /**
     * Get complete endpoint info for send direction (for translation)
     * @returns {{endpoint: Endpoint|null, model: string, isGoogle: boolean}}
     */
    getSendEndpointInfo() {
        return this._getEndpointInfo('send');
    }

    /**
     * Get complete endpoint info for fallback
     * @returns {{endpoint: Endpoint|null, model: string, isGoogle: boolean}}
     */
    getFallbackEndpointInfo() {
        return this._getEndpointInfoFromConfig(this.fallbackConfig);
    }

    /**
     * Internal method to get display name for a direction
     * @private
     * @param {string} direction - 'receive' or 'send'
     * @returns {string}
     */
    _getDisplayName(direction) {
        const config = direction === 'receive' ? this.receiveConfig : this.sendConfig;

        if (config.endpoint === 'google') {
            return 'Google';
        }

        const endpoint = this.getEndpoint(config.endpoint);
        if (!endpoint) {
            return 'Google';
        }

        const model = this.supportsModels(endpoint) ? (config.model || endpoint.models[0] || '') : '';
        const displayName = this.getEndpointDisplayName(endpoint);
        return model ? `${displayName}:${model}` : displayName;
    }

    /**
     * Get display name for receive direction
     * @returns {string}
     */
    getReceiveDisplayName() {
        return this._getDisplayName('receive');
    }

    /**
     * Get display name for send direction
     * @returns {string}
     */
    getSendDisplayName() {
        return this._getDisplayName('send');
    }

    /**
     * Get display name for fallback direction
     * @returns {string}
     */
    getFallbackDisplayName() {
        if (this.fallbackConfig.endpoint === 'google') {
            return 'Google';
        }

        const endpoint = this.getEndpoint(this.fallbackConfig.endpoint);
        if (!endpoint) {
            return 'Google';
        }

        const model = this.supportsModels(endpoint) ? (this.fallbackConfig.model || endpoint.models[0] || '') : '';
        const displayName = this.getEndpointDisplayName(endpoint);
        return model ? `${displayName}:${model}` : displayName;
    }

    /**
     * Check if any endpoints are configured
     * @returns {boolean}
     */
    hasEndpoints() {
        return this.endpoints.size > 0;
    }

    /**
     * Get endpoint count
     * @returns {number}
     */
    getEndpointCount() {
        return this.endpoints.size;
    }

    /**
     * Mask API key (for display)
     * @param {string} key - API key
     * @returns {string}
     */
    maskKey(key) {
        if (!key || key.length < 24) return '****';
        return `${key.substring(0, 10)}...${key.substring(key.length - 10)}`;
    }
}

module.exports = EndpointManager;
