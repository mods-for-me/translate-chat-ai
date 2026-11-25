# TERA Translate Chat AI

TERA 聊天翻译插件。支持 Google 翻译（默认）、B 站、微软、Lara、阿里网页、Yandex、豆包网页和自定义 AI，可独立配置接收、发送和备用接口。

[English](README.md) | [简体中文](README-zh.md)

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
    *   可直接选择 B 站、微软、Lara、阿里网页、Yandex、豆包网页，无需添加密钥。
    *   B 站提供三个固定模型；其他免费接口直接选择即可。

*   **AI 翻译接口**：
    *   支持添加兼容 OpenAI 格式的 API 接口。
    *   可使用 ChatGPT, Gemini, DeepSeek等Ai模型接口。
    *   需要自行获取 API 密钥并通过命令添加。

*   **上下文参考翻译**：
    *   **功能说明**：使用 AI 模型时可开启此功能。插件会将最近的聊天历史、当前发言人、频道信息等上下文信息一并发送给 AI，让模型结合对话背景进行翻译，从而获得更自然、更准确的译文。
    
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
        - 上下文消息数量越多，消耗的输入 token 越高
        - 该功能仅在使用自定义 AI 和 B 站模型时有效，其他内置接口只发送当前原文

*   **本地缓存**：
    *   缓存已翻译的内容到本地，相同内容无需重复请求 API。
    *   减少 API 调用次数，节省费用并加快响应速度。
    *   采用 LRU (最近最少使用) 策略管理缓存，自动清理旧条目。
    *   支持手动保存、搜索和按条件删除缓存。

*   **图形界面 (GUI)**：
    *   输入 `/8 translate` 即可打开图形设置界面。
    *   可在界面中切换翻译引擎、设置语言、管理缓存等。
    *   接收、发送、备用设置各显示当前接口／模型，点击 **[选择接口]** 进入共用二级页。内置接口与自定义 AI 分区，每页最多 20 个选项。
    *   浏览、返回和关闭不改变选择；点击接口／模型才保存，保存失败会恢复原选择并留在选择页报错。
    *   内置7种界面语言：英语（`en`）、简体中文（`zh-Hans`）、繁体中文（`zh-Hant`）、德语（`de`）、西班牙语（`es`）、法语（`fr`）、俄语（`ru`）。
    *   通过 `/8 translate interface <语言代码>` 切换，读取本地内置语言文件，不需要配置翻译接口。

### 聊天翻译支持的语言代码
`am, ar, az, be, bg, bn, ca, cs, da, de, el, en, es, et, eu, fa, fi, fr, gu, he, hi, hr, hu, hy, is, it, ja, ka, kn, ko, ku, lo, lt, lv, ml, mr, ms, nl, no, or, pa, pl, pt, ro, ru, sk, sl, sq, sr, sv, ta, te, th, tl, tr, uk, ur, vi, yo, zh-Hans, zh-Hant, auto`

中文统一使用 BCP 47 文字标签：`zh-Hans` 表示简体，`zh-Hant` 表示繁体。已有的 `zh` / `zh-TW` 配置和缓存键会自动迁移，旧命令仍可使用这两个别名。简繁中文之间仍跳过翻译，不增加简繁转换功能；Google 请求会映射成它原有的 `zh` / `zh-TW` 参数。

