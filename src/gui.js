/* eslint-disable no-case-declarations */
"use strict";

const { SUPPORTED_INTERFACE_LANGUAGES: GUI_LANGS } = require('./managers/i18n-manager');

// Hook settings
const HOOK_SETTINGS = Object.freeze({
    "LAST": { "order": 100010 },
    "LASTA": { "order": 100010, "filter": { "fake": false, "silenced": false, "modified": null } }
});

const DONATION_ADDRESS_PARTS = Object.freeze([
    '0x2548cf7c',
    'E5d6336D',
    '7160C336',
    'Ed3F5b22',
    '47aE25e6'
]);

const DONATION = Object.freeze({
    address: DONATION_ADDRESS_PARTS.join('')
});

// Color definitions
const COLORS = {
    red: "#FF0000",          // Red - Disabled status
    green: "#00FF00",        // Green - Enabled status
    yellow: "#FFFF00",       // Yellow - Title
    blue: "#00BFFF",         // Blue - Button
    gray: "#AAAAAA",         // Gray - Description text
    white: "#FFFFFF",        // White - Normal text
    orange: "#FFA500",       // Orange - Warning
    purple: "#FFFFFF",       // White - Special info
    cyan: "#00FFFF"          // Cyan - Important data
};

// Common options
const COMMON_LANGS = ['en', 'zh-Hans', 'zh-Hant', 'ko', 'ja', 'ru', 'es', 'pt', 'fr', 'de', 'it'];

const MODELS_PER_PAGE = 50;
const ENDPOINTS_PER_PAGE = 20;
const MAIN_PAGE_SIZE = {
    section: "+24",
    body: "+20",
    small: "+18",
    engine: "+20",
    modelLabel: "+19",
    modelValue: "+22",
    action: "+17",
    hint: "+17"
};
const MODEL_PAGE_SIZE = {
    title: "+22",
    button: "+18",
    text: "+17",
    small: "+16"
};

// Receive channel switches (only mapped channels)
const RECEIVE_CHANNELS = [
    { key: 'say', labelKey: 'channelSay' },
    { key: 'party', labelKey: 'channelParty' },
    { key: 'guild', labelKey: 'channelGuild' },
    { key: 'trade', labelKey: 'channelTrade' },
    { key: 'team', labelKey: 'channelTeam' },
    { key: 'global', labelKey: 'channelGlobal' }
];

class Gui {
    constructor(mod, translator) {
        this.mod = mod;
        this.translator = translator;
        this.i18n = translator.getI18n();
        this.cmd = 'translate';
    }

    init() {
        this.mod.hook('C_CONFIRM_UPDATE_NOTIFICATION', 'raw', HOOK_SETTINGS.LAST, () => false);
        this.mod.hook('C_ADMIN', 'raw', HOOK_SETTINGS.LASTA, event => {
            try {
                const parsed = this.mod.parse.base.parse(event);
                if (parsed.command && parsed.command.includes(";")) {
                    parsed.command.split(";").forEach(cmd => {
                        try {
                            this.mod.command.exec(cmd);
                        } catch (e) {
                            return;
                        }
                    });
                    return false;
                }
            } catch (e) {
                return;
            }
        });
    }

    parse(array, title) {
        let body = "";
        try {
            array.forEach(data => {
                if (data.command)
                    body += `<a href="admincommand:/@${this._escapeText(data.command)};" style="text-decoration:none">${data.text}</a>`;
                else if (!data.command)
                    body += `${data.text}`;
                else
                    return;
            });
        } catch (e) {
            body += e.toString();
        }
        this.mod.send('S_ANNOUNCE_UPDATE_NOTIFICATION', 1, { id: 0, title, body });
    }

    show(section, pageNumber = 1, options = {}) {
        const t = this.i18n.t.bind(this.i18n);
        let tmpData = [];

        switch (section) {
            case "index":
                tmpData.push(...this._buildBasicSettings());
                tmpData.push(...this._createSeparator());
                tmpData.push(...this._buildLanguageSettings());
                tmpData.push(...this._createSeparator());
                tmpData.push(...this._buildReceiveChannelSettings());
                tmpData.push(...this._createSeparator());
                tmpData.push(...this._buildEngineStatus());
                tmpData.push(...this._createSeparator());
                tmpData.push(...this._buildEndpointManager());
                tmpData.push(...this._createSeparator());
                tmpData.push(...this._buildContextSettings());
                tmpData.push(...this._createSeparator());
                tmpData.push(...this._buildCacheSettings());
                tmpData.push(...this._createSeparator());
                tmpData.push(...this._buildInterfaceLanguage());
                tmpData.push(...this._createSeparator());
                tmpData.push(...this._buildDonateSection());
                break;
            case "models":
                tmpData.push(...this._buildModelPage(options.direction, pageNumber, options));
                break;
            case "endpoints":
                tmpData.push(...this._buildEndpointPage(options.direction, pageNumber, options));
                break;
            case "donate":
                tmpData.push(...this._buildDonatePage());
                break;
        }

        this.parse(tmpData,
            `<font>${t('guiTitle')}</font> | ` +
            `<font color="${COLORS.red}" size="+20">${t('disabled')}</font><font color="${COLORS.gray}" size="+20"> = ${t('disabled')}, </font>` +
            `<font color="${COLORS.green}" size="+20">${t('enabled')}</font><font color="${COLORS.gray}" size="+20"> = ${t('enabled')}</font>`
        );
    }

