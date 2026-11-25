/**
 * command.js
 * Command handling module - Process user commands
 */

'use strict';

const { spawn } = require('child_process');
const Gui = require('./gui');
const { AVAILABLE_LANGUAGES } = require('./core/translation-service');
const { SUPPORTED_INTERFACE_LANGUAGES: INTERFACE_LANGUAGES } = require('./managers/i18n-manager');
const { normalizeLanguageCode } = require('./utils/language-codes');

const CONTEXT_MAX_MESSAGES_UNLIMITED = -1;
const CONTEXT_MAX_MESSAGES_LIMIT = 100;

function receiveChannelEffect(labelKey) {
  return (value, mod, utils) => {
    const statusKey = value ? 'receiveChannelOn' : 'receiveChannelOff';
    mod.command.message(utils.t('receiveChannelStatus', utils.t(labelKey), utils.t(statusKey)));
  };
}

function parseContextMaxMessages(value) {
  const text = String(value).trim().toLowerCase();
  if (['off', 'false', 'disabled', 'disable', 'none', '关闭', '關閉'].includes(text)) return 0;
  if (['unlimited', 'infinite', 'infinity', 'all', '无限', '不限'].includes(text)) return CONTEXT_MAX_MESSAGES_UNLIMITED;
  return parseInt(value, 10);
}

function formatContextMaxMessages(value, utils) {
  if (value === CONTEXT_MAX_MESSAGES_UNLIMITED) return utils.t('contextUnlimited');
  return value === 0 ? utils.t('thinkingMode_off') : value;
}

/**
 * Configuration item schema definition
 */