语言检测内置 [ELD 2.1.1](https://www.npmjs.com/package/eld/v/2.1.1) 的 medium M60 数据库，同步加载、离线运行。来源、许可证和构建方式见[内置检测器说明](lib/language-detector/README.md)。

---

## 快速开始

1.  **使用**：进入游戏后插件自动运行，默认使用 Google 翻译。
2.  **设置**：
    *   输入 `/8 translate` 打开设置界面。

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

## AI 接口配置

### 1. 添加接口
使用命令添加您的 API 服务。
格式：`/8 translate endpoint add <名称> <API地址> <密钥>`
```bash
/8 translate endpoint add mygpt https://api.openai.com/v1 sk-your-api-key...
```
*注意：API 地址通常以 `/v1` 结尾，不需要包含 `/chat/completions`（即使包含也会被自动去除）。*

### 2. 在 GUI 界面中选择接口并获取模型
输入 `/8 translate`，在接收、发送或备用设置中点击 **[选择接口]**。自定义 AI 区可直接选择该方向当前模型或首个模型，也可进入模型页，点击 **获取模型列表** 读取可用模型。模型页使用 **[返回接口列表]** 返回；选中模型后才保存并回到主界面。

### 3. 无法获取时的备用方案
如果在 GUI 中无法成功获取远程模型列表，可以通过命令手动设置模型。


```
/8 translate endpoint models mygpt gpt-4o-mini,gpt-3.5-turbo
```

---

## API接口供应商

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
> 切换思考模型：在 GUI 中选择 `deepseek-v4` 模型后，接收模型、发送模型和回退模型后面会显示 `思考` 文本。点击该文本即可分别切换接收、发送和回退方向的思考模式；绿色表示默认思考，普通灰色表示关闭思考。

**配置示例：**
```bash
/8 translate endpoint add deepseek https://api.deepseek.com/v1 sk-api-key
```

### OpenRouter

[OpenRouter](https://openrouter.ai/) 提供多种免费和付费模型。累计购买过 $10 的用户可享受免费模型每分钟20次，每天1000 次调用，付费模型按使用量另外计费。

**配置示例：**
```bash
/8 translate endpoint add openrouter https://openrouter.ai/api/v1 sk-api-key
```

### Google Gemini

**配置示例：**
```bash
/8 translate endpoint add gemini https://generativelanguage.googleapis.com/v1beta/openai api-key
```

> ⚠️ **注意**：Gemini 的接口地址与标准 OpenAI 格式不同，基础路径为 `https://generativelanguage.googleapis.com/v1beta/openai`。

---
## 界面预览

![Interface Preview](https://i.imgur.com/Okeqild.jpeg)

---

## 详细命令列表

### 基础命令
| 命令 | 说明 |
| :--- | :--- |
| `/8 translate gui` | 打开图形设置界面 |
| `/8 translate list` | 查看命令帮助 |

### 配置命令
| 命令 | 说明 |
| :--- | :--- |
| `/8 translate config enabled <true/false>` | 开启/关闭插件 (别名: `on/off`) |
| `/8 translate config sendMode <true/false>` | 开启/关闭发送翻译模式 |
| `/8 translate config sourceLang <代码>` | 设置源语言 (默认 `auto`) |
| `/8 translate config targetLang <代码>` | 设置接收目标语言 (如 `zh-Hans`) |
| `/8 translate config sendLang <代码>` | 设置发送目标语言 (如 `en`) |
| `/8 translate config thinkingReceiveMode <off/default>` | 设置接收端思考模式，当前仅对 `deepseek-v4` 模型自动生效 |
| `/8 translate config thinkingSendMode <off/default>` | 设置发送端思考模式，当前仅对 `deepseek-v4` 模型自动生效 |
| `/8 translate config thinkingFallbackMode <off/default>` | 设置回退思考模式，当前仅对 `deepseek-v4` 模型自动生效 |
| `/8 translate config contextReceiveMaxMessages <off\|0-100\|unlimited>` | 设置接收端上下文数量 (`off`/`关闭`/`0` 表示关闭接收端上下文，`unlimited`/`无限` 表示不限制) |
| `/8 translate config contextSendMaxMessages <off\|0-100\|unlimited>` | 设置发送端上下文数量 (`off`/`关闭`/`0` 表示关闭发送端上下文，`unlimited`/`无限` 表示不限制) |
| `/8 translate config interfaceLanguage <代码>` | 设置内置界面语言 |
| `/8 translate interface list` | 列出7种内置界面语言 |
| `/8 translate interface <代码>` | 切换界面语言，不需要翻译接口 |

### 接口管理命令
| 命令 | 说明 |
| :--- | :--- |
| `/8 translate endpoint list` | 列出所有已配置的接口信息 |
| `/8 translate endpoint add <名称> <URL> <Key>` | 添加一个新的 API 接口 |
| `/8 translate endpoint fetch-models <名称>` | 从远程 API 获取接口支持的模型列表 |
| `/8 translate endpoint models <名称> <模型...>` | 手动设置接口支持的模型列表，作为备用方案 (逗号分隔) |
| `/8 translate endpoint delete <名称>` | 删除指定名称的接口 |
| `/8 translate endpoint receive <名称> [模型]` | 设置接收通道使用的接口和模型 |
| `/8 translate endpoint send <名称> [模型]` | 设置发送通道使用的接口和模型 |
| `/8 translate endpoint fallback <名称> [模型]` | 设置回退通道使用的接口和模型 |

### 缓存管理命令
| 命令 | 说明 |
| :--- | :--- |
| `/8 translate config useCache <true/false>` | 开启/关闭缓存功能 |
| `/8 translate cache save` | 将内存中的缓存文件保存到硬盘 |
| `/8 translate cache search <关键词>` | 搜索缓存内容 |
| `/8 translate cache remove lang <代码>` | 删除指定源语言的缓存 |
| `/8 translate cache remove to <代码>` | 删除指定目标语言的缓存 |
| `/8 translate cache remove keyword <关键词>` | 删除包含关键词的缓存条目 |
| `/8 translate config cacheMaxSize <数值>` | 设置最大缓存条目数 (默认 20000) |
| `/8 translate config cacheInterval <分钟>` | 设置自动保存间隔 (默认 10) |
| `/8 translate config cacheWriteThreshold <数值>` | 设置缓存写入阈值 (默认 100) |
| `/8 translate config cacheCleanupPercentage <0.2>` | 设置清理时的删除比例 (默认 0.2) |

---

## 致谢

* [teralove](https://github.com/teralove) — 感谢创建了 translate-chat 的初始版本，为本项目奠定了基础。
* [HakuryuuDom](https://github.com/HakuryuuDom) — 感谢添加了发送翻译模式和自动更新等关键功能。
* [Pravv](https://github.com/Pravv) — 感谢对代码进行了重构和依赖优化，使项目结构更加规范。
* [hsdn](https://github.com/hsdn) — 感谢维护 TERA 模组生态，并提供了游戏补丁兼容性支持。
