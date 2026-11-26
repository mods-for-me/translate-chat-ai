/**
 * Translator class
 * Main entry module - Coordinates all sub-modules
 */

'use strict';

const path = require('path');
const { I18nManager } = require('./managers/i18n-manager');
const EndpointManager = require('./managers/endpoint-manager');
const { TranslationService, AVAILABLE_LANGUAGES } = require('./core/translation-service');
const ChatHooks = require('./core/chat-hooks');
const CommandHandler = require('./command');
const GuiHost = require('./gui-host');
const { SettingsService, installSettingsPersistence } = require('./settings-service');
const { defaultCacheManager } = require('./managers/cache-manager');
const { ContextManager } = require('./managers/context-manager');
const { normalizeLanguageCode } = require('./utils/language-codes');
const { DEFAULT_THINKING_CONFIG } = require('./core/reasoning/reasoning-controller');

module.exports = class Translator {
  constructor(mod) {
    this.mod = mod;
    this.settingsPersistence = installSettingsPersistence(mod);
    try {
      this._normalizeLanguageSettings();
      this.i18n = new I18nManager(mod);
      this.endpointManager = new EndpointManager(mod);
      this.translationService = new TranslationService(this.endpointManager, this.i18n);
      // Toolbox renders log markup; API bodies must remain literal text.
      this.translationService.setApiLogLogger(message => this.mod.log(
        message.replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[character]))
      ));
      this.mod.settings.thinking = {
        ...DEFAULT_THINKING_CONFIG,
        ...(this.mod.settings.thinking || {})
      };
      this.translationService.setThinkingConfig(this.mod.settings.thinking);
      if (this.mod.settings.context) {
        if (this.mod.settings.context.enabled === false) {
          this.mod.settings.context.receiveMaxMessages = 0;
          this.mod.settings.context.sendMaxMessages = 0;
        }
        delete this.mod.settings.context.enabled;
      }
      if (this.endpointManager.syncContextSettings()) {
        try {
          Promise.resolve(this.mod.saveSettings()).catch(error => this.mod.error('Failed to save context settings:', error));
        } catch (error) {
          this.mod.error('Failed to save context settings:', error);
        }
      }
      this.contextManager = new ContextManager(this.mod.settings.context || {});
      this.endpointManager.onContextSettingsChanged = config => this.contextManager.updateConfig(config);

      const cacheEnabled = this._normalizeCacheSettings();
      const cacheConfig = this._buildCacheConfig(this.mod.settings.cache || {}, cacheEnabled);
      defaultCacheManager.updateConfig(cacheConfig);

      this.chatHooks = new ChatHooks(mod, this.translationService, this.i18n, this.contextManager);

      // Async initialization
      this._initAsync();

      // UI and quick commands share validation and runtime settings effects.
      this.settingsService = new SettingsService(mod, this);
      this.gui = new GuiHost(mod, this, this.settingsService);
      this.gui.init();
      this.commandHandler = new CommandHandler(mod, this, this.settingsService, this.gui);
      this.commandHandler.registerCommands();
      this.chatHooks.setup();

      // In-game welcome message
      this.mod.game.on('leave_loading_screen', () => {
        if (mod.settings.sendMode) {
          this.mod.command.message(this.getStatusSummaryLine());
          this.mod.command.message(this.getModelSummaryLine());
        }
      });
      this.settingsPersistence.finishInitialization();
    } catch (error) {
      this.settingsPersistence.restore();
      throw error;
    }
  }

  _normalizeLanguageSettings() {
    let changed = false;
    for (const key of ['sourceLang', 'targetLang', 'sendLang', 'interfaceLanguage']) {
      const language = normalizeLanguageCode(this.mod.settings[key]);
      if (language !== this.mod.settings[key]) {
        this.mod.settings[key] = language;
        changed = true;
      }
    }
    if (changed) {
      try {
        Promise.resolve(this.mod.saveSettings()).catch(error => this.mod.error('Failed to save language settings:', error));
      } catch (error) {
        this.mod.error('Failed to save language settings:', error);
      }
    }
  }

  _normalizeCacheSettings() {
    const settings = this.mod.settings;
    if (!settings.cache) settings.cache = {};

    const hasUseCache = typeof settings.useCache === 'boolean';
    const hasLegacyCacheEnabled = typeof settings.cache.enabled === 'boolean';
    const enabled = hasUseCache
      ? settings.useCache
      : (hasLegacyCacheEnabled ? settings.cache.enabled : true);

    settings.useCache = enabled;
    delete settings.cache.enabled;

    return enabled;
  }

  _buildCacheConfig(cacheSettings, enabled) {
    const cacheConfig = { ...cacheSettings };
    delete cacheConfig.enabled;

    const cachePath = cacheConfig.cachePath || '../data/translation-cache.json';
    cacheConfig.cachePath = path.isAbsolute(cachePath)
      ? cachePath
      : path.resolve(__dirname, cachePath);
    cacheConfig.enabled = enabled;

    return cacheConfig;
  }

  async _initAsync() {
    try {
      await defaultCacheManager.init();
      this.translationService.setI18n(this.i18n);
    } catch (e) {
      console.error('Translation system init error:', e);
    }
  }

  // Endpoint Management
  getEndpointManager() { return this.endpointManager; }
  addEndpoint(name, url, key, type = 'ai') { return this.endpointManager.addEndpoint(name, url, key, type); }
  updateEndpoint(name, updates) { return this.endpointManager.updateEndpoint(name, updates); }
  removeEndpoint(name) { return this.endpointManager.removeEndpoint(name); }
  setEndpointModels(name, models) { return this.endpointManager.setModels(name, models); }
  fetchEndpointModels(name) { return this.endpointManager.fetchModels(name); }
  addEndpointModel(name, model) { return this.endpointManager.addModel(name, model); }
  removeEndpointModel(name, model) { return this.endpointManager.removeModel(name, model); }
  getEndpointRemoteModels(name) { return this.endpointManager.getRemoteModels(name); }
  listEndpoints() { return this.endpointManager.listEndpoints(); }
  setReceiveEndpoint(name, model) { return this.endpointManager.setReceiveConfig(name, model); }
  setSendEndpoint(name, model) { return this.endpointManager.setSendConfig(name, model); }
  setFallbackEndpoint(name, model) { return this.endpointManager.setFallbackConfig(name, model); }
  getReceiveConfig() { return this.endpointManager.getReceiveConfig(); }
  getSendConfig() { return this.endpointManager.getSendConfig(); }
  getFallbackConfig() { return this.endpointManager.getFallbackConfig(); }
  testEndpoint(options) { return this.translationService.testEndpoint(options); }

  // Translation
  getReceiveProvider() { return this.translationService.getReceiveProvider(); }
  getSendProvider() { return this.translationService.getSendProvider(); }
  toggleApiLog() { return this.translationService.toggleApiLog(); }

  getEngineState() {
    return {
      receive: this.translationService.getState('receive'),
      send: this.translationService.getState('send'),
      provider: this.endpointManager.getReceiveConfig().endpoint,
      model: this.translationService.getState('receive').model,
      fullDisplayName: this.getReceiveProvider()
    };
  }

  // Cache Management
  getCacheStats() { return this.translationService.getCacheStats(); }

  getContextStats() { return this.contextManager.getStats(); }
  getContextRevision() { return this.contextManager.getRevision(); }
  getContextHistory(options) { return this.contextManager.queryHistory(options); }

  getThinkingConfig() {
    return {
      ...DEFAULT_THINKING_CONFIG,
      ...(this.mod.settings.thinking || {})
    };
  }

  updateThinkingConfig(config) {
    this.mod.settings.thinking = {
      ...this.getThinkingConfig(),
      ...config
    };
    this.translationService.setThinkingConfig(this.mod.settings.thinking);
    return this.getThinkingConfig();
  }

  updateContextConfig(config) {
    this.mod.settings.context = {
      ...(this.mod.settings.context || {}),
      ...config
    };
    delete this.mod.settings.context.enabled;
    this.contextManager.updateConfig(config);
    return this.contextManager.getConfig();
  }

  clearContext(channelKey) {
    return channelKey && channelKey !== '__all__'
      ? this.contextManager.clearChannel(channelKey)
      : this.contextManager.clearAll();
  }

  setCacheEnabled(enabled) {
    this.mod.settings.useCache = enabled;
    if (this.mod.settings.cache) delete this.mod.settings.cache.enabled;
    return defaultCacheManager.setEnabled(enabled);
  }

  updateCacheConfig(config) {
    defaultCacheManager.updateConfig(config);
    return defaultCacheManager.saveToFile().then(() => defaultCacheManager.config);
  }

  searchCache(keyword, limit = 5) { return defaultCacheManager.search(keyword, limit); }
  removeCacheByLang(lang) { return defaultCacheManager.clearSelected({ fromLang: lang }); }
  removeCacheByTargetLang(lang) { return defaultCacheManager.clearSelected({ toLang: lang }); }
  removeCacheByKeyword(keyword) { return defaultCacheManager.clearSelected({ keyword }); }
  saveCache() { return defaultCacheManager.saveToFile(); }

  // I18n
  async setInterfaceLanguage(lang) { return this.i18n.setLanguage(lang); }
  getInterfaceLanguage() { return this.i18n.getLanguage(); }
  getI18n() { return this.i18n; }

  // Utility
  getSupportedLanguages() { return AVAILABLE_LANGUAGES; }

  getStatusSummaryLine() {
    const stats = this.getCacheStats() || { hits: 0, misses: 0 };
    const totalTranslated = (stats.hits || 0) + (stats.misses || 0);
    return this.i18n.t(
      'welcomeStatusMessage',
      this.mod.settings.sendLang,
      stats.hits || 0,
      totalTranslated
    );
  }

  getDirectionModelName(direction) {
    const endpointInfo = direction === 'send'
      ? this.endpointManager.getSendEndpointInfo()
      : direction === 'fallback'
        ? this.endpointManager.getFallbackEndpointInfo()
        : this.endpointManager.getReceiveEndpointInfo();

    if (endpointInfo.isGoogle) {
      return 'Google';
    }

    if (endpointInfo.endpoint?.builtin && !endpointInfo.model) {
      return this.translationService._getProviderName(endpointInfo);
    }

    return endpointInfo.model || endpointInfo.endpoint?.name || 'unknown';
  }

  getModelSummaryLine() {
    return this.i18n.t(
      'welcomeModelMessage',
      this.getDirectionModelName('receive'),
      this.getDirectionModelName('send'),
      this.getDirectionModelName('fallback')
    );
  }

  // Destructor - Called when module is unloaded
  destructor() {
    this.settingsPersistence.restore();
    this.gui.destructor();
    this.commandHandler.destructor();
    this.settingsService.destructor();
    this.chatHooks.dispose();
    // Save cache to file before unloading
    if (defaultCacheManager.modified) {
      defaultCacheManager.saveToFile().catch(() => { });
    }
    // Stop auto-save timer
    defaultCacheManager.destroy();
    this.contextManager.clearAll();
  }

};