const SETTINGS_SCHEMA = {
  // Basic configuration
  'enabled': {
    type: 'boolean',
    default: true,
    description: 'Module enabled status',
    applyEffect: (value, mod, utils) => mod.command.message(utils.t(value ? 'moduleEnabled' : 'moduleDisabled'))
  },
  'sourceLang': {
    type: 'string',
    default: 'auto',
    description: 'Source language',
    processInput: normalizeLanguageCode,
    validate: (value) => AVAILABLE_LANGUAGES.includes(value) || value === 'auto',
    validateMessage: (value, utils) => utils.t('invalidLanguage', value),
    applyEffect: (value, mod, utils) => mod.command.message(utils.t('sourceLanguageChanged', value))
  },
  'targetLang': {
    type: 'string',
    default: 'en',
    description: 'Target language',
    processInput: normalizeLanguageCode,
    validate: (value) => AVAILABLE_LANGUAGES.includes(value) && value !== 'auto',
    validateMessage: (value, utils) => {
      if (!AVAILABLE_LANGUAGES.includes(value)) return utils.t('invalidLanguage', value);
      if (value === 'auto') return utils.t('targetLanguageAuto');
      return '';
    },
    applyEffect: (value, mod, utils) => mod.command.message(utils.t('targetLanguageChanged', value))
  },
  'sendMode': {
    type: 'boolean',
    default: true,
    description: 'Send mode',
    applyEffect: (value, mod, utils) => mod.command.message(utils.t('sendModeStatus', value ? utils.t('sendModeEnabled', mod.settings.sendLang) : utils.t('sendModeDisabled')))
  },
  'sendLang': {
    type: 'string',
    default: 'en',
    description: 'Send language',
    processInput: normalizeLanguageCode,
    validate: (value) => AVAILABLE_LANGUAGES.includes(value),
    validateMessage: (value, utils) => utils.t('invalidLanguage', value),
    applyEffect: (value, mod, utils) => {
      mod.settings.sendMode = true;
      mod.command.message(utils.t('sendLanguageChanged', value));
    }
  },

  // Receive channel switches
  'receiveChannelSay': {
    type: 'boolean',
    default: true,
    description: 'Receive channel: say',
    path: 'receiveChannel.say',
    applyEffect: receiveChannelEffect('channelSay')
  },
  'receiveChannelParty': {
    type: 'boolean',
    default: true,
    description: 'Receive channel: party',
    path: 'receiveChannel.party',
    applyEffect: receiveChannelEffect('channelParty')
  },
  'receiveChannelGuild': {
    type: 'boolean',
    default: true,
    description: 'Receive channel: guild',
    path: 'receiveChannel.guild',
    applyEffect: receiveChannelEffect('channelGuild')
  },
  'receiveChannelTrade': {
    type: 'boolean',
    default: true,
    description: 'Receive channel: trade',
    path: 'receiveChannel.trade',
    applyEffect: receiveChannelEffect('channelTrade')
  },
  'receiveChannelTeam': {
    type: 'boolean',
    default: true,
    description: 'Receive channel: team',
    path: 'receiveChannel.team',
    applyEffect: receiveChannelEffect('channelTeam')
  },
  'receiveChannelGlobal': {
    type: 'boolean',
    default: true,
    description: 'Receive channel: global',
    path: 'receiveChannel.global',
    applyEffect: receiveChannelEffect('channelGlobal')
  },

  // Interface language settings
  'interfaceLanguage': {
    type: 'string',
    default: 'en',
    description: 'Interface language',
    processInput: normalizeLanguageCode,
    validate: (value) => INTERFACE_LANGUAGES.includes(value),
    validateMessage: (value, utils) => utils.t('invalidLanguage', value),
    applyEffect: async (value, mod, utils) => {
      const success = await utils.translator.setInterfaceLanguage(value);
      if (success) {
        mod.command.message(utils.translator.getI18n().t('interfaceLanguageChanged', value));
      } else {
        mod.command.message(utils.t('interfaceLanguageChangeFailed'));
      }
      return success;
    }
  },

  // Cache configuration
  'useCache': {
    type: 'boolean',
    default: true,
    description: 'Enable cache',
    applyEffect: (value, mod, utils) => {
      utils.translator.setCacheEnabled(value);
      mod.command.message(utils.t('cacheEnabled', value ? utils.t('enabled') : utils.t('disabled')));
    }
  },
  'cacheMaxSize': {
    type: 'number',
    default: 20000,
    description: 'Maximum cache entries',
    path: 'cache.maxSize',
    processInput: Number,
    validate: (value) => Number.isSafeInteger(value) && value > 0,
    validateMessage: (value, utils) => utils.t('positiveInteger'),
    applyEffect: (value, mod, utils) => {
      utils.translator.updateCacheConfig({ maxSize: value }).then(config =>
        mod.command.message(utils.t('maxCacheSet', config.maxSize)));
    }
  },
  'cacheInterval': {
    type: 'number',
    default: 10,
    description: 'Auto-save interval (minutes)',
    path: 'cache.autoSaveInterval',
    validate: (value) => value >= 0,
    validateMessage: (value, utils) => utils.t('nonNegativeNumber'),
    applyEffect: (value, mod, utils) => {
      const MAX_INTERVAL_MINUTES = 1440;
      const effectiveInterval = Math.min(value, MAX_INTERVAL_MINUTES);
      if (value > MAX_INTERVAL_MINUTES) {
        mod.command.message(utils.t('maxIntervalWarning', value, MAX_INTERVAL_MINUTES));
      }
      utils.translator.updateCacheConfig({ autoSaveInterval: effectiveInterval }).then(config =>
        mod.command.message(utils.t('autoSaveSet', effectiveInterval)));
    }
  },
  'cacheWriteThreshold': {
    type: 'number',
    default: 100,
    description: 'Write threshold',
    path: 'cache.writeThreshold',
    validate: (value) => value > 0,
    validateMessage: (value, utils) => utils.t('positiveNumber'),
    applyEffect: (value, mod, utils) => {
      utils.translator.updateCacheConfig({ writeThreshold: value });
      mod.command.message(utils.t('writeThresholdSet', value));
    }
  },
  'cacheCleanupPercentage': {
    type: 'number',
    default: 0.2,
    description: 'Cleanup percentage',
    path: 'cache.cleanupPercentage',
    validate: (value) => value > 0 && value <= 1,
    validateMessage: (value, utils) => utils.t('percentageRange'),
    applyEffect: (value, mod, utils) => {
      utils.translator.updateCacheConfig({ cleanupPercentage: value });
      mod.command.message(utils.t('cleanupPercentageSet', value));
    }
  },

  // Thinking configuration
  'thinkingReceiveMode': {
    type: 'string',
    default: 'off',
    description: 'Receive thinking mode',
    path: 'thinking.receiveMode',
    processInput: (value) => String(value || '').trim().toLowerCase(),
    validate: (value) => ['off', 'default'].includes(value),
    validateMessage: (value, utils) => utils.t('thinkingModeInvalid'),
    applyEffect: (value, mod, utils) => {
      const config = utils.translator.updateThinkingConfig({ receiveMode: value });
      mod.command.message(utils.t('thinkingReceiveModeSet', utils.t(`thinkingMode_${config.receiveMode}`)));
    }
  },
  'thinkingSendMode': {
    type: 'string',
    default: 'off',
    description: 'Send thinking mode',
    path: 'thinking.sendMode',
    processInput: (value) => String(value || '').trim().toLowerCase(),
    validate: (value) => ['off', 'default'].includes(value),
    validateMessage: (value, utils) => utils.t('thinkingModeInvalid'),
    applyEffect: (value, mod, utils) => {
      const config = utils.translator.updateThinkingConfig({ sendMode: value });
      mod.command.message(utils.t('thinkingSendModeSet', utils.t(`thinkingMode_${config.sendMode}`)));
    }
  },
  'thinkingFallbackMode': {
    type: 'string',
    default: 'off',
    description: 'Fallback thinking mode',
    path: 'thinking.fallbackMode',
    processInput: (value) => String(value || '').trim().toLowerCase(),
    validate: (value) => ['off', 'default'].includes(value),
    validateMessage: (value, utils) => utils.t('thinkingModeInvalid'),
    applyEffect: (value, mod, utils) => {
      const config = utils.translator.updateThinkingConfig({ fallbackMode: value });
      mod.command.message(utils.t('thinkingFallbackModeSet', utils.t(`thinkingMode_${config.fallbackMode}`)));
    }
  },

  // Context configuration
  'contextReceiveMaxMessages': {
    type: 'number',
    default: 0,
    description: 'Receive context max messages',
    path: 'context.receiveMaxMessages',
    processInput: parseContextMaxMessages,
    validate: (value) => value === CONTEXT_MAX_MESSAGES_UNLIMITED || (Number.isInteger(value) && value >= 0 && value <= CONTEXT_MAX_MESSAGES_LIMIT),
    formatValue: formatContextMaxMessages,
    validateMessage: (value, utils) => utils.t('contextSizeRange'),
    applyEffect: (value, mod, utils) => {
      const config = utils.translator.updateContextConfig({ receiveMaxMessages: value });
      mod.command.message(utils.t('contextReceiveMaxMessagesSet', formatContextMaxMessages(config.receiveMaxMessages, utils)));
    }
  },
  'contextSendMaxMessages': {
    type: 'number',
    default: 0,
    description: 'Send context max messages',
    path: 'context.sendMaxMessages',
    processInput: parseContextMaxMessages,
    validate: (value) => value === CONTEXT_MAX_MESSAGES_UNLIMITED || (Number.isInteger(value) && value >= 0 && value <= CONTEXT_MAX_MESSAGES_LIMIT),
    formatValue: formatContextMaxMessages,
    validateMessage: (value, utils) => utils.t('contextSizeRange'),
    applyEffect: (value, mod, utils) => {
      const config = utils.translator.updateContextConfig({ sendMaxMessages: value });
      mod.command.message(utils.t('contextSendMaxMessagesSet', formatContextMaxMessages(config.sendMaxMessages, utils)));
    }
  }
};