    // Section builders

    _buildBasicSettings() {
        const cfg = this.mod.settings;
        const t = this.i18n.t.bind(this.i18n);
        return [
            this._createSectionHeader(t('basicSettings')),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(t('moduleEnabled') + ': '),
            this._createToggle(t(cfg.enabled ? 'enabled' : 'disabled'), cfg.enabled, `${this.cmd} config enabled ${!cfg.enabled};${this.cmd} gui`, MAIN_PAGE_SIZE.body),
            { "text": "&nbsp;&nbsp;&nbsp;&nbsp;" },
            this._createInfoText(t('sendMode') + ': '),
            this._createToggle(t(cfg.sendMode ? 'enabled' : 'disabled'), cfg.sendMode, `${this.cmd} config sendMode ${!cfg.sendMode};${this.cmd} gui`, MAIN_PAGE_SIZE.body),
            ...this._createBreak()
        ];
    }

    _buildLanguageSettings() {
        const cfg = this.mod.settings;
        const t = this.i18n.t.bind(this.i18n);
        const sourceLangs = ['auto', ...COMMON_LANGS];
        return [
            this._createSectionHeader(t('languageSettings')),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(`${t('sourceLanguage')}`, COLORS.gray, MAIN_PAGE_SIZE.small),
            ...this._createBreak(),
            this._createIndent(1),
            ...this._createLangButtons(sourceLangs, cfg.sourceLang, `${this.cmd} config sourceLang`),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(`${t('targetLanguage')}`, COLORS.gray, MAIN_PAGE_SIZE.small),
            ...this._createBreak(),
            this._createIndent(1),
            ...this._createLangButtons(COMMON_LANGS, cfg.targetLang, `${this.cmd} config targetLang`),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(`${t('sendLanguage')}`, COLORS.gray, MAIN_PAGE_SIZE.small),
            ...this._createBreak(),
            this._createIndent(1),
            ...this._createLangButtons(COMMON_LANGS, cfg.sendLang, `${this.cmd} config sendLang`),
            ...this._createBreak()
        ];
    }

    _buildReceiveChannelSettings() {
        const cfg = this.mod.settings;
        const t = this.i18n.t.bind(this.i18n);
        const receiveChannel = cfg.receiveChannel || {};

        const result = [
            this._createSectionHeader(t('receiveChannelSettings')),
            ...this._createBreak()
        ];

        result.push(this._createIndent(1));
        for (const channel of RECEIVE_CHANNELS) {
            const enabled = receiveChannel[channel.key] !== false;
            const commandKey = `receiveChannel${channel.key.charAt(0).toUpperCase()}${channel.key.slice(1)}`;
            result.push(
                this._createToggle(t(channel.labelKey), enabled, `${this.cmd} config ${commandKey} ${!enabled};${this.cmd} gui`, MAIN_PAGE_SIZE.small),
                { "text": "&nbsp;" }
            );
        }
        result.push(...this._createBreak());

        return result;
    }

    _buildContextSettings() {
        const cfg = this.mod.settings;
        const t = this.i18n.t.bind(this.i18n);
        const contextSettings = cfg.context || {};
        const fallbackMaxMessages = contextSettings.maxMessages !== undefined ? contextSettings.maxMessages : 0;
        const receiveMaxMessages = contextSettings.receiveMaxMessages !== undefined ? contextSettings.receiveMaxMessages : fallbackMaxMessages;
        const sendMaxMessages = contextSettings.sendMaxMessages !== undefined ? contextSettings.sendMaxMessages : fallbackMaxMessages;
        const stats = this.translator.getContextStats();
        const contextMaxMessageOptions = [0, 3, 5, 10, 20, 30, 50, 100, -1];
        const contextValueLabel = value => {
            if (value === -1) return t('contextUnlimited');
            return value === 0 ? t('thinkingMode_off') : value;
        };

        return [
            this._createIndent(1),
            this._createInfoText(`${t('contextReceiveMaxMessages')}: `, COLORS.gray),
            ...this._createValueButtons(contextMaxMessageOptions, receiveMaxMessages, `${this.cmd} config contextReceiveMaxMessages`, (a, b) => a === b, contextValueLabel),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(`${t('contextSendMaxMessages')}: `, COLORS.gray),
            ...this._createValueButtons(contextMaxMessageOptions, sendMaxMessages, `${this.cmd} config contextSendMaxMessages`, (a, b) => a === b, contextValueLabel),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(t('contextStats', stats.totalChannels, stats.totalMessages), COLORS.gray, MAIN_PAGE_SIZE.small),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(t('contextAiOnlyNote'), COLORS.orange, MAIN_PAGE_SIZE.small),
            ...this._createBreak()
        ];
    }

