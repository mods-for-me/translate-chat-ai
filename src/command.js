'use strict';

class CommandHandler {
  constructor(mod, translator, service, gui) {
    this.mod = mod;
    this.gui = gui;
    this.registered = false;
  }

  registerCommands() {
    if (this.registered) return;
    this.mod.command.add('translate', {
      $default: () => this.showGui(),
      gui: () => this.showGui()
    });
    this.registered = true;
  }

  showGui() {
    return this.gui.show();
  }

  destructor() {
    if (!this.registered) return;
    this.mod.command.remove('translate');
    this.registered = false;
  }
}

module.exports = CommandHandler;