/**
 * Config handler class
 */
class ConfigHandler {
  constructor(mod, utils) {
    this.mod = mod;
    this.utils = utils;
    this.schema = SETTINGS_SCHEMA;
  }

  async handleConfigCommand(key, value) {
    const schema = this.schema[key];
    if (!schema) {
      this.mod.command.message(this.utils.t('invalidKey', key));
      return;
    }

    if (value === undefined) {
      const currentValue = this.getConfigValue(key);
      const displayValue = schema.formatValue ? schema.formatValue(currentValue, this.utils) : currentValue;
      this.mod.command.message(`${schema.description}: ${displayValue}`);
      return;
    }

    let processedValue = this.processValue(value, schema);

    if (schema.validate && !schema.validate(processedValue)) {
      this.mod.command.message(schema.validateMessage ? schema.validateMessage(value, this.utils) : this.utils.t('valueError', value));
      return;
    }

    const previousValue = this.getConfigValue(key);
    this.setConfigValue(key, processedValue);

    if (schema.applyEffect) {
      const effectResult = schema.applyEffect(processedValue, this.mod, this.utils);
      const success = effectResult && typeof effectResult.then === 'function'
        ? await effectResult
        : effectResult;

      if (success === false) {
        this.setConfigValue(key, previousValue);
        return;
      }
    }

    this.utils.translator.chatHooks.onSettingsChanged();
    this.mod.saveSettings();
  }

  processValue(value, schema) {
    if (schema.processInput) return schema.processInput(value);

    switch (schema.type) {
      case 'boolean':
        if (value === 'true' || value === 'on' || value === '1') return true;
        if (value === 'false' || value === 'off' || value === '0') return false;
        return Boolean(value);
      case 'number':
        const num = parseFloat(value);
        return isNaN(num) ? 0 : num;
      case 'array':
        if (Array.isArray(value)) return value;
        if (typeof value === 'string') return value.split(',').map(v => v.trim());
        return [value];
      default:
        return value;
    }
  }

  getConfigValue(key) {
    const schema = this.schema[key];
    if (!schema) return undefined;

    return schema.path
      ? this.getValueByPath(this.mod.settings, schema.path)
      : (this.mod.settings[key] !== undefined ? this.mod.settings[key] : schema.default);
  }

  setConfigValue(key, value) {
    const schema = this.schema[key];
    if (!schema) return;

    schema.path
      ? this.setValueByPath(this.mod.settings, schema.path, value)
      : this.mod.settings[key] = value;
  }

  getValueByPath(obj, path) {
    const parts = path.split('.');
    let current = obj;
    for (const part of parts) {
      if (current === undefined || current === null) return undefined;
      current = current[part];
    }
    return current;
  }

  setValueByPath(obj, path, value) {
    const parts = path.split('.');
    let current = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (current[part] === undefined || current[part] === null) {
        current[part] = {};
      }
      current = current[part];
    }
    current[parts[parts.length - 1]] = value;
  }
}

/**
 * Command handler module
 */