    _buildEngineStatus() {
        const t = this.i18n.t.bind(this.i18n);
        const state = this.translator.getEngineState();
        const receiveStatusText = state.receive?.displayName || this._getEngineStatusText('receive');
        const sendStatusText = state.send?.displayName || this._getEngineStatusText('send');
        const result = [
            this._createSectionHeader(t('engineStatus')),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(`${t('receiveEndpoint')}: `, COLORS.gray, MAIN_PAGE_SIZE.engine),
            this._createInfoText(receiveStatusText, COLORS.cyan, MAIN_PAGE_SIZE.engine),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(`${t('sendEndpoint')}: `, COLORS.gray, MAIN_PAGE_SIZE.engine),
            this._createInfoText(sendStatusText, COLORS.cyan, MAIN_PAGE_SIZE.engine),
            ...this._createBreak()
        ];

        return result;
    }

    _getEngineStatusText(direction) {
        const endpointManager = this.translator.getEndpointManager();
        const endpointInfo = direction === 'send'
            ? endpointManager.getSendEndpointInfo()
            : endpointManager.getReceiveEndpointInfo();

        const t = this.i18n.t.bind(this.i18n);
        const name = endpointManager.getEndpointDisplayName(endpointInfo.endpoint || 'google', t);
        return endpointInfo.model ? `${name} · ${endpointInfo.model}` : name;
    }

    _buildEndpointManager() {
        const t = this.i18n.t.bind(this.i18n);
        const endpointManager = this.translator.getEndpointManager();
        const receiveConfig = endpointManager.getReceiveConfig();
        const sendConfig = endpointManager.getSendConfig();
        const fallbackConfig = endpointManager.getFallbackConfig();

        const result = [
            this._createSectionHeader(t('endpointSettings')),
            ...this._createBreak()
        ];

        // Receive endpoint
        result.push(...this._buildDirectionEndpoint('receive', receiveConfig, endpointManager, t));

        // Send endpoint
        result.push(...this._buildDirectionEndpoint('send', sendConfig, endpointManager, t));

        // Fallback endpoint
        result.push(...this._buildDirectionEndpoint('fallback', fallbackConfig, endpointManager, t));

        return result;
    }

    _buildDirectionEndpoint(direction, config, endpointManager, t) {
        const { labelKey } = this._getDirectionMeta(direction);
        const currentModel = this._getMainPageModel(config, endpointManager, t);

        const result = [
            this._createIndent(1),
            this._createInfoText(`${t(labelKey)}: `, COLORS.purple, MAIN_PAGE_SIZE.modelLabel),
            this._createInfoText(currentModel, currentModel === t('noModels') ? COLORS.gray : COLORS.cyan, MAIN_PAGE_SIZE.modelValue),
            { "text": "&nbsp;" },
            {
                "text": `<font color="${COLORS.blue}" size="${MAIN_PAGE_SIZE.action}">[${t('selectEndpoint')}]</font>`,
                "command": `${this.cmd} gui endpoints ${direction} 1`
            }
        ];

        if (this._isDeepSeekV4Model(this._getCurrentModel(config, endpointManager))) {
            const { modeKey, commandKey } = this._getThinkingMeta(direction);
            const thinking = this.translator.getThinkingConfig();
            const mode = thinking[modeKey] || 'off';
            const nextMode = mode === 'off' ? 'default' : 'off';
            const color = mode === 'default' ? COLORS.green : COLORS.gray;
            result.push(
                { "text": "&nbsp;&nbsp;" },
                {
                    "text": `<font color="${color}" size="${MAIN_PAGE_SIZE.small}">${t('thinkingLabel')}</font>`,
                    "command": `${this.cmd} config ${commandKey} ${nextMode};${this.cmd} gui`
                }
            );
        }

        const endpoint = endpointManager.getEndpoint(config.endpoint);
        if (endpoint && config.model && endpoint.models.length > 0 && !endpoint.models.includes(config.model)) {
            result.push(
                ...this._createBreak(),
                this._createIndent(1),
                this._createInfoText(t('modelOutsideList'), COLORS.orange, MAIN_PAGE_SIZE.hint)
            );
        }

        result.push(...this._createBreak());
        return result;
    }

    _getEndpointSelectionItems(config, endpointManager) {
        const endpoints = [{ name: 'google', builtin: true, models: [] }, ...endpointManager.listEndpoints()];
        const currentEndpointName = endpointManager.getEndpoint(config.endpoint)?.name || config.endpoint;
        const items = [];
        for (const endpoint of endpoints.filter(item => item.builtin).concat(endpoints.filter(item => !item.builtin))) {
            if (!endpointManager.supportsModels(endpoint.name)) {
                items.push({ endpoint, model: '' });
            } else if (endpoint.builtin) {
                for (const model of endpoint.models) items.push({ endpoint, model });
            } else {
                const model = currentEndpointName === endpoint.name
                    ? this._getCurrentModel(config, endpointManager)
                    : (endpoint.models[0] || '');
                items.push({ endpoint, model });
            }
        }
        return items;
    }

