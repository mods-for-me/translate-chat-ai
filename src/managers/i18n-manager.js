/**
 * i18n.js - Internationalization support module
 * Loads built-in interface messages with English fallback
 */

const fs = require('fs');
const path = require('path');
const { normalizeLanguageCode } = require('../utils/language-codes');

// Default language
const DEFAULT_LANGUAGE = 'en';
const SUPPORTED_INTERFACE_LANGUAGES = Object.freeze(['en', 'zh-Hans', 'zh-Hant', 'de', 'es', 'fr', 'ru']);

// Base language file (English)
let baseMessages = {};
try {
  const enPath = path.join(__dirname, '..', 'lang', 'en.json');
  if (fs.existsSync(enPath)) {
    baseMessages = JSON.parse(fs.readFileSync(enPath, 'utf8'));
  } else {
    console.error('Error: en.json not found in lang directory');
  }
} catch (e) {
  console.error('Error loading base messages:', e);
}

// Loaded language cache
const loadedLanguages = {
  [DEFAULT_LANGUAGE]: baseMessages
};

/**
 * Internationalization management class
 */
class I18nManager {
  /**
   * Constructor
   * @param {Object} mod Module object
   */
  constructor(mod) {
    this.mod = mod;
    this.langDir = path.join(mod.info.path, 'src', 'lang');

    // Initialize language settings
    const language = normalizeLanguageCode(mod.settings.interfaceLanguage);
    this.currentLanguage = SUPPORTED_INTERFACE_LANGUAGES.includes(language) &&
      (language === DEFAULT_LANGUAGE || this.loadLanguageFile(language))
      ? language
      : DEFAULT_LANGUAGE;

    if (mod.settings.interfaceLanguage !== this.currentLanguage) {
      mod.settings.interfaceLanguage = this.currentLanguage;
      try {
        Promise.resolve(mod.saveSettings()).catch(error => mod.error('Failed to save interface language:', error));
      } catch (error) {
        mod.error('Failed to save interface language:', error);
      }
    }
  }

  /**
   * Set current language
   * @param {string} lang Language code
   * @returns {Promise<boolean>} Whether successful
   */
  async setLanguage(lang) {
    lang = normalizeLanguageCode(lang);
    if (!SUPPORTED_INTERFACE_LANGUAGES.includes(lang)) return false;
    if (lang !== DEFAULT_LANGUAGE && !this.loadLanguageFile(lang)) return false;

    const previousLanguage = this.currentLanguage;
    this.currentLanguage = lang;
    this.mod.settings.interfaceLanguage = lang;
    try {
      if (await this.mod.saveSettings() === false) throw new Error('Settings save failed');
      return true;
    } catch (e) {
      this.currentLanguage = previousLanguage;
      this.mod.settings.interfaceLanguage = previousLanguage;
      this.mod.error('Failed to set language:', e);
      return false;
    }
  }

  /**
   * Get current language
   * @returns {string} Current language code
   */
  getLanguage() {
    return this.currentLanguage;
  }

  getMessages() {
    return { ...baseMessages, ...(loadedLanguages[this.currentLanguage] || {}) };
  }

  /**
   * Load language file
   * @param {string} lang Language code
   * @returns {boolean} Whether successfully loaded
   */
  loadLanguageFile(lang) {
    lang = normalizeLanguageCode(lang);
    if (!SUPPORTED_INTERFACE_LANGUAGES.includes(lang)) return false;
    const langFile = path.join(this.langDir, `${lang}.json`);

    try {
      if (fs.existsSync(langFile)) {
        const fileContent = fs.readFileSync(langFile, 'utf8');
        const langData = JSON.parse(fileContent);
        if (!langData || typeof langData !== 'object' || Array.isArray(langData)) return false;
        loadedLanguages[lang] = langData;
        return true;
      }
    } catch (e) {
      this.mod.error(`Failed to load language file ${lang}.json:`, e);
    }

    return false;
  }

  /**
   * Get translated text
   * @param {string} key Text key
   * @param {...any} args Formatting arguments
   * @returns {string} Translated text
   */
  getText(key, ...args) {
    // Get translation for current language, fallback to base language if not exists
    const messages = loadedLanguages[this.currentLanguage] || baseMessages;

    // Get translation for key, fallback to key if not exists
    let text = messages[key] || baseMessages[key] || key;

    // Argument replacement
    if (args.length > 0) {
      args.forEach((arg, index) => {
        text = text.replace(new RegExp(`\\{${index}\\}`, 'g'), arg);
      });
    }

    return text;
  }

  /**
   * Short for getText
   */
  t(key, ...args) {
    return this.getText(key, ...args);
  }
}

module.exports = {
  I18nManager,
  DEFAULT_LANGUAGE,
  SUPPORTED_INTERFACE_LANGUAGES,
  baseMessages
};