class CommandHandler {
  constructor(mod, translator) {
    this.mod = mod;
    this.translator = translator;
    this.i18n = translator.getI18n();
    this.t = (key, ...args) => this.i18n.t(key, ...args);

    const utils = {
      translator: this.translator,
      t: this.t
    };
    this.configHandler = new ConfigHandler(mod, utils);

    // Initialize GUI
    this.gui = new Gui(mod, this.translator);
    this.gui.init();
  }

  registerCommands() {
    this.mod.command.add('translate', {
      $default: () => this.showGui(),
      list: () => this.showCommandList(),
      apilog: () => this.toggleApiLogCmd(),

      // Endpoint management commands
      endpoint: {
        $none: () => this.listEndpointsCmd(),
        add: (...args) => this.addEndpointCmd(args),
        'fetch-models': (name) => this.fetchEndpointModelsCmd(name),
        models: (...args) => this.setEndpointModelsCmd(args),
        delete: (name) => this.deleteEndpointCmd(name),
        list: () => this.listEndpointsCmd(),
        receive: (name, ...modelParts) => this.setReceiveEndpointCmd(name, modelParts.join(' ')),
        send: (name, ...modelParts) => this.setSendEndpointCmd(name, modelParts.join(' ')),
        fallback: (name, ...modelParts) => this.setFallbackEndpointCmd(name, modelParts.join(' '))
      },

      // Cache commands
      cache: {
        $none: () => this.showGui(),
        search: keyword => this.searchCacheItems(keyword),
        remove: this.getCacheRemoveCommands(),
        save: () => this.saveCache()
      },

      // Interface language
      interface: {
        $default: (lang) => this.setInterfaceLanguage(lang),
        list: () => this.listInterfaceLanguages()
      },

      // Configuration commands
      config: {
        $default: () => this.showGui(),
        enabled: (value) => this.configHandler.handleConfigCommand('enabled', value),
        sendMode: (value) => this.configHandler.handleConfigCommand('sendMode', value),
        sourceLang: (value) => this.configHandler.handleConfigCommand('sourceLang', value),
        targetLang: (value) => this.configHandler.handleConfigCommand('targetLang', value),
        sendLang: (value) => this.configHandler.handleConfigCommand('sendLang', value),
        receiveChannelSay: (value) => this.configHandler.handleConfigCommand('receiveChannelSay', value),
        receiveChannelParty: (value) => this.configHandler.handleConfigCommand('receiveChannelParty', value),
        receiveChannelGuild: (value) => this.configHandler.handleConfigCommand('receiveChannelGuild', value),
        receiveChannelTrade: (value) => this.configHandler.handleConfigCommand('receiveChannelTrade', value),
        receiveChannelTeam: (value) => this.configHandler.handleConfigCommand('receiveChannelTeam', value),
        receiveChannelGlobal: (value) => this.configHandler.handleConfigCommand('receiveChannelGlobal', value),
        interfaceLanguage: (value) => this.configHandler.handleConfigCommand('interfaceLanguage', value),
        useCache: (value) => this.configHandler.handleConfigCommand('useCache', value),
        cacheMaxSize: (value) => this.configHandler.handleConfigCommand('cacheMaxSize', value),
        cacheInterval: (value) => this.configHandler.handleConfigCommand('cacheInterval', value),
        cacheWriteThreshold: (value) => this.configHandler.handleConfigCommand('cacheWriteThreshold', value),
        cacheCleanupPercentage: (value) => this.configHandler.handleConfigCommand('cacheCleanupPercentage', value),
        thinkingReceiveMode: (value) => this.configHandler.handleConfigCommand('thinkingReceiveMode', value),
        thinkingSendMode: (value) => this.configHandler.handleConfigCommand('thinkingSendMode', value),
        thinkingFallbackMode: (value) => this.configHandler.handleConfigCommand('thinkingFallbackMode', value),
        contextReceiveMaxMessages: (value) => this.configHandler.handleConfigCommand('contextReceiveMaxMessages', value),
        contextSendMaxMessages: (value) => this.configHandler.handleConfigCommand('contextSendMaxMessages', value)
      },

      gui: {
        $none: () => this.showGui(),
        donate: {
          $none: () => this.showDonatePage(),
          copy: () => this.copyDonateAddressAndShowPage()
        },
        endpoints: (direction, page) => this.handleGuiEndpointsCmd(direction, page),
        select: (direction, page, endpointName, ...modelParts) => this.handleGuiSelectCmd(direction, page, endpointName, modelParts.join(' ')),
        models: (direction, endpointName, page, action, ...rest) => this.handleGuiModelsCmd(direction, endpointName, page, action, rest)
      }
    });
  }



  /**
   * Add endpoint command
   * Usage: translate endpoint add <name> <url> <key>
   */
  addEndpointCmd(args) {
    if (args.length < 3) {
      this.mod.command.message(this.t('addEndpointUsage'));
      this.mod.command.message('translate endpoint add <name> <url> <key>');
      return;
    }

    const [name, url, ...keyParts] = args;
    const key = keyParts.join(' ');
    const result = this.translator.addEndpoint(name, url, key);

    this.mod.command.message(this.t(result.message, result.success ? result.name : name));
  }