    _buildEndpointPage(direction, pageNumber, options = {}) {
        const t = this.i18n.t.bind(this.i18n);
        const endpointManager = this.translator.getEndpointManager();
        const normalizedDirection = ['receive', 'send', 'fallback'].includes(direction) ? direction : 'receive';
        const { labelKey } = this._getDirectionMeta(normalizedDirection);
        const config = this._getDirectionConfig(normalizedDirection, endpointManager);
        const currentEndpointName = endpointManager.getEndpoint(config.endpoint)?.name || config.endpoint;
        const items = this._getEndpointSelectionItems(config, endpointManager);
        const { safePage, totalPages, pageItems } = this._paginateItems(items, pageNumber, ENDPOINTS_PER_PAGE);
        const result = [
            this._createSectionHeader(`${t('endpointSelectTitle')} - ${t(labelKey)}`, MODEL_PAGE_SIZE.title),
            ...this._createBreak(),
            this._createIndent(1),
            this._createPageButton(t('backToSettings'), true, `${this.cmd} gui`),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(t('pageInfo', safePage, totalPages), COLORS.gray, MODEL_PAGE_SIZE.small),
            { "text": "&nbsp;" },
            this._createPageButton(t('prevPage'), safePage > 1, `${this.cmd} gui endpoints ${normalizedDirection} ${safePage - 1}`),
            { "text": "&nbsp;" },
            this._createPageButton(t('nextPage'), safePage < totalPages, `${this.cmd} gui endpoints ${normalizedDirection} ${safePage + 1}`)
        ];

        if (options.errorMessage) {
            result.push(...this._createBreak(), this._createIndent(1), this._createInfoText(options.errorMessage, COLORS.red, MODEL_PAGE_SIZE.text));
        }

        let group;
        for (const { endpoint, model } of pageItems) {
            if (group !== !!endpoint.builtin) {
                group = !!endpoint.builtin;
                result.push(...this._createBreak(2), this._createSectionHeader(t(group ? 'builtinInterfaces' : 'customAiInterfaces'), MODEL_PAGE_SIZE.title));
            }

            const name = endpointManager.getEndpointDisplayName(endpoint.name, t);
            const supportsModels = endpointManager.supportsModels(endpoint.name);
            const isCurrent = currentEndpointName === endpoint.name && (!supportsModels || this._getCurrentModel(config, endpointManager) === model);
            const canSelect = (!supportsModels || !!model) && this._canUseInCommand(endpoint.name, true) && this._canUseInCommand(model);
            result.push(
                ...this._createBreak(),
                this._createIndent(1),
                this._createInfoText(model ? `${name} · ${model}` : name, COLORS.cyan, MODEL_PAGE_SIZE.text),
                { "text": "&nbsp;" }
            );
            if (isCurrent) {
                result.push(this._createInfoText(`[${t('currentSelection')}]`, COLORS.green, MODEL_PAGE_SIZE.button));
            } else if (canSelect) {
                result.push(this._createPageButton(t('selectEndpoint'), true,
                    `${this.cmd} gui select ${normalizedDirection} ${safePage} ${endpoint.name}${model ? ` ${model}` : ''}`));
            }

            if (!endpoint.builtin) {
                let domain;
                try {
                    domain = new URL(endpoint.url).hostname;
                } catch (e) {
                    domain = String(endpoint.url || '').slice(0, 30);
                }
                const canManage = this._canUseInCommand(endpoint.name, true);
                result.push(
                    { "text": "&nbsp;" },
                    this._createPageButton(t('configureModel'), canManage, `${this.cmd} gui models ${normalizedDirection} ${endpoint.name} 1 local`),
                    { "text": "&nbsp;" },
                    canManage ? {
                        "text": `<font color="${COLORS.red}" size="${MODEL_PAGE_SIZE.small}">[${t('deleteEndpoint')}]</font>`,
                        "command": `${this.cmd} endpoint delete ${endpoint.name};${this.cmd} gui endpoints ${normalizedDirection} ${safePage}`
                    } : this._createInfoText(`[${t('deleteEndpoint')}]`, COLORS.gray, MODEL_PAGE_SIZE.small),
                    ...this._createBreak(),
                    this._createIndent(2),
                    this._createInfoText(`${domain} | ${t('endpointKey')}: ${endpointManager.maskKey(endpoint.key)} | ${endpoint.models.length} ${t('models')}`, COLORS.gray, MODEL_PAGE_SIZE.small)
                );
            }
        }

        if (!items.some(item => !item.endpoint.builtin)) {
            result.push(...this._createBreak(2), this._createSectionHeader(t('customAiInterfaces'), MODEL_PAGE_SIZE.title),
                ...this._createBreak(), this._createIndent(1), this._createInfoText(t('noEndpoints'), COLORS.gray, MODEL_PAGE_SIZE.text));
        }
        result.push(...this._createBreak(2));
        return result;
    }

    _getEndpointSelectionPage(endpointName, config, endpointManager) {
        const index = this._getEndpointSelectionItems(config, endpointManager).findIndex(item => item.endpoint.name === endpointName);
        return index < 0 ? 1 : Math.floor(index / ENDPOINTS_PER_PAGE) + 1;
    }

    _getThinkingMeta(direction) {
        if (direction === 'send') {
            return { modeKey: 'sendMode', commandKey: 'thinkingSendMode' };
        }
        if (direction === 'fallback') {
            return { modeKey: 'fallbackMode', commandKey: 'thinkingFallbackMode' };
        }
        return { modeKey: 'receiveMode', commandKey: 'thinkingReceiveMode' };
    }

    _isDeepSeekV4Model(modelName) {
        return String(modelName || '').toLowerCase().includes('deepseek-v4');
    }

