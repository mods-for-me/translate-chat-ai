# TERA Translate Chat AI

TERA 聊天翻译插件。支持 Google 翻译（默认）、B 站、微软、Lara、阿里、Yandex、豆包、DeepL API 和自定义 AI，可独立配置接收、发送和备用接口。

[English](README.md) | [简体中文](README-zh.md)

## 运行要求

仅支持 **[TERA Toolbox 的 beta 分支](https://github.com/tera-private-toolbox/tera-toolbox/tree/beta)**，不支持 `master`。当前基线为工具箱自带的 Electron **16.0.2**／Node **16.9.1**。

以 **GUI 模式**启动工具箱后，可在本地设置窗口中管理配置和 API 日志。CLI 模式会读取已有配置；需要调整时，先关闭工具箱，编辑本模组的 `config.json` 后重新启动。

---
 **⚠️ 隐私与数据安全免责声明**

 本插件通过调用第三方 AI 模型（如 OpenAI GPT, Google Gemini）来实现翻译功能。在使用此功能前，请务必注意以下事项：

 1.  **数据传输**：为了进行翻译，您的游戏聊天内容将被发送至您配置的 AI 服务提供商的服务器。
 2.  **模型训练风险**：请仔细查阅您所选用的 AI 服务提供商的隐私条款。某些服务商（尤其是免费版或非企业级 API）可能会将上传的数据用于**模型训练**或**质量改进**。这意味着您的聊天记录理论上可能被用于优化未来的 AI 模型。
 3.  **敏感信息**：建议不要使用本插件翻译包含个人身份信息（PII）、账号密码或高度敏感的私聊内容。

 **如果您对数据隐私高度敏感，或者不希望您的聊天内容被第三方 AI 公司获取，请勿开启或使用 AI 翻译功能。**
 
---
## 说明

*   **Google 翻译**：
    *   默认使用 Google，沿用现有 GTX／Dict 接口。

*   **内置免费接口**：
    *   可直接选择 B 站、微软、Lara、阿里、Yandex、豆包，无需添加密钥。
    *   B 站提供三个固定模型；其他免费接口直接选择即可。

*   **AI 翻译接口**：
    *   支持添加兼容 OpenAI 格式的 API 接口。
    *   可使用 ChatGPT, Gemini, DeepSeek等Ai模型接口。
    *   在窗口的接口管理中填写 API 地址和密钥。

*   **DeepL API**：
    *   可添加官方 DeepL API Free 或 Pro 接口，并填写对应 API 密钥。
    *   支持聊天上下文，无需选择模型或设置思考。

*   **上下文参考翻译**：
    *   **功能说明**：主接口选择自定义 AI、B 站 Index-Translate 或 DeepL 时，可开启上下文参考。AI 接口的翻译提示词包含最近的聊天历史、当前发言人和频道信息；DeepL 则通过 `context` 参数接收当前频道最近的聊天记录。
    
    *   **使用示例**：
        
        假设俄语玩家在英文服务器的队伍频道中看到如下对话：
        ```
        [Aria]: Kael said he can heal for RK-9
        [Mira]: sounds good, we still need one healer
        [Aria]: invite him  ← 待翻译
        ```
        
        开启上下文参考后，AI 收到的提示词类似：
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

    *   **使用注意事项**：
        - 接收和发送可分别设置每次参考当前频道最近 `1–2000` 条历史，`0` 表示关闭。所有频道合计最多保留 `2000` 条，原文和译文算一条；旧设置 `-1` 按 `2000` 处理。
        - AI 接口的上下文消息数量越多，消耗的输入 token 越高。
        - 接收与发送各自跟随主接口：切到不支持上下文的接口时自动关闭对应方向并记住原数量，切回支持的接口时恢复；原本设为 `0` 的方向保持关闭。
        - 备用翻译沿用该条消息已经捕获的上下文，包括对应方向的历史数量和原文参考设置。内置传统接口（包括 Lara、豆包）只发送当前原文；DeepL 支持聊天上下文。

*   **本地缓存**：
    *   缓存已翻译的内容到本地，相同内容无需重复请求 API。
    *   减少 API 调用次数，节省费用并加快响应速度。
    *   采用 LRU (最近最少使用) 策略管理缓存，自动清理旧条目。
    *   支持手动保存、搜索和按条件删除缓存。

*   **图形界面 (GUI)**：
    *   输入 `/8 translate` 打开带自绘标题栏的独立本地设置窗口。
    *   语言、上下文、缓存和接收／发送／备用接口选择均在同一页。
    *   有效的设置改动会立即保存；保存失败时显示错误并保留原设置。
    *   展开页面上的自定义接口可维护密钥和模型列表；展开缓存管理可搜索、删除条目。
    *   内置7种界面语言：英语（`en`）、简体中文（`zh-Hans`）、繁体中文（`zh-Hant`）、德语（`de`）、西班牙语（`es`）、法语（`fr`）、俄语（`ru`）。
    *   在窗口中选择 **界面语言**，读取本地内置语言文件，不需要配置翻译接口。

### 聊天翻译支持的语言代码
`am, ar, az, be, bg, bn, ca, cs, da, de, el, en, es, et, eu, fa, fi, fr, gu, he, hi, hr, hu, hy, is, it, ja, ka, kn, ko, ku, lo, lt, lv, ml, mr, ms, nl, no, or, pa, pl, pt, ro, ru, sk, sl, sq, sr, sv, ta, te, th, tl, tr, uk, ur, vi, yo, zh-Hans, zh-Hant, auto`

中文统一使用 BCP 47 文字标签：`zh-Hans` 表示简体，`zh-Hant` 表示繁体。已有的 `zh` / `zh-TW` 配置和缓存键会自动迁移。简繁中文之间仍跳过翻译，不增加简繁转换功能；Google 请求会映射成它原有的 `zh` / `zh-TW` 参数。

语言检测内置 [ELD 2.1.1](https://www.npmjs.com/package/eld/v/2.1.1) 的 medium M60 数据库，同步加载、离线运行。来源、许可证和构建方式见[内置检测器说明](lib/language-detector/README.md)。

---

## 快速开始

1. 以 GUI 模式启动 TERA Toolbox **beta**，然后进入游戏；插件默认使用 Google 翻译。
2. 输入 `/8 translate` 打开设置窗口，在同一页选择源语言、接收目标语言、发送语言，以及接收／发送／备用接口。
3. 切换开关或选择项后立即生效。数值输入点击 **应用** 或按 Enter 保存。API 密钥和模型在接口管理中维护，缓存查询和删除在缓存管理中完成。

### 内置接口的语言规则

界面、配置和缓存使用上述插件语言代码，只有请求参数按各接口要求转换。各服务支持范围不同，未知代码继续透传；请求失败或已知目标不支持时，按当前备用设置处理。

| 接口 | 中文请求代码 | 其他映射／已知目标限制 |
|---|---|---|
| 微软 | `zh-Hans`／`zh-Hant` | `no→nb`、`tl→fil`、`sr→sr-Cyrl` |
| Lara | `zh-CN`／`zh-TW` | `no→nb-NO`；`ku`、`sr` 目标直接走备用 |
| 阿里网页 | `zh`／`zh-tw` | 其他代码透传；网页目录不代表翻译请求全部可用 |
| Yandex | 简体 `zh`；繁体源按 `zh` | `zh-Hant`、`ku`、`or`、`yo` 目标不支持 |
| 豆包网页 | `zh`／`zh-hant` | 服务自动识别源语言；`be/eu/is/ku/or` 目标直接走备用，其他目标代码透传 |

主接口整次翻译最多 90 秒，备用最多 60 秒；初始化、内部请求和完整响应读取共用当前接口的预算。整条任务从实际开始执行时计总时限 160 秒，排队等待不计入。主接口失败或超时后只切一次备用，并保留消息的队列位置；任务完成后立即释放位置，主动取消或总时限耗尽时不再启动备用。免费服务的可用范围和限流会变化，建议配置备用接口。

### 语言设置
*   **源语言 (Source Language)**: 消息发送者的语言。通常保留默认值 `auto` (自动检测)。
*   **目标语言 (Target Language)**: 接收翻译的目标语言。即您希望**看到**的语言。
*   **发送语言 (Send Language)**: 发送翻译的目标语言。即您希望**发送**出去的语言。

### 说明
*   **跳过翻译**：如果您开启了发送翻译模式，但某条消息不想被翻译，可以在消息末尾添加 **#** 号 (例如 `hello#`)，插件将直接发送原文。

---

## 接口配置

### 1. 添加接口

打开设置窗口的接口管理，新增自定义接口，填写以下字段后保存表单：

自定义接口名称保留原样并区分大小写，`MyAI` 和 `myai` 可以并存；支持中文和其他语言，首尾空格会被去除。内置接口名称仍为保留名称。

| 字段 | 示例 |
| :--- | :--- |
| 名称 | `mygpt` |
| API 地址 | `https://api.openai.com/v1` |
| API 密钥 | `sk-your-api-key...` |

*注意：兼容 OpenAI 的 API 地址通常以 `/v1` 结尾，不需要包含 `/chat/completions`（即使包含也会被自动去除）。DeepL 请在新增表单中选择 API Free 或 API Pro 预设，填写下方列出的官方根地址。*

### 2. 管理模型并选择接口

在接口管理中点击 **获取模型**，读取服务商的模型列表，再把需要使用的模型加入本地列表。无法获取时，也可手动填写模型名称，例如 `gpt-4o-mini`，并加入本地列表。模型多时可使用 **搜索模型** 筛选；已保存模型和远端模型分别分页，每页最多显示 50 条。

回到主页面，分别为接收、发送、备用选择接口和模型。内置接口可直接选择，其中只有 B 站需要选择模型。DeepL 保存后可直接选择，不需要管理模型。每次有效的选择都会立即保存。

### 3. 缓存管理

主页面显示缓存用量，并可设置容量、自动保存间隔、写入阈值和清理比例。写入阈值表示累计新增或更新多少次缓存后提前保存，不必等到下次定时保存。展开缓存管理可搜索原文或译文，最多显示 50 条结果。删除可按源语言、目标语言或关键词筛选，核对条件和值后再确认。**立即保存**会将当前缓存写入磁盘。

---

## API接口供应商

### DeepL API Free / Pro

在新增接口表单中选择 **DeepL API Free** 或 **DeepL API Pro**，填写对应 DeepL API 密钥后保存。两个预设分别填入各自的名称和官方根地址：

| 预设 | 名称 | API 地址 |
| :--- | :--- | :--- |
| DeepL API Free | `deepl-free` | `https://api-free.deepl.com` |
| DeepL API Pro | `deepl-pro` | `https://api.deepl.com` |

DeepL 归入传统翻译组，保存后仍可在自定义接口管理中编辑密钥和删除。接收、发送、备用选择、本地缓存、接口测试和聊天上下文均可使用。它调用 DeepL 的 `/v2/translate` API，无需模型列表或思考设置。翻译语言以 DeepL API 支持范围为准，已知不支持的目标语言会交给配置的备用接口。

DeepL 请求体（当前原文和上下文）仍受 `128 KiB` 大小限制，实际携带的历史可能少于设置数量。

### DeepSeek V4 (推荐)

[DeepSeek](https://platform.deepseek.com/) 官方 API 支持自动前缀缓存。首次请求按普通输入价格计费；缓存建立后，命中的输入内容会按更低的缓存价格计费。缓存通常会在几秒内建立，长时间未使用后会自动清理，一般为几小时到几天。

以官方价格计算，deepseek-v4-flash 缓存命中输入价比非命中低约 98%，deepseek-v4-pro 低约 99.2%。插件已针对该机制优化，使用 DeepSeek V4 模型时可触发前缀缓存，从而极大降低翻译成本。

测试消息示例：
- 测试条件：插件关闭上下文参考、关闭模型思考
- 翻译方向：英文 -> 俄文
- 示例 1：`Where you at?`
  - `deepseek-v4-flash` 译文：`Ты где?`，缓存命中后约 `30.3 万条 / $1`
  - `deepseek-v4-pro` 译文：`Где ты?`，缓存命中后约 `10.4 万条 / $1`
- 示例 2：`What are you doing right now?`
  - `deepseek-v4-flash` 译文：`Чем ты сейчас занимаешься?`，缓存命中后约 `19.5 万条 / $1`
  - `deepseek-v4-pro` 译文：`Чем сейчас занят?`，缓存命中后约 `7.9 万条 / $1`
- 示例 3：`You haven't been online for a long time.`
  - `deepseek-v4-flash` 译文：`Давно тебя не было в игре.`，缓存命中后约 `16.4 万条 / $1`
  - `deepseek-v4-pro` 译文：`Тебя давно не было в сети.`，缓存命中后约 `6.0 万条 / $1`

原文越长、译文越长，输入 tokens 和输出 tokens 都会增加。

| 模型 | 无命中缓存 $1 约可翻译 | 命中缓存后 $1 约可翻译 |
| :--- | :--- | :--- |
| `deepseek-v4-flash（关闭思考）` | 约 `4.2-4.8 万条` | 约 `16.4-30.3 万条` |
| `deepseek-v4-pro（关闭思考）` | 约 `1.39-1.54 万条` | 约 `6.0-10.4 万条` |
| `deepseek-v4-flash（默认思考）` | 约 `1.1-1.5 万条` | 约 `1.3-2.1 万条` |
| `deepseek-v4-pro（默认思考）` | 约 `0.22-0.44 万条` | 约 `0.26-0.57 万条` |

> 上表的翻译条目估算是以示例的三条聊天消息实测 token 数和 DeepSeek V4 官方价格计算，仅供参考。实际可翻译条数会受原文长度、译文长度、缓存命中情况、是否开启思考、是否开启上下文参考影响。开启上下文参考会额外携带历史聊天内容，输入 tokens 会明显增加。
>
> DeepSeek V4 默认开启思考。开启模型思考时，翻译效果可能会更好，但会产生 reasoning tokens，翻译费用和耗时都会增加。关闭模型思考时，费用和耗时更低，1秒内返回译文。
>
> 接收、发送、备用卡片中的 **思考** 选择框按匹配到的型号显示选项：**默认**、支持时的 **关闭**，以及 **开启** 或官方思考档位。**默认**不添加思考参数。新配置使用默认，已有选择保留；换型号后保存的档位不适用时，暂时按默认执行，不删除原选择。未知型号隐藏思考控件。内置 B 站 Index 继续使用自己的固定思考设置。
>
> 型号、选项、请求字段、接口差异和官方来源都在 [reasoning-capabilities.json](src/core/reasoning/reasoning-capabilities.json) 中手工维护；[reasoning-controller.js](src/core/reasoning/reasoning-controller.js) 让设置页和实际请求使用同一套规则。能力表覆盖 Claude、Gemini、GPT、DeepSeek、GLM、Qwen、Kimi、腾讯 HY、MiMo、Mistral，不添加预算预设，也不把 Claude 原生 Messages 参数直接套进 Chat 请求。已知官方接口和 OpenRouter 使用各自的文档映射，其他中转需要透传对应字段，控制才会生效。新增型号和调整规则请参阅 [思考控制器维护说明](docs/REASONING-CONTROL-UPDATE.md)。

**配置示例：**

| 字段 | 内容 |
| :--- | :--- |
| 名称 | `deepseek` |
| API 地址 | `https://api.deepseek.com/v1` |
| API 密钥 | 你的密钥，例如 `sk-api-key` |
| 模型 | `deepseek-v4-flash`、`deepseek-v4-pro` |

### OpenRouter

[OpenRouter](https://openrouter.ai/) 提供多种免费和付费模型。累计购买过 $10 的用户可享受免费模型每分钟20次，每天1000 次调用，付费模型按使用量另外计费。

**配置示例：**

| 字段 | 内容 |
| :--- | :--- |
| 名称 | `openrouter` |
| API 地址 | `https://openrouter.ai/api/v1` |
| API 密钥 | 你的密钥，例如 `sk-api-key` |
| 模型 | 获取模型列表，或手动填写服务商的模型 ID |

### Google Gemini

**配置示例：**

| 字段 | 内容 |
| :--- | :--- |
| 名称 | `gemini` |
| API 地址 | `https://generativelanguage.googleapis.com/v1beta/openai` |
| API 密钥 | 你的密钥，例如 `api-key` |
| 模型 | 获取模型列表，或手动填写服务商的模型 ID |

> ⚠️ **注意**：Gemini 的接口地址与标准 OpenAI 格式不同，基础路径为 `https://generativelanguage.googleapis.com/v1beta/openai`。

---
## 界面预览

![翻译设置窗口](docs/images/settings-zh.png)

---

## 详细命令列表

| 命令 | 说明 |
| :--- | :--- |
| `/8 translate` | 打开设置窗口 |
| `/8 translate gui` | 打开设置窗口 |

插件开关、发送开关、API 日志，以及语言、思考、上下文、接口／模型和缓存设置均在设置窗口中管理。

---

## 致谢

* [teralove](https://github.com/teralove) — 感谢创建了 translate-chat 的初始版本，为本项目奠定了基础。
* [HakuryuuDom](https://github.com/HakuryuuDom) — 感谢添加了发送翻译模式和自动更新等关键功能。
* [Pravv](https://github.com/Pravv) — 感谢对代码进行了重构和依赖优化，使项目结构更加规范。
* [hsdn](https://github.com/hsdn) — 感谢维护 TERA 模组生态，并提供了游戏补丁兼容性支持。