  /**
   * Set endpoint models command
   * Usage: translate endpoint models <name> <model1,model2,...>
   */
  setEndpointModelsCmd(args) {
    if (args.length < 2) {
      this.mod.command.message(this.t('modelsEndpointUsage'));
      this.mod.command.message('translate endpoint models <name> <model1,model2,...>');
      return;
    }

    const [name, ...modelArgs] = args;
    const models = modelArgs.join(' ').split(',').map(m => m.trim());
    const result = this.translator.setEndpointModels(name, models);

    if (result.success) {
      const modelText = result.models.length > 0 ? result.models.join(', ') : this.t('noModels');
      this.mod.command.message(this.t(result.message, result.name, modelText));
    } else {
      this.mod.command.message(this.t(result.message, name));
    }
  }

  /**
   * Fetch endpoint models command
   * Usage: translate endpoint fetch-models <name>
   */
  async fetchEndpointModelsCmd(name) {
    if (!name) {
      this.mod.command.message(this.t('fetchModelsUsage'));
      this.mod.command.message('translate endpoint fetch-models <name>');
      return;
    }

    try {
      const result = await this.translator.fetchEndpointModels(name);
      if (result.success) {
        this.mod.command.message(this.t(result.message, result.name, result.count));
      } else {
        this.mod.command.message(this.t(result.message, name));
      }
    } catch (error) {
      this.mod.command.message(this.t('endpointModelsFetchFailed', name, error.message || this.t('unknownError')));
    }
  }

  /**
   * Delete endpoint command
   */
  deleteEndpointCmd(name) {
    if (!name) {
      this.mod.command.message(this.t('endpointNameRequired'));
      return;
    }

    const result = this.translator.removeEndpoint(name);
    this.mod.command.message(this.t(result.message, result.success ? result.name : name));
  }

  /**
   * List all endpoints
   */
  listEndpointsCmd() {
    const endpoints = this.translator.listEndpoints();
    const endpointManager = this.translator.getEndpointManager();
    const receiveConfig = this.translator.getReceiveConfig();
    const sendConfig = this.translator.getSendConfig();
    const fallbackConfig = this.translator.getFallbackConfig();

    this.mod.command.message(this.t('endpointList'));

    // Show Google Translate (Built-in)
    const isReceiveGoogle = receiveConfig.endpoint === 'google';
    const isSendGoogle = sendConfig.endpoint === 'google';
    const isFallbackGoogle = fallbackConfig.endpoint === 'google';
    this.mod.command.message(`  [google] ${this.t('googleTranslate')} (${this.t('builtin')})${isReceiveGoogle ? ' [R]' : ''}${isSendGoogle ? ' [S]' : ''}${isFallbackGoogle ? ' [F]' : ''}`);

    if (endpoints.length === 0) {
      this.mod.command.message(`  ${this.t('noEndpointsConfigured')}`);
    } else {
      for (const ep of endpoints) {
        const isReceive = receiveConfig.endpoint === ep.name;
        const isSend = sendConfig.endpoint === ep.name;
        const isFallback = fallbackConfig.endpoint === ep.name;
        const markers = `${isReceive ? ' [R]' : ''}${isSend ? ' [S]' : ''}${isFallback ? ' [F]' : ''}`;
        this.mod.command.message(`  [${ep.name}] ${ep.builtin ? endpointManager.getEndpointDisplayName(ep, this.t) : ep.url}${markers}`);
        if (endpointManager.supportsModels(ep)) {
          const models = ep.models.length > 0 ? ep.models.join(', ') : this.t('noModels');
          this.mod.command.message(`    ${this.t('models')}: ${models}`);
        } else {
          this.mod.command.message(`    ${this.t('builtinEndpointNoModels')}`);
        }
      }
    }

    this.mod.command.message('');
    this.mod.command.message(`${this.t('receiveConfig')}: ${receiveConfig.endpoint}${receiveConfig.model ? ':' + receiveConfig.model : ''}`);
    this.mod.command.message(`${this.t('sendConfig')}: ${sendConfig.endpoint}${sendConfig.model ? ':' + sendConfig.model : ''}`);
    this.mod.command.message(`${this.t('fallbackConfig')}: ${fallbackConfig.endpoint}${fallbackConfig.model ? ':' + fallbackConfig.model : ''}`);
  }

  /**
   * Set receive endpoint
   */
  setReceiveEndpointCmd(name, model = '') {
    if (!name) {
      this.mod.command.message(this.t('endpointNameRequired'));
      this.mod.command.message('translate endpoint receive <name> [model]');
      return;
    }

    const result = this.translator.setReceiveEndpoint(name, model);
    if (result.success) {
      if (result.model) {
        this.mod.command.message(this.t(result.message, result.endpoint, result.model));
      } else {
        this.mod.command.message(this.t('receiveEndpointSetSimple', result.endpoint));
      }
    } else {
      this.mod.command.message(this.t(result.message, name));
    }
  }