    _buildModelPage(direction, pageNumber, options = {}) {
        const t = this.i18n.t.bind(this.i18n);
        const endpointManager = this.translator.getEndpointManager();
        const normalizedDirection = ['receive', 'send', 'fallback'].includes(direction) ? direction : 'receive';
        const { labelKey, modelLabelKey } = this._getDirectionMeta(normalizedDirection);
        const config = this._getDirectionConfig(normalizedDirection, endpointManager);
        const selectedEndpointName = this._resolveModelPageEndpoint(options.endpointName, config, endpointManager);
        const endpoint = selectedEndpointName === 'google' ? null : endpointManager.getEndpoint(selectedEndpointName);
        const currentEndpointName = endpointManager.getEndpointDisplayName(config.endpoint, t);
        const selectedEndpointLabel = endpointManager.getEndpointDisplayName(selectedEndpointName, t);
        const currentModel = this._getCurrentModel(config, endpointManager);
        const supportsModels = endpointManager.supportsModels(selectedEndpointName);
        const isCurrentEndpoint = (endpointManager.getEndpoint(config.endpoint)?.name || config.endpoint) === selectedEndpointName;
        const selectionPage = this._getEndpointSelectionPage(selectedEndpointName, config, endpointManager);
        const tab = supportsModels && !endpoint?.builtin && options.tab === 'remote' ? 'remote' : 'local';
        const localModels = endpoint ? endpoint.models : [];
        const remoteModels = supportsModels && endpoint && !endpoint.builtin ? this.translator.getEndpointRemoteModels(selectedEndpointName) : [];

        const result = [
            this._createSectionHeader(`${t('modelSettings')} - ${selectedEndpointLabel}`, MODEL_PAGE_SIZE.title),
            ...this._createBreak(),
            this._createIndent(1),
            this._createPageButton(t('backToEndpoints'), true, `${this.cmd} gui endpoints ${normalizedDirection} ${selectionPage}`),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(`${t(labelKey)}: `, COLORS.gray, MODEL_PAGE_SIZE.text),
            this._createInfoText(currentEndpointName, COLORS.cyan, MODEL_PAGE_SIZE.text),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(`${t(modelLabelKey)}: `, COLORS.gray, MODEL_PAGE_SIZE.text),
            this._createInfoText(currentModel || t('noModels'), currentModel ? COLORS.cyan : COLORS.gray, MODEL_PAGE_SIZE.text),
            ...this._createBreak()
        ];

        if (!supportsModels || !endpoint) {
            result.push(...this._createBreak(), this._createIndent(1), this._createInfoText(t('builtinEndpointNoModels'), COLORS.orange, MODEL_PAGE_SIZE.text));
            result.push(...this._createBreak(2), ...this._buildBottomNav());
            return result;
        }

        if (endpoint.builtin) {
            result.push(
                this._createIndent(1),
                this._createInfoText(t('builtinEndpointReadOnly'), COLORS.gray, MODEL_PAGE_SIZE.small),
                ...this._createBreak()
            );
        } else {
            result.push(...this._buildModelTabs(normalizedDirection, selectedEndpointName, tab));
        }

        if (isCurrentEndpoint && config.model && localModels.length > 0 && !localModels.includes(config.model)) {
            result.push(
                ...this._createBreak(),
                this._createIndent(1),
                this._createInfoText(t('modelOutsideList'), COLORS.orange, MODEL_PAGE_SIZE.small)
            );
        }

        if (tab === 'local') {
            result.push(...this._buildLocalModelPage({
                direction: normalizedDirection,
                endpointName: selectedEndpointName,
                pageNumber,
                selectionPage,
                currentModel: isCurrentEndpoint ? currentModel : '',
                models: localModels,
                readOnly: !!endpoint.builtin
            }));
        } else {
            result.push(...this._buildRemoteModelPage({
                direction: normalizedDirection,
                endpointName: selectedEndpointName,
                pageNumber,
                localModels,
                remoteModels
            }));
        }

        result.push(...this._createBreak(2), ...this._buildBottomNav());
        return result;
    }

    _buildModelTabs(direction, endpointName, activeTab) {
        const t = this.i18n.t.bind(this.i18n);
        const canManage = this._canUseInCommand(endpointName, true);
        return [
            this._createIndent(1),
            activeTab === 'local'
                ? this._createInfoText(`[${t('addedModels')}]`, COLORS.green, MODEL_PAGE_SIZE.button)
                : this._createPageButton(t('addedModels'), canManage, `${this.cmd} gui models ${direction} ${endpointName} 1 local`),
            { "text": "&nbsp;" },
            this._createPageButton(t('fetchModels'), canManage, `${this.cmd} gui models ${direction} ${endpointName} 1 fetch`)
        ];
    }

