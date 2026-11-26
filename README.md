# TERA Translate Chat AI

TERA chat translation plugin. Supports Google Translate (default), Bilibili, Microsoft, Lara, Alibaba, Yandex, Doubao, DeepL API and custom AI, with separate receive, send and fallback selections.

[English](README.md) | [简体中文](README-zh.md)

## Requirements

Use the **[beta branch of TERA Toolbox](https://github.com/tera-private-toolbox/tera-toolbox/tree/beta)**. The `master` branch is not supported. The current baseline is Electron **16.0.2** with Node **16.9.1**, as supplied by Toolbox.

Start Toolbox in **GUI mode** to open the local settings window and manage configuration and API logging. CLI mode uses saved settings; to change them without the window, stop Toolbox, edit this module's `config.json`, then restart.

---

 **⚠️ Privacy & Data Security Disclaimer**

 This plugin utilizes third-party AI models (e.g., OpenAI GPT, Google Gemini) to provide translation services. Before using this feature, please be aware of the following:

 1.  **Data Transmission**: To perform translations, your in-game chat content will be sent to the servers of the AI provider you have configured.
 2.  **Data Training Risk**: Please review the privacy policy of your chosen AI provider carefully. Some providers (especially free tiers or non-enterprise APIs) may use submitted data for **model training** or **quality improvement**. This means your chat logs could theoretically be used to train future AI models.
 3.  **Sensitive Information**: It is recommended NOT to use this plugin to translate messages containing Personally Identifiable Information (PII), passwords, or highly sensitive private chats.

 **If you are concerned about data privacy or do not wish for your chat content to be processed by third-party AI companies, please DO NOT use the AI translation feature.**

---
## Description

*   **Google Translate**:
    *   Google remains the default and uses the existing GTX/Dict interfaces.

*   **Built-in Free Interfaces**:
    *   Bilibili, Microsoft, Lara, Alibaba, Yandex and Doubao can be selected without adding an API key.
    *   Bilibili offers three fixed model shortcuts; the other free interfaces do not require a model.

*   **AI Translation Interface**:
    *   Supports adding OpenAI-compatible API endpoints.
    *   Works with ChatGPT, Gemini, DeepSeek,etc.
    *   Add your API URL and key in the window's interface manager.

*   **DeepL API**:
    *   Add an official DeepL API Free or Pro interface with its API key.
    *   DeepL supports chat context and does not require a model selection or thinking controls.

*   **Context Reference Translation**:
    *   **Feature Description**: Context can be enabled when the primary interface is custom AI, Bilibili Index-Translate or DeepL. AI interfaces receive recent chat history, the current speaker and channel information in their translation prompt; DeepL receives recent channel messages through its `context` parameter.
    
    *   **Usage Example**:
        
        Suppose a Russian player sees the following conversation in a party channel on an English server:
        ```
        [Aria]: Kael said he can heal for RK-9
        [Mira]: sounds good, we still need one healer
        [Aria]: invite him  ← to be translated
        ```
        
        With context reference enabled, the AI receives a prompt similar to:
        ```text
        [Context: TERA in-game chat window]
        [Plugin user: Владимир]
        [Channel: Party]
        [Recent Chat History]
        [Aria]: Kael said he can heal for RK-9
        [Mira]: sounds good, we still need one healer

        [Translate Current Message]
        Sender: Aria
        Current message: invite him
        ```
        
    *   **Important Notes**:
        - Receive and send can each use the most recent `1–2000` messages from the current channel per request; `0` turns context off. History keeps up to `2000` messages across all channels, with an original and its translation counting as one. Legacy `-1` settings are treated as `2000`.
        - More context messages increase input token consumption for AI interfaces.
        - Receive and send follow their own primary interfaces. Selecting an interface without context support turns context off for that direction and remembers its count; switching back restores it. A direction originally set to `0` stays off.
        - Fallback translation uses the context already captured for that message, including its direction's message count and the original-text reference setting. Built-in traditional interfaces, including Lara and Doubao, receive only the current text; DeepL supports chat context.

*   **Local Cache**:
    *   Caches translated content locally; identical content does not require repeated API requests.
    *   Reduces API calls, saves costs, and speeds up response time.
    *   Uses LRU (Least Recently Used) strategy to manage cache and automatically cleans old entries.
    *   Supports manual save, search, and conditional deletion of cache.

*   **Graphical User Interface (GUI)**:
    *   Type `/8 translate` to open a separate local settings window with its own title bar.
    *   Languages, context, cache and receive/send/fallback selections are available on one page.
    *   Valid setting changes save immediately. A failed change reports an error and keeps the previous setting.
    *   Expand custom interfaces on the page to manage API keys and model lists. Expand cache management to search or delete entries.
    *   The interface includes 7 built-in languages: English (`en`), Simplified Chinese (`zh-Hans`), Traditional Chinese (`zh-Hant`), German (`de`), Spanish (`es`), French (`fr`), and Russian (`ru`).
    *   Select **Interface Language** in the window. Switching uses the bundled language files and does not require a translation API.

### Supported Chat Translation Language Codes
`am, ar, az, be, bg, bn, ca, cs, da, de, el, en, es, et, eu, fa, fi, fr, gu, he, hi, hr, hu, hy, is, it, ja, ka, kn, ko, ku, lo, lt, lv, ml, mr, ms, nl, no, or, pa, pl, pt, ro, ru, sk, sl, sq, sr, sv, ta, te, th, tl, tr, uk, ur, vi, yo, zh-Hans, zh-Hant, auto`

Chinese uses the BCP 47 script tags `zh-Hans` (Simplified) and `zh-Hant` (Traditional). Existing `zh` / `zh-TW` settings and cache keys migrate automatically. Chinese scripts still skip translation between each other; this does not add script conversion. Google requests map these tags to its existing `zh` / `zh-TW` parameters.

Language detection bundles [ELD 2.1.1](https://www.npmjs.com/package/eld/v/2.1.1) with the medium M60 database. It loads synchronously and works offline. See [the bundled detector notes](lib/language-detector/README.md) for source, license and build details.

---

## Quick Start

1. Start TERA Toolbox **beta** in GUI mode, then enter the game. The plugin uses Google Translate by default.
2. Type `/8 translate` to open the settings window. Choose source, receive target and send languages, then set the receive, send and fallback interfaces on the same page.
3. Change a switch or selection to apply it immediately. For numeric fields, use **Apply** or press Enter. Use interface management for API keys and models, and cache management for searching or deleting stored translations.

### Built-in Language Rules

The interface, settings and cache retain the plugin language codes above. Only request parameters are mapped for each service. Support varies by service; unknown codes pass through, and failures or known unsupported targets use the configured fallback.

| Interface | Chinese request codes | Other mappings / known target restrictions |
|---|---|---|
| Microsoft | `zh-Hans` / `zh-Hant` | `no→nb`, `tl→fil`, `sr→sr-Cyrl` |
| Lara | `zh-CN` / `zh-TW` | `no→nb-NO`; targets `ku` and `sr` use the fallback directly |
| Alibaba Web | `zh` / `zh-tw` | Other codes pass through; the website directory does not guarantee translation request support |
| Yandex | Simplified `zh`; Traditional source uses `zh` | Targets `zh-Hant`, `ku`, `or`, `yo` are unsupported |
| Doubao Web | `zh` / `zh-hant` | The service detects the source automatically; targets `be/eu/is/ku/or` use the fallback directly; other target codes pass through |

The primary interface has 90 seconds to complete a translation, and the fallback has 60 seconds. Initialization, internal requests and complete response consumption share the current interface's budget. The entire task has a 160-second limit starting when it actually runs; queue waiting is excluded. Primary failure or timeout switches to the configured fallback once, keeping the message's queue position. A completed task releases its position immediately; cancellation or the total deadline stops it without starting another fallback. Free-service availability and limits can change; configure a fallback interface.

### Language Settings
*   **Source Language**: The language of the message sender. Usually keep the default value `auto` (auto-detect).
*   **Target Language**: The target language for received translations. The language you want to **see**.
*   **Send Language**: The target language for sent translations. The language you want to **send**.

### Notes
*   **Skip Translation**: If you have send translation mode enabled but don't want a specific message translated, add **#** at the end of the message (e.g., `hello#`), and the plugin will send the original text.

---

## Interface Configuration

### 1. Add an Interface

Open the settings window and its interface manager. Add a custom interface by entering these fields, then save the form:

Custom interface names preserve their spelling and are case-sensitive: `MyAI` and `myai` can coexist. Chinese and other Unicode names are supported; leading and trailing spaces are removed. Built-in names remain reserved.

| Field | Example |
| :--- | :--- |
| Name | `mygpt` |
| API URL | `https://api.openai.com/v1` |
| API Key | `sk-your-api-key...` |

*Note: OpenAI-compatible API URLs typically end with `/v1`; do not include `/chat/completions` (it will be auto-stripped even if included). For DeepL, choose the API Free or API Pro preset and use the official root URL shown below.*

### 2. Manage Models and Select an Interface

In the interface manager, use **Fetch Models** to retrieve the provider's model list. Add the models you want to use to the local list. You can also enter a model name manually, such as `gpt-4o-mini`, and add it to that list when fetching is unavailable. Use **Search models** to filter large lists; saved and remote models each show up to 50 entries per page.

On the main page, select the interface and model separately for receive, send and fallback. Built-in interfaces are ready to select; only Bilibili requires a model selection. A saved DeepL interface can be selected immediately without managing models. Each valid selection saves immediately.

### 3. Cache Management

The main page shows cache usage and controls its capacity, auto-save interval, write threshold and cleanup ratio. The write threshold saves the cache after that many additions or updates, without waiting for the next timed save. Expand cache management to search original text or translations and view up to 50 results. Remove entries by source language, target language or keyword; check the condition and value before confirming deletion. **Save Now** writes the current cache to disk.

---

## API Providers

### DeepL API Free / Pro

Choose **DeepL API Free** or **DeepL API Pro** in the add-interface form, enter your DeepL API key and save. Each preset fills its own name and official root URL:

| Preset | Name | API URL |
| :--- | :--- | :--- |
| DeepL API Free | `deepl-free` | `https://api-free.deepl.com` |
| DeepL API Pro | `deepl-pro` | `https://api.deepl.com` |

DeepL interfaces appear under traditional translation and stay editable and removable in custom interface management. They support receive, send and fallback selections, local cache, API tests and chat context. They use DeepL's `/v2/translate` API and do not need a model list or thinking settings. Supported translation languages follow the DeepL API; unsupported targets use the configured fallback.

DeepL request bodies (current text and context) are still limited to `128 KiB`, so a request may include fewer history messages than configured.

### DeepSeek V4 (Recommended)

[DeepSeek](https://platform.deepseek.com/) official API supports automatic prefix caching. The first request is charged at the normal input price; after the cache is built, cached input content is charged at a lower cache-hit price. The cache is usually built within a few seconds, and unused cache entries are automatically cleared after a long idle period, usually from a few hours to a few days.

Based on official pricing, the cache-hit input price is about 98% lower than the non-cache-hit price for `deepseek-v4-flash`, and about 99.2% lower for `deepseek-v4-pro`. This plugin has been optimized for this mechanism, so DeepSeek V4 models can trigger prefix caching and greatly reduce translation cost.

Test message examples:
- Test conditions: context reference disabled in the plugin, model thinking disabled
- Translation direction: English -> Russian
- Example 1: `Where you at?`
  - `deepseek-v4-flash` translation: `Ты где?`, about `303k msgs / $1` after a cache hit
  - `deepseek-v4-pro` translation: `Где ты?`, about `104k msgs / $1` after a cache hit
- Example 2: `What are you doing right now?`
  - `deepseek-v4-flash` translation: `Чем ты сейчас занимаешься?`, about `195k msgs / $1` after a cache hit
  - `deepseek-v4-pro` translation: `Чем сейчас занят?`, about `79k msgs / $1` after a cache hit
- Example 3: `You haven't been online for a long time.`
  - `deepseek-v4-flash` translation: `Давно тебя не было в игре.`, about `164k msgs / $1` after a cache hit
  - `deepseek-v4-pro` translation: `Тебя давно не было в сети.`, about `60k msgs / $1` after a cache hit

The longer the source text and translated text, the more input and output tokens will increase.

| Model | Non-cache-hit $1 approx. translations | After cache hit $1 approx. translations |
| :--- | :--- | :--- |
| `deepseek-v4-flash (thinking disabled)` | About `42k-48k` msgs | About `164k-303k` msgs |
| `deepseek-v4-pro (thinking disabled)` | About `13.9k-15.4k` msgs | About `60k-104k` msgs |
| `deepseek-v4-flash (default thinking)` | About `11k-15k` msgs | About `13k-21k` msgs |
| `deepseek-v4-pro (default thinking)` | About `2.2k-4.4k` msgs | About `2.6k-5.7k` msgs |

> The table is estimated from measured short-chat token usage and official DeepSeek V4 pricing, for reference only. Actual translation count depends on source length, translated output length, cache-hit behavior, whether thinking is enabled, and whether context reference is enabled. Context reference sends extra chat history, so input token usage increases noticeably.
>
> DeepSeek V4 enables thinking by default. Thinking may improve translation quality, but it generates reasoning tokens and increases both cost and latency. Disabling thinking lowers cost and latency, usually returning the translation in about 1 second.
>
> The **Thinking** selector in each receive, send or fallback card shows the matched model's supported controls: **Default**, **Off** when available, and **On** or the official effort levels. **Default** adds no thinking parameters. New settings use Default; existing selections are preserved. A saved level that the current model cannot use temporarily follows Default, without deleting the saved selection. Unknown models hide the selector. Built-in Bilibili Index keeps its own fixed thinking settings.
>
> Model names, supported options, request fields, interface differences and official sources are maintained manually in [reasoning-capabilities.json](src/core/reasoning/reasoning-capabilities.json); [reasoning-controller.js](src/core/reasoning/reasoning-controller.js) applies the same rules to the settings page and requests. The table covers Claude, Gemini, GPT, DeepSeek, GLM, Qwen, Kimi, Tencent HY, MiMo and Mistral. It does not invent budget presets or apply native Claude Messages parameters to Chat Completions. Known official interfaces and OpenRouter use their documented mappings; other gateways must forward the corresponding fields for controls to work. See the [thinking controller maintenance guide](docs/REASONING-CONTROL-UPDATE.md) when adding models or changing rules.

**Configuration Example:**

| Field | Value |
| :--- | :--- |
| Name | `deepseek` |
| API URL | `https://api.deepseek.com/v1` |
| API Key | Your key, for example `sk-api-key` |
| Models | `deepseek-v4-flash`, `deepseek-v4-pro` |

### OpenRouter

[OpenRouter](https://openrouter.ai/) offers various free and paid models. Users who have purchased $10 or more in credits can enjoy 20 requests per minute and 1000 calls per day for free models. Paid models are charged based on usage.

**Configuration Example:**

| Field | Value |
| :--- | :--- |
| Name | `openrouter` |
| API URL | `https://openrouter.ai/api/v1` |
| API Key | Your key, for example `sk-api-key` |
| Models | Fetch the model list or enter the provider's model ID manually |

### Google Gemini

**Configuration Example:**

| Field | Value |
| :--- | :--- |
| Name | `gemini` |
| API URL | `https://generativelanguage.googleapis.com/v1beta/openai` |
| API Key | Your key, for example `api-key` |
| Models | Fetch the model list or enter the provider's model ID manually |

> ⚠️ **Note**: The Gemini endpoint URL differs from the standard OpenAI format. The base path is `https://generativelanguage.googleapis.com/v1beta/openai`.

---
## Interface Preview

![Translation settings window](docs/images/settings-en.png)

---

## Command List

| Command | Description |
| :--- | :--- |
| `/8 translate` | Open the settings window |
| `/8 translate gui` | Open the settings window |

Plugin and send-mode switches, API logging, languages, thinking, context, interface/model and cache settings are managed in the settings window.

---

## Acknowledgements

* [teralove](https://github.com/teralove) — For creating the original translate-chat module that laid the foundation for this project.
* [HakuryuuDom](https://github.com/HakuryuuDom) — For adding Send Mode, auto-update, and other key features.
* [Pravv](https://github.com/Pravv) — For refactoring the codebase and optimizing dependencies into a cleaner project structure.
* [hsdn](https://github.com/hsdn) — For maintaining the TERA mod ecosystem and providing game patch compatibility support.