  /**
   * Set send endpoint
   */
  setSendEndpointCmd(name, model = '') {
    if (!name) {
      this.mod.command.message(this.t('endpointNameRequired'));
      this.mod.command.message('translate endpoint send <name> [model]');
      return;
    }

    const result = this.translator.setSendEndpoint(name, model);
    if (result.success) {
      if (result.model) {
        this.mod.command.message(this.t(result.message, result.endpoint, result.model));
      } else {
        this.mod.command.message(this.t('sendEndpointSetSimple', result.endpoint));
      }
    } else {
      this.mod.command.message(this.t(result.message, name));
    }
  }

  /**
   * Set fallback endpoint
   */
  setFallbackEndpointCmd(name, model = '') {
    if (!name) {
      this.mod.command.message(this.t('endpointNameRequired'));
      this.mod.command.message('translate endpoint fallback <name> [model]');
      return;
    }

    const result = this.translator.setFallbackEndpoint(name, model);
    if (result.success) {
      if (result.model) {
        this.mod.command.message(this.t(result.message, result.endpoint, result.model));
      } else {
        this.mod.command.message(this.t('fallbackEndpointSetSimple', result.endpoint));
      }
    } else {
      this.mod.command.message(this.t(result.message, name));
    }
  }



  showCommandList() {
    const messages = [
      this.t('commandList'),
      this.t('commandListItem', 'translate', this.t('openGuiDesc')),
      this.t('commandListItem', 'translate gui', this.t('openGuiSettingsDesc')),
      this.t('commandListItem', 'translate list', this.t('showCommandsDesc')),
      this.t('commandCategory', this.t('basicSettings')),
      this.t('commandListItem', 'translate config enabled [true|false]', this.t('toggleModuleDesc')),
      this.t('commandListItem', 'translate config sendMode [true|false]', this.t('toggleSendModeDesc')),
      this.t('commandCategory', this.t('languageSettings')),
      this.t('commandListItem', 'translate config sourceLang [' + this.t('languageCodePlaceholder') + ']', this.t('setSourceLangDesc')),
      this.t('commandListItem', 'translate config targetLang [' + this.t('languageCodePlaceholder') + ']', this.t('setTargetLangDesc')),
      this.t('commandListItem', 'translate config sendLang [' + this.t('languageCodePlaceholder') + ']', this.t('setSendLangDesc')),
      this.t('commandListItem', 'translate config interfaceLanguage [' + this.t('languageCodePlaceholder') + ']', this.t('setInterfaceLanguageDesc')),
      this.t('commandListItem', 'translate interface list', this.t('listInterfaceLanguagesDesc')),
      this.t('commandCategory', this.t('endpointManager')),
      this.t('commandListItem', 'translate endpoint list', this.t('listEndpointsDesc')),
      this.t('commandListItem', 'translate endpoint add <name> <url> <key>', this.t('addEndpointDesc')),
      this.t('commandListItem', 'translate endpoint fetch-models <name>', this.t('fetchModelsDesc')),
      this.t('commandListItem', 'translate endpoint models <name> <model1,model2,...>', this.t('setModelsDesc')),
      this.t('commandListItem', 'translate endpoint delete <name>', this.t('deleteEndpointDesc')),
      this.t('commandListItem', 'translate endpoint receive <name> [model]', this.t('setReceiveEndpointDesc')),
      this.t('commandListItem', 'translate endpoint send <name> [model]', this.t('setSendEndpointDesc')),
      this.t('commandListItem', 'translate endpoint fallback <name> [model]', this.t('setFallbackEndpointDesc')),
      this.t('commandCategory', this.t('thinkingSettings')),
      this.t('commandListItem', 'translate config thinkingReceiveMode [off|default]', this.t('setThinkingReceiveModeDesc')),
      this.t('commandListItem', 'translate config thinkingSendMode [off|default]', this.t('setThinkingSendModeDesc')),
      this.t('commandListItem', 'translate config thinkingFallbackMode [off|default]', this.t('setThinkingFallbackModeDesc')),
      this.t('commandCategory', this.t('cacheCommands')),
      this.t('commandListItem', 'translate cache save', this.t('saveCacheDesc')),
      this.t('commandListItem', 'translate cache search [' + this.t('keywordPlaceholder') + ']', this.t('searchCacheDesc')),
      this.t('commandListItem', 'translate cache remove lang/to/keyword [' + this.t('valuePlaceholder') + ']', this.t('removeCacheDesc')),
      this.t('commandCategory', this.t('cacheSettings')),
      this.t('commandListItem', 'translate config useCache [true|false]', this.t('toggleCacheDesc')),
      this.t('commandListItem', 'translate config cacheMaxSize [' + this.t('numberPlaceholder') + ']', this.t('setCacheMaxSizeDesc')),
      this.t('commandListItem', 'translate config cacheInterval [' + this.t('numberPlaceholder') + ']', this.t('setCacheIntervalDesc')),
      this.t('commandCategory', this.t('contextSettings')),
      this.t('commandListItem', 'translate config contextReceiveMaxMessages [off|0-100|unlimited]', this.t('setContextReceiveMaxMessagesDesc')),
      this.t('commandListItem', 'translate config contextSendMaxMessages [off|0-100|unlimited]', this.t('setContextSendMaxMessagesDesc')),
      '\n' + this.t('configsInGuiNote')
    ];

    messages.forEach(msg => this.mod.command.message(msg));
  }