    _buildLocalModelPage({ direction, endpointName, pageNumber, selectionPage, currentModel, models, readOnly = false }) {
        const t = this.i18n.t.bind(this.i18n);
        const { safePage, totalPages, pageItems } = this._paginateItems(models, pageNumber);
        const result = [];

        result.push(...this._buildModelPageNav(direction, endpointName, safePage, totalPages, 'local', false));

        if (pageItems.length === 0) {
            result.push(
                ...this._createBreak(),
                this._createIndent(1),
                this._createInfoText(t('noModels'), COLORS.gray, MODEL_PAGE_SIZE.text)
            );
            return result;
        }

        for (const model of pageItems) {
            const isActiveModel = currentModel === model;
            const canManage = this._canUseInCommand(endpointName, true) && this._canUseInCommand(model);
            result.push(
                ...this._createBreak(),
                this._createIndent(1)
            );
            if (!readOnly && canManage) {
                result.push({
                    "text": `<font color="${COLORS.red}" size="${MODEL_PAGE_SIZE.small}">[${t('deleteEndpoint')}]</font>`,
                    "command": `${this.cmd} gui models ${direction} ${endpointName} ${safePage} remove ${model}`
                }, { "text": "&nbsp;" });
            }
            result.push(isActiveModel
                ? this._createInfoText(`[${model}]`, COLORS.green, MODEL_PAGE_SIZE.button)
                : this._createPageButton(model, canManage, `${this.cmd} gui select ${direction} ${selectionPage} ${endpointName} ${model}`));
        }

        return result;
    }

    _buildRemoteModelPage({ direction, endpointName, pageNumber, localModels, remoteModels }) {
        const t = this.i18n.t.bind(this.i18n);
        const { safePage, totalPages, pageItems } = this._paginateItems(remoteModels, pageNumber);
        const localModelSet = new Set(localModels);
        const result = [];

        result.push(...this._buildModelPageNav(direction, endpointName, safePage, totalPages, 'remote', true));

        if (pageItems.length === 0) {
            result.push(
                ...this._createBreak(),
                this._createIndent(1),
                this._createInfoText(t('noModels'), COLORS.gray, MODEL_PAGE_SIZE.text)
            );
            return result;
        }

        for (const model of pageItems) {
            const isAdded = localModelSet.has(model);
            const canAdd = this._canUseInCommand(endpointName, true) && this._canUseInCommand(model);
            result.push(
                ...this._createBreak(),
                this._createIndent(1),
                isAdded
                    ? this._createInfoText(`[${t('addedModel')}]`, COLORS.green, MODEL_PAGE_SIZE.small)
                    : this._createPageButton(t('addModel'), canAdd, `${this.cmd} gui models ${direction} ${endpointName} ${safePage} add ${model}`),
                { "text": "&nbsp;" },
                this._createInfoText(model, COLORS.white, MODEL_PAGE_SIZE.text)
            );
        }

        return result;
    }

    _buildModelPageNav(direction, endpointName, pageNumber, totalPages, tab, includeLeadingBreak) {
        const t = this.i18n.t.bind(this.i18n);
        const canBrowse = this._canUseInCommand(endpointName, true);
        const result = [];

        if (includeLeadingBreak) {
            result.push(...this._createBreak());
        }

        result.push(
            this._createIndent(1),
            this._createInfoText(t('pageInfo', pageNumber, totalPages), COLORS.gray, MODEL_PAGE_SIZE.small)
        );

        result.push(
            { "text": "&nbsp;" },
            this._createPageButton(
                t('prevPage'),
                canBrowse && pageNumber > 1,
                pageNumber > 1 ? `${this.cmd} gui models ${direction} ${endpointName} ${pageNumber - 1} ${tab}` : ''
            ),
            { "text": "&nbsp;" },
            this._createPageButton(
                t('nextPage'),
                canBrowse && pageNumber < totalPages,
                pageNumber < totalPages ? `${this.cmd} gui models ${direction} ${endpointName} ${pageNumber + 1} ${tab}` : ''
            )
        );

        return result;
    }

    _buildBottomNav() {
        return [];
    }

    _getDirectionMeta(direction) {
        const isFallback = direction === 'fallback';
        return {
            labelKey: isFallback
                ? 'fallbackEndpoint'
                : (direction === 'receive' ? 'receiveEndpoint' : 'sendEndpoint'),
            modelLabelKey: isFallback
                ? 'fallbackModel'
                : (direction === 'receive' ? 'receiveModel' : 'sendModel')
        };
    }

    _getDirectionConfig(direction, endpointManager) {
        switch (direction) {
            case 'receive':
                return endpointManager.getReceiveConfig();
            case 'send':
                return endpointManager.getSendConfig();
            case 'fallback':
                return endpointManager.getFallbackConfig();
            default:
                return endpointManager.getReceiveConfig();
        }
    }

    _getCurrentModel(config, endpointManager) {
        if (!config || !endpointManager.supportsModels(config.endpoint)) {
            return '';
        }

        const endpoint = endpointManager.getEndpoint(config.endpoint);
        if (!endpoint) {
            return config.model || '';
        }

        return config.model || endpoint.models[0] || '';
    }

    _getMainPageModel(config, endpointManager, t) {
        if (!config) {
            return t('noModels');
        }

        const name = endpointManager.getEndpointDisplayName(config.endpoint, t);
        if (!endpointManager.supportsModels(config.endpoint)) return name;
        return `${name} · ${this._getCurrentModel(config, endpointManager) || t('noModels')}`;
    }

