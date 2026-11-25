'use strict';

const fs = require('fs');

const serializeSettings = owner => JSON.stringify(
  { version: owner.settingsVersion, data: owner.settings },
  (_key, value) => typeof value === 'bigint' ? `BIGINT:${value}` : value,
  4
);

// Toolbox's saver logs write errors and returns void. Replace only this plugin
// interface's method so every manager can observe a failed settings write.
function installSettingsPersistence(mod) {
  const descriptor = Object.getOwnPropertyDescriptor(mod, 'saveSettings');
  const originalSave = mod.saveSettings;
  let initializing = true;

  const saveSettings = function (...args) {
    const owner = mod.parent;
    if (!owner) return originalSave.apply(mod, args);
    if (owner.settingsVersion === null) return;

    try {
      fs.writeFileSync(owner.settingsFile, serializeSettings(owner));
      return true;
    } catch (error) {
      if (!initializing) throw error;
      mod.error('Failed to save settings during initialization:', error);
      return false;
    }
  };

  Object.defineProperty(mod, 'saveSettings', {
    configurable: descriptor ? descriptor.configurable : true,
    enumerable: descriptor ? descriptor.enumerable : false,
    writable: true,
    value: saveSettings
  });

  return {
    finishInitialization() { initializing = false; },
    restore() {
      if (mod.saveSettings !== saveSettings) return;
      if (descriptor) Object.defineProperty(mod, 'saveSettings', descriptor);
      else delete mod.saveSettings;
    }
  };
}

module.exports = { installSettingsPersistence };
