# TERA Translate Chat AI

TERA chat translation plugin. Supports Google Translate (default), Bilibili, Microsoft, Lara, Alibaba Web, Yandex, Doubao Web and custom AI, with separate receive, send and fallback selections.

[English](README.md) | [简体中文](README-zh.md)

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
    *   Bilibili, Microsoft, Lara, Alibaba Web, Yandex and Doubao Web can be selected without adding an API key.
    *   Bilibili offers three fixed model shortcuts; the other free interfaces do not require a model.

*   **AI Translation Interface**:
    *   Supports adding OpenAI-compatible API endpoints.
    *   Works with ChatGPT, Gemini, DeepSeek,etc.
    *   Requires obtaining an API key and adding it via command.

*   **Context Reference Translation**:
    *   **Feature Description**: When using AI models, this feature can be enabled. The plugin sends recent chat history, current speaker, channel information, and other contextual data to the AI, allowing the model to translate based on conversation context for more natural and accurate results.
    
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
        - More context messages increase input token consumption
        - Context is used by custom AI and Bilibili models; the other built-in interfaces receive only the current text

*   **Local Cache**:
    *   Caches translated content locally; identical content does not require repeated API requests.
    *   Reduces API calls, saves costs, and speeds up response time.
    *   Uses LRU (Least Recently Used) strategy to manage cache and automatically cleans old entries.
    *   Supports manual save, search, and conditional deletion of cache.

*   **Graphical User Interface (GUI)**:
    *   Type `/8 translate` to open the graphical settings interface.
    *   Switch translation engines, set languages, manage cache, etc.
    *   Receive, send and fallback settings show the current interface/model. **[Select Interface]** opens a shared selection page with separate built-in and custom AI sections, with up to 20 choices per page.
    *   Browsing, returning and closing do not change the selection. Choosing an interface/model saves it; a save failure restores the previous choice and reports the error on the selection page.
    *   The interface includes 7 built-in languages: English (`en`), Simplified Chinese (`zh-Hans`), Traditional Chinese (`zh-Hant`), German (`de`), Spanish (`es`), French (`fr`), and Russian (`ru`).
    *   Switch with `/8 translate interface <language_code>`. Switching uses the bundled language files and does not require a translation API.

### Supported Chat Translation Language Codes
`am, ar, az, be, bg, bn, ca, cs, da, de, el, en, es, et, eu, fa, fi, fr, gu, he, hi, hr, hu, hy, is, it, ja, ka, kn, ko, ku, lo, lt, lv, ml, mr, ms, nl, no, or, pa, pl, pt, ro, ru, sk, sl, sq, sr, sv, ta, te, th, tl, tr, uk, ur, vi, yo, zh-Hans, zh-Hant, auto`

Chinese uses the BCP 47 script tags `zh-Hans` (Simplified) and `zh-Hant` (Traditional). Existing `zh` / `zh-TW` settings and cache keys migrate automatically, and these two legacy command aliases remain accepted. Chinese scripts still skip translation between each other; this does not add script conversion. Google requests map these tags to its existing `zh` / `zh-TW` parameters.