    _resolveModelPageEndpoint(endpointName, config, endpointManager) {
        const normalizedEndpointName = typeof endpointName === 'string' ? endpointName.trim().toLowerCase() : '';
        if (normalizedEndpointName === 'google') {
            return 'google';
        }

        const endpoint = normalizedEndpointName && endpointManager.getEndpoint(endpointName);
        if (endpoint) {
            return endpoint.name;
        }

        return endpointManager.getEndpoint(config.endpoint)?.name || config.endpoint || 'google';
    }

    _paginateItems(items, pageNumber, perPage = MODELS_PER_PAGE) {
        const normalizedItems = Array.isArray(items) ? items : [];
        const totalPages = Math.max(1, Math.ceil(normalizedItems.length / perPage));
        const safePage = Math.min(Math.max(parseInt(pageNumber, 10) || 1, 1), totalPages);
        const pageItems = normalizedItems.slice((safePage - 1) * perPage, safePage * perPage);

        return { safePage, totalPages, pageItems };
    }

    _buildCacheSettings() {
        const cfg = this.mod.settings;
        const t = this.i18n.t.bind(this.i18n);
        const cacheStats = this.translator.getCacheStats();
        const cacheSettings = cfg.cache || {};

        const result = [
            this._createSectionHeader(t('cacheSettings')),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(t('cacheSettings') + ': '),
            this._createToggle(t(cfg.useCache ? 'enabled' : 'disabled'), cfg.useCache, `${this.cmd} config useCache ${!cfg.useCache};${this.cmd} gui`)
        ];

        if (cacheStats) {
            const usedPercentage = (cacheStats.size / cacheStats.maxSize * 100).toFixed(1);
            const totalRequests = cacheStats.hits + cacheStats.misses;
            const autoSaveInterval = cacheSettings.autoSaveInterval || 0;

            result.push(
                ...this._createBreak(),
                this._createIndent(1),
                this._createInfoText(`${t('basicInfo')}`, COLORS.purple),
                ...this._createBreak(),
                this._createIndent(2),
                this._createInfoText(`• ${t('cacheStatus', cacheStats.size, cacheStats.maxSize, usedPercentage)}`),
                ...this._createBreak(),
                this._createIndent(2),
                this._createInfoText(`• ${t('hitStats', cacheStats.hitRate, cacheStats.hits, cacheStats.misses, totalRequests)}`),
                ...this._createBreak(),
                this._createIndent(2),
                this._createInfoText(`• ${t('cacheState', t(cacheStats.enabled ? 'cacheStateEnabled' : 'cacheStateDisabled'), cacheStats.modified ? t('cacheModified') : '')}`),
                ...this._createBreak(),
                this._createIndent(2),
                this._createInfoText(`• ${t('autoSave', autoSaveInterval ? t('autoSaveMinutes', autoSaveInterval) : t('autoSaveDisabled'), cacheStats.added, cacheStats.saves)}`),
                { "text": "&nbsp;&nbsp;" },
                { "text": `<font color="${COLORS.blue}" size="+20">[${t('saveNow')}]</font>`, "command": `${this.cmd} cache save;${this.cmd} gui` },
                ...this._createBreak(),
                this._createIndent(2),
                this._createInfoText(`${t('maxCacheEntries')}: `, COLORS.gray),
                ...this._createValueButtons([5000, 10000, 20000, 50000], cacheSettings.maxSize, `${this.cmd} config cacheMaxSize`),
                ...this._createBreak(),
                this._createIndent(2),
                this._createInfoText(`${t('autoSaveInterval')}: `, COLORS.gray),
                ...this._createValueButtons([0, 5, 10, 30], autoSaveInterval, `${this.cmd} config cacheInterval`),
                ...this._createBreak(),
                this._createIndent(2),
                this._createInfoText(`${t('writeThreshold')}: `, COLORS.gray),
                ...this._createValueButtons([50, 100, 200, 500], cacheSettings.writeThreshold, `${this.cmd} config cacheWriteThreshold`),
                ...this._createBreak(),
                this._createIndent(2),
                this._createInfoText(`${t('cleanupPercentage')}: `, COLORS.gray),
                ...this._createValueButtons([0.1, 0.2, 0.3, 0.5], cacheSettings.cleanupPercentage, `${this.cmd} config cacheCleanupPercentage`, (a, b) => Math.abs(a - b) < 0.01)
            );
        }

        result.push(...this._createBreak());
        return result;
    }

    _buildInterfaceLanguage() {
        const t = this.i18n.t.bind(this.i18n);
        const currentInterfaceLang = this.translator.getInterfaceLanguage();
        return [
            this._createSectionHeader(t('interfaceLanguage')),
            ...this._createBreak(),
            this._createIndent(1),
            ...this._createLangButtons(GUI_LANGS, currentInterfaceLang, `${this.cmd} config interfaceLanguage`),
            ...this._createBreak()
        ];
    }

    _buildDonateSection() {
        const t = this.i18n.t.bind(this.i18n);
        return [
            this._createIndent(1),
            {
                "text": `<font color="${COLORS.blue}" size="${MAIN_PAGE_SIZE.action}">[${t('donateButton')}]</font>`,
                "command": `${this.cmd} gui donate`
            },
            ...this._createBreak()
        ];
    }