  getCacheRemoveCommands() {
    return {
      $default: () => this.mod.command.message(this.t('specifyCondition')),
      lang: (lang) => this.removeCacheByCondition('lang', lang),
      to: (lang) => this.removeCacheByCondition('to', lang),
      keyword: (keyword) => this.removeCacheByCondition('keyword', keyword)
    };
  }

  saveCache() {
    const result = this.translator.saveCache();
    if (result && result.then) {
      result.then(() => this.mod.command.message(this.t('cacheSaved')))
        .catch(err => this.mod.command.message(this.t('saveFailed', err.message || 'Unknown error')));
    } else {
      this.mod.command.message(this.t('cacheSaved'));
    }
  }

  searchCacheItems(keyword) {
    if (!keyword) {
      this.mod.command.message(this.t('provideKeyword'));
      return;
    }

    const results = this.translator.searchCache(keyword, 5);
    if (results.length === 0) {
      this.mod.command.message(this.t('noCacheFound', keyword));
      return;
    }

    this.mod.command.message(this.t('cacheFound', results.length, keyword));
    results.forEach((item, index) => {
      const contextStr = item.context ? `[${item.context}] ` : '';
      this.mod.command.message(`${index + 1}. ${contextStr}${item.from} → ${item.to}: "${item.text}" => "${item.result}" (${item.time})`);
    });
  }

  removeCacheByCondition(type, value) {
    if (type === 'lang' || type === 'to') value = normalizeLanguageCode(value);
    if ((type === 'lang' || type === 'to') && (!value || !AVAILABLE_LANGUAGES.includes(value))) {
      this.mod.command.message(value ? this.t('invalidLanguage', value) : this.t('validLanguage'));
      return;
    }

    if (type === 'keyword' && !value) {
      this.mod.command.message(this.t('validKeyword'));
      return;
    }

    switch (type) {
      case 'lang':
        this.translator.removeCacheByLang(value);
        this.mod.command.message(this.t('cacheDeleted', value));
        break;
      case 'to':
        this.translator.removeCacheByTargetLang(value);
        this.mod.command.message(this.t('targetLangCacheDeleted', value));
        break;
      case 'keyword':
        this.translator.removeCacheByKeyword(value);
        this.mod.command.message(this.t('keywordCacheDeleted', value));
        break;
    }
  }

  async setInterfaceLanguage(lang) {
    lang = normalizeLanguageCode(lang);
    if (!lang || !INTERFACE_LANGUAGES.includes(lang)) {
      this.mod.command.message(lang ? this.t('invalidLanguage', lang) : this.t('validLanguage'));
      return;
    }

    const result = await this.translator.setInterfaceLanguage(lang);
    this.mod.command.message(result ? this.t('interfaceLanguageChanged', lang) : this.t('interfaceLanguageChangeFailed'));
  }

  listInterfaceLanguages() {
    const currentLang = this.translator.getInterfaceLanguage();
    this.mod.command.message(this.t('currentInterfaceLanguage', currentLang));
    this.mod.command.message(this.t('availableInterfaceLanguages', INTERFACE_LANGUAGES.join(', ')));
  }

  showGui() {
    this.gui.show('index');
  }

  showDonatePage() {
    this.gui.show('donate');
  }

  copyDonateAddressAndShowPage() {
    this.copyDonateAddress();
    this.showDonatePage();
  }

  copyDonateAddress() {
    const address = Gui.DONATION.address;

    if (process.platform !== 'win32') {
      this.mod.command.message(this.t('donateCopyFailed', address));
      return;
    }

    try {
      const clip = spawn('clip');
      let settled = false;
      const finish = (success) => {
        if (settled) return;
        settled = true;
        this.mod.command.message(success ? this.t('donateCopied') : this.t('donateCopyFailed', address));
      };

      clip.on('error', () => finish(false));
      clip.on('close', code => finish(code === 0));
      clip.stdin.on('error', () => finish(false));
      clip.stdin.end(address);
    } catch (e) {
      this.mod.command.message(this.t('donateCopyFailed', address));
    }
  }

  toggleApiLogCmd() {
    this.translator.toggleApiLog();
  }

  getDirectionConfig(direction) {
    switch (direction) {
      case 'receive':
        return this.translator.getReceiveConfig();
      case 'send':
        return this.translator.getSendConfig();
      case 'fallback':
        return this.translator.getFallbackConfig();
      default:
        return null;
    }
  }

  getNormalizedDirection(direction) {
    const normalizedDirection = typeof direction === 'string' ? direction.trim().toLowerCase() : '';
    return ['receive', 'send', 'fallback'].includes(normalizedDirection) ? normalizedDirection : '';
  }