Language detection bundles [ELD 2.1.1](https://www.npmjs.com/package/eld/v/2.1.1) with the medium M60 database. It loads synchronously and works offline. See [the bundled detector notes](lib/language-detector/README.md) for source, license and build details.

---

## Quick Start

1.  **Usage**: The plugin runs automatically after entering the game, using Google Translate by default.
2.  **Settings**:
    *   Type `/8 translate` to open the settings interface.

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

## AI Interface Configuration

### 1. Add Endpoint
Use a command to add your API service.
Format: `/8 translate endpoint add <name> <API_URL> <key>`
```bash
/8 translate endpoint add mygpt https://api.openai.com/v1 sk-your-api-key...
```
*Note: API URL typically ends with `/v1`, do not include `/chat/completions` (it will be auto-stripped even if included).*

### 2. Select Endpoint in GUI and Fetch Models
Open `/8 translate` and click **[Select Interface]** in receive, send or fallback settings. In the custom AI section, select the current model for that direction or the first configured model, or open the model page and use **Fetch Models**. **[Back to Interfaces]** returns to the selector. Choosing a model saves the selection and returns to the main page.

### 3. Fallback When Fetching Fails
If the GUI fails to fetch the remote model list, you can manually set models with a command.

```
/8 translate endpoint models mygpt gpt-4o-mini,gpt-3.5-turbo
```

---

## API Providers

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
> After selecting a `deepseek-v4` model in the GUI, a `Thinking` text appears after the receive, send, and fallback model rows. Click the text to switch thinking mode separately for receive, send, and fallback directions; green means default thinking, and normal gray means thinking disabled.

**Configuration Example:**
```bash
/8 translate endpoint add deepseek https://api.deepseek.com/v1 sk-api-key
```

### OpenRouter

[OpenRouter](https://openrouter.ai/) offers various free and paid models. Users who have purchased $10 or more in credits can enjoy 20 requests per minute and 1000 calls per day for free models. Paid models are charged based on usage.

**Configuration Example:**
```bash
/8 translate endpoint add openrouter https://openrouter.ai/api/v1 sk-api-key
```

### Google Gemini

**Configuration Example:**
```bash
/8 translate endpoint add gemini https://generativelanguage.googleapis.com/v1beta/openai api-key
```

> ⚠️ **Note**: The Gemini endpoint URL differs from the standard OpenAI format. The base path is `https://generativelanguage.googleapis.com/v1beta/openai`.

---
## Interface Preview

![Interface Preview](https://i.imgur.com/Okeqild.jpeg)

---

## Command List

### Basic Commands
| Command | Description |
| :--- | :--- |
| `/8 translate gui` | Open graphical settings interface |
| `/8 translate list` | View command help |

### Configuration Commands
| Command | Description |
| :--- | :--- |
| `/8 translate config enabled <true/false>` | Enable/disable plugin (alias: `on/off`) |
| `/8 translate config sendMode <true/false>` | Enable/disable send translation mode |
| `/8 translate config sourceLang <code>` | Set source language (default `auto`) |
| `/8 translate config targetLang <code>` | Set receive target language (e.g., `zh-Hans`) |
| `/8 translate config sendLang <code>` | Set send target language (e.g., `en`) |
| `/8 translate config thinkingReceiveMode <off/default>` | Set receive thinking mode; currently only applies automatically to `deepseek-v4` models |
| `/8 translate config thinkingSendMode <off/default>` | Set send thinking mode; currently only applies automatically to `deepseek-v4` models |
| `/8 translate config thinkingFallbackMode <off/default>` | Set fallback thinking mode; currently only applies automatically to `deepseek-v4` models |
| `/8 translate config contextReceiveMaxMessages <off\|0-100\|unlimited>` | Set receive context count (`off`/`0` disables receive context, `unlimited` removes the limit) |
| `/8 translate config contextSendMaxMessages <off\|0-100\|unlimited>` | Set send context count (`off`/`0` disables send context, `unlimited` removes the limit) |
| `/8 translate config interfaceLanguage <code>` | Set the built-in interface language |
| `/8 translate interface list` | List the 7 built-in interface languages |
| `/8 translate interface <code>` | Switch interface language without a translation API |

### Endpoint Management Commands
| Command | Description |
| :--- | :--- |
| `/8 translate endpoint list` | List all configured endpoints |
| `/8 translate endpoint add <name> <URL> <Key>` | Add a new API endpoint |
| `/8 translate endpoint fetch-models <name>` | Fetch supported models from remote API |
| `/8 translate endpoint models <name> <model...>` | Manually set supported models for an endpoint as a fallback (comma-separated) |
| `/8 translate endpoint delete <name>` | Delete the specified endpoint |
| `/8 translate endpoint receive <name> [model]` | Set endpoint and model for receive channel |
| `/8 translate endpoint send <name> [model]` | Set endpoint and model for send channel |
| `/8 translate endpoint fallback <name> [model]` | Set endpoint and model for fallback channel |

### Cache Management Commands
| Command | Description |
| :--- | :--- |
| `/8 translate config useCache <true/false>` | Enable/disable cache |
| `/8 translate cache save` | Save in-memory cache to disk |
| `/8 translate cache search <keyword>` | Search cache content |
| `/8 translate cache remove lang <code>` | Delete cache by source language |
| `/8 translate cache remove to <code>` | Delete cache by target language |
| `/8 translate cache remove keyword <keyword>` | Delete cache entries containing keyword |
| `/8 translate config cacheMaxSize <number>` | Set maximum cache entries (default 20000) |
| `/8 translate config cacheInterval <minutes>` | Set auto-save interval (default 10) |
| `/8 translate config cacheWriteThreshold <number>` | Set cache write threshold (default 100) |
| `/8 translate config cacheCleanupPercentage <0.2>` | Set cleanup deletion ratio (default 0.2) |

---

## Acknowledgements

* [teralove](https://github.com/teralove) — For creating the original translate-chat module that laid the foundation for this project.
* [HakuryuuDom](https://github.com/HakuryuuDom) — For adding Send Mode, auto-update, and other key features.
* [Pravv](https://github.com/Pravv) — For refactoring the codebase and optimizing dependencies into a cleaner project structure.
* [hsdn](https://github.com/hsdn) — For maintaining the TERA mod ecosystem and providing game patch compatibility support.