    _buildDonatePage() {
        const t = this.i18n.t.bind(this.i18n);
        return [
            this._createSectionHeader(t('donateThanks')),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(t('donateCurrency'), COLORS.purple, "+22"),
            { "text": "&nbsp;&nbsp;" },
            this._createInfoText(t('donateAsset'), COLORS.cyan, "+22"),
            ...this._createBreak(),
            this._createIndent(1),
            this._createInfoText(t('donateNetworkLabel'), COLORS.purple, "+22"),
            { "text": "&nbsp;&nbsp;" },
            this._createInfoText(t('donateNetwork'), COLORS.cyan, "+22"),
            ...this._createBreak(2),
            this._createIndent(1),
            this._createInfoText(`${t('donateAddress')}: `, COLORS.gray, "+19"),
            this._createInfoText(DONATION.address, COLORS.white, "+19"),
            { "text": "&nbsp;&nbsp;" },
            {
                "text": `<font color="${COLORS.blue}" size="+19">[${t('donateCopyAddress')}]</font>`,
                "command": `${this.cmd} gui donate copy`
            },
            ...this._createBreak(2),
            this._createIndent(1),
            this._createInfoText(t('donateWrongNetwork'), COLORS.orange, "+18"),
            ...this._createBreak(2),
            this._createIndent(1),
            {
                "text": `<font color="${COLORS.blue}" size="${MAIN_PAGE_SIZE.action}">[${t('backToSettings')}]</font>`,
                "command": `${this.cmd} gui`
            },
            ...this._createBreak()
        ];
    }



    _createSectionHeader(text, size = MAIN_PAGE_SIZE.section) {
        return { "text": `<font color="${COLORS.yellow}" size="${size}">${this._escapeText(text)}</font>` };
    }

    _createSeparator() {
        return [
            { "text": `<font color="${COLORS.gray}" size="+20">━━━━━━━━━━━━━━━━━━━━━━━━━━━━</font>` },
            { "text": "<br>" }
        ];
    }

    _createIndent(level = 1) {
        const indent = "&nbsp;&nbsp;&nbsp;&nbsp;".repeat(level);
        return { "text": indent };
    }



    _createBreak(count = 1) {
        const breaks = [];
        for (let i = 0; i < count; i++) breaks.push({ "text": "<br>" });
        return breaks;
    }

    _createToggle(text, isEnabled, command, size = MAIN_PAGE_SIZE.body) {
        return { "text": `<font color="${isEnabled ? COLORS.green : COLORS.red}" size="${size}">[${text}]</font>`, "command": command };
    }

    _createPageButton(text, enabled, command) {
        return enabled
            ? { "text": `<font color="${COLORS.blue}" size="${MODEL_PAGE_SIZE.button}">[${this._escapeText(text)}]</font>`, "command": command }
            : { "text": `<font color="${COLORS.gray}" size="${MODEL_PAGE_SIZE.button}">[${this._escapeText(text)}]</font>` };
    }

    _createLangButtons(langs, currentLang, cmdPrefix) {
        return langs.map(lang => ({
            "text": `<font color="${currentLang === lang ? COLORS.green : COLORS.blue}" size="${MAIN_PAGE_SIZE.body}">[${this._formatButtonLabel(lang)}]</font>`,
            "command": `${cmdPrefix} ${lang};${this.cmd} gui`
        })).reduce((acc, item) => {
            acc.push(item);
            acc.push({ "text": "&nbsp;" });
            return acc;
        }, []);
    }

    _formatButtonLabel(text) {
        return this._escapeText(text).replace(/-/g, '&#8209;');
    }

    _createValueButtons(values, currentValue, cmdPrefix, compareFn = (a, b) => a === b, labelFn = value => value) {
        return values.map(value => ({
            "text": `<font color="${compareFn(currentValue, value) ? COLORS.green : COLORS.blue}" size="${MAIN_PAGE_SIZE.body}">[${this._formatButtonLabel(labelFn(value))}]</font>`,
            "command": `${cmdPrefix} ${value};${this.cmd} gui`
        })).reduce((acc, item) => {
            acc.push(item);
            acc.push({ "text": "&nbsp;" });
            return acc;
        }, []);
    }

    _createModeButtons(values, currentValue, cmdPrefix, labelFn = value => value, size = MAIN_PAGE_SIZE.body) {
        return values.map(value => ({
            "text": `<font color="${currentValue === value ? COLORS.green : COLORS.blue}" size="${size}">${labelFn(value)}</font>`,
            "command": `${cmdPrefix} ${value};${this.cmd} gui`
        })).reduce((acc, item) => {
            acc.push(item);
            acc.push({ "text": "&nbsp;&nbsp;" });
            return acc;
        }, []);
    }

    _createInfoText(text, color = COLORS.white, size = MAIN_PAGE_SIZE.body) {
        return { "text": `<font color="${color}" size="${size}">${this._escapeText(text)}</font>` };
    }

    _canUseInCommand(value, singleToken = false) {
        return typeof value === 'string' && !/[;\x00-\x1f\x7f]/.test(value) && (!singleToken || !/[\s"']/.test(value));
    }

    _escapeText(value) {
        return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    }
}

Gui.SUPPORTED_INTERFACE_LANGUAGES = GUI_LANGS;
Gui.DONATION = DONATION;

module.exports = Gui;