  handleGuiEndpointsCmd(direction, page = 1) {
    const normalizedDirection = this.getNormalizedDirection(direction);
    if (!normalizedDirection) {
      this.showGui();
      return;
    }
    this.gui.show('endpoints', Math.max(1, parseInt(page, 10) || 1), { direction: normalizedDirection });
  }

  handleGuiSelectCmd(direction, page, endpointName, modelName = '') {
    const normalizedDirection = this.getNormalizedDirection(direction);
    if (!normalizedDirection) {
      this.showGui();
      return;
    }
    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const setters = { receive: 'setReceiveEndpoint', send: 'setSendEndpoint', fallback: 'setFallbackEndpoint' };
    let result;
    let errorMessage;
    try {
      result = this.translator[setters[normalizedDirection]](endpointName, modelName);
    } catch (error) {
      errorMessage = this.t('saveFailed', error.message || this.t('unknownError'));
    }
    if (result?.success) {
      this.showGui();
      return;
    }
    if (result) errorMessage = this.t(result.message, result.message === 'modelNotFound' ? modelName : endpointName);
    this.gui.show('endpoints', pageNumber, { direction: normalizedDirection, errorMessage });
  }

  async handleGuiModelsCmd(direction, endpointName, page, action, rest = []) {
    const normalizedDirection = this.getNormalizedDirection(direction);
    if (!normalizedDirection) {
      this.showGui();
      return;
    }

    const hasEndpointName = typeof endpointName === 'string' && endpointName.trim() !== '';
    const normalizedEndpoint = this.getNormalizedEndpointName(endpointName, normalizedDirection);
    if (!normalizedEndpoint || (!hasEndpointName && ['fetch', 'add', 'remove'].includes(action))) {
      this.gui.show('endpoints', 1, {
        direction: normalizedDirection,
        errorMessage: this.t('endpointNotFound', endpointName || '')
      });
      return;
    }

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);

    switch (action) {
      case 'fetch':
        await this.fetchRemoteModelsPage(normalizedDirection, normalizedEndpoint, pageNumber);
        return;
      case 'remote':
      case 'local':
        this.showModelPage(normalizedDirection, normalizedEndpoint, pageNumber, action);
        return;
      case 'add':
        await this.addModelFromGui(normalizedDirection, normalizedEndpoint, pageNumber, rest.join(' '));
        return;
      case 'remove':
        await this.removeModelFromGui(normalizedDirection, normalizedEndpoint, pageNumber, rest.join(' '));
        return;
      default:
        this.showModelPage(normalizedDirection, normalizedEndpoint, pageNumber, 'local');
        return;
    }
  }

  getNormalizedEndpointName(endpointName, direction) {
    const directName = typeof endpointName === 'string' ? endpointName.trim().toLowerCase() : '';
    if (directName === 'google') return directName;
    const endpoint = this.translator.getEndpointManager().getEndpoint(endpointName);
    if (endpoint) return endpoint.name;
    if (directName) return '';

    const config = this.getDirectionConfig(direction);
    return config ? config.endpoint : '';
  }

  async fetchRemoteModelsPage(direction, endpointName, pageNumber = 1) {
    const endpointManager = this.translator.getEndpointManager();
    if (!endpointManager.supportsModels(endpointName) || endpointManager.getEndpoint(endpointName)?.builtin) {
      this.showModelPage(direction, endpointName, pageNumber, 'local');
      return;
    }

    try {
      const result = await this.translator.fetchEndpointModels(endpointName);
      if (result.success) {
        this.mod.command.message(this.t(result.message, result.name, result.count));
      } else {
        this.mod.command.message(this.t(result.message, endpointName));
      }
    } catch (error) {
      this.mod.command.message(this.t('endpointModelsFetchFailed', endpointName, error.message || this.t('unknownError')));
    }

    this.showModelPage(direction, endpointName, pageNumber, 'remote');
  }

  async addModelFromGui(direction, endpointName, pageNumber, modelName) {
    const result = this.translator.addEndpointModel(endpointName, modelName);
    if (result.success) {
      this.mod.command.message(this.t(result.message, result.name, result.model));
    } else {
      this.mod.command.message(this.t(result.message, modelName || endpointName));
    }

    this.showModelPage(direction, endpointName, pageNumber, 'remote');
  }

  async removeModelFromGui(direction, endpointName, pageNumber, modelName) {
    const result = this.translator.removeEndpointModel(endpointName, modelName);
    if (result.success) {
      this.mod.command.message(this.t(result.message, result.name, result.model));
    } else {
      this.mod.command.message(this.t(result.message, modelName || endpointName));
    }

    this.showModelPage(direction, endpointName, pageNumber, 'local');
  }

  showModelPage(direction, endpointName, pageNumber = 1, tab = 'local') {
    this.gui.show('models', pageNumber, { direction, endpointName, tab });
  }
}

module.exports = CommandHandler;
