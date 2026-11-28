# TERA Translate Chat AI

A TERA chat plugin for two-way message translation, with independently configurable receive, send, and fallback providers.

[English](README.md) | [简体中文](README-zh.md) | [Русский](README-ru.md)

---

## Requirements

Requires one of the following:

- [TERA Toolbox beta (tera-private-toolbox)](https://github.com/tera-private-toolbox/tera-toolbox/tree/beta) — tested on Electron **16.0.2** / Node **16.9.1**
- [TERA Toolbox beta (mods-for-me)](https://github.com/mods-for-me/tera-toolbox)

The settings window requires Toolbox **GUI mode**, Electron and `tera-mod-ui`. In CLI mode, saved settings are used. To edit without the window, stop Toolbox, edit the plugin's `config.json`, then restart.

![Settings window](https://raw.githubusercontent.com/mods-for-me/translate-chat-ai/main/img/en.jpg)

---

## Quick Start

1. Download this repository and place the directory containing `module.json` at `Toolbox/mods/translate-chat-ai`.
2. Start Toolbox in GUI mode and enter the game. Receive and send translation are enabled by default, both using Google with English as the target language.
3. Type `/8 translate`. Keep the source language on `auto` unless needed, then choose your receive target language, send language, and providers. For custom AI or DeepL, add the API URL and key in provider management; AI providers also need a model selected.
4. Toggles and selections save immediately. For numeric fields, click **Apply** or press Enter. Use provider tests to verify your configuration.

---

## Features

### Providers and Fallback

- Built-in providers requiring no API key: **Google** (GTX only), **Bilibili Index**, **Microsoft**, **Lara**, **Alibaba**, **Yandex**, and **Doubao**.
- Bilibili Index is a free LLM translation model from Bilibili, available in three sizes: 2B, 9B, and 35B.
- Add custom OpenAI-compatible AI providers or official DeepL API Free / Pro providers. Receive, send, and fallback providers are selected independently.
- Thinking mode controls are shown based on provider and model support; hidden for unknown models.

### Context and Thinking

- Custom AI, Bilibili Index, and DeepL support chat context. Receive and send can each reference `0–2000` recent messages from the current channel; `0` disables context.
- View history, clear it by channel, and choose whether to include original text alongside translations. History is held in memory and cleared on game exit or plugin unload.
- Enabling context can significantly improve translation accuracy.

### Local Cache

- Enabled by default. Cache hits reuse saved translations; old entries are evicted by least recent use.
- Supports automatic and manual saving, keyword search, and deletion by language or keyword.
- Default file path: `data/translation-cache.json` in the plugin root directory.

### Chat and Languages

- Translates ordinary channels, whispers, and private channels in both directions, with offline language detection. Messages already in the target language are skipped; translation between Simplified and Traditional Chinese is also skipped.
- Add `#` at the end of an outgoing message to send the original text without the marker (e.g. `hello#` → `hello`).
- Outgoing messages containing game links are sent unchanged. Incoming messages preserve their original links while visible text can be translated.

### Settings and Logs

- Manage languages, providers, API keys, models, context, and cache in one local window. Seven interface languages are available: English, Simplified Chinese, Traditional Chinese, German, Spanish, French, and Russian.
- API logging is off by default. Enable it to show translation request contents, responses, and errors in the Toolbox log.

---

## Supported Language Codes

```
am, ar, az, be, bg, bn, ca, cs, da, de, el, en, es, et, eu, fa, fi, fr,
gu, he, hi, hr, hu, hy, is, it, ja, ka, kn, ko, ku, lo, lt, lv, ml, mr,
ms, nl, no, or, pa, pl, pt, ro, ru, sk, sl, sq, sr, sv, ta, te, th, tl,
tr, uk, ur, vi, yo, zh-Hans, zh-Hant, auto
```

---

## Command List

| Command | Description |
| :--- | :--- |
| `/8 translate` | Open the settings window |
| `/8 translate gui` | Open the settings window |

---

## Acknowledgements

- [teralove](https://github.com/teralove) — For creating the original translate-chat module that laid the foundation for this project
- [HakuryuuDom](https://github.com/HakuryuuDom) — For adding Send Mode, auto-update, and other key features
- [Pravv](https://github.com/Pravv) — For refactoring the codebase and optimizing dependencies
- [hsdn](https://github.com/hsdn) — For maintaining the TERA mod ecosystem and providing game patch compatibility support
