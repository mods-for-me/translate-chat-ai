# TERA Translate Chat AI

TERA 聊天双向翻译插件，支持独立配置接收、发送与备用翻译接口。

[English](README.md) | [简体中文](README-zh.md) | [Русский](README-ru.md)

---

## 运行要求

需配合以下任一版本的 TERA Toolbox 使用：

- [TERA Toolbox beta (tera-private-toolbox)](https://github.com/tera-private-toolbox/tera-toolbox/tree/beta)
- [TERA Toolbox beta (mods-for-me)](https://github.com/mods-for-me/tera-toolbox)

需要使用 Toolbox GUI 模式，不支持 CLI 模式。

## 界面预览

![设置界面](https://raw.githubusercontent.com/mods-for-me/translate-chat-ai/main/img/zh.jpg)

---

## 快速开始

1. 以 GUI 模式启动 Toolbox 并进入游戏。默认已开启接收与发送翻译，均使用 Google，目标语言为英语。
2. 在 Toolbox 聊天频道输入 `translate` 打开设置。源语言通常保留 `auto`，然后选择接收目标语言、发送语言与翻译接口。
3. 使用自定义 AI 或 DeepL 时，在接口管理中填入 API 地址和密钥；AI 接口还需额外选择模型。

### 语言设置

| 设置项 | 说明 |
| :--- | :--- |
| **源语言** | 消息发送者的语言，通常保留 `auto`（自动检测）|
| **目标语言** | 接收翻译的目标语言，即您希望**看到**的语言 |
| **发送语言** | 发送翻译的目标语言，即您希望**发送**出去的语言 |

### 跳过翻译

开启发送翻译模式后，若某条消息不希望被翻译，在消息末尾添加 `#` 即可直接发送原文（例如 `hello#`）。

---

## 功能介绍

### 翻译接口

- 内置 7 种免费翻译接口：**Google、Bilibili Index、Microsoft、Lara、Alibaba、Yandex、Doubao**。
- Bilibili Index 为 B 站免费 LLM 翻译模型，提供 2B、9B、35B 三个规格。
- 支持自定义添加兼容 OpenAI 格式的 AI 接口，以及 DeepL API Free / Pro 接口。收发与备用接口可独立选择。
- 思考模式控件按接口和模型的支持情况显示，未知模型自动隐藏。

### 上下文与思考

- 自定义 AI、Bilibili Index 和 DeepL 支持聊天上下文，收发各可参考当前频道最近 0–2000 条历史；`0` 为禁用。
- 可查看、按频道清空历史，并选择是否在译文之外额外参考原文。历史保存在内存中，退出游戏或卸载插件时清空。
- 启用上下文参考可显著提升翻译准确性。

### 本地缓存

- 默认开启，命中缓存时直接复用已保存的译文，并按最近使用情况自动清理旧条目。
- 支持自动/手动保存、关键词搜索，以及按语言或关键词删除。
- 默认缓存文件路径：插件根目录下 `data/translation-cache.json`。

---

## 支持的语言代码

```
am, ar, az, be, bg, bn, ca, cs, da, de, el, en, es, et, eu, fa, fi, fr,
gu, he, hi, hr, hu, hy, is, it, ja, ka, kn, ko, ku, lo, lt, lv, ml, mr,
ms, nl, no, or, pa, pl, pt, ro, ru, sk, sl, sq, sr, sv, ta, te, th, tl,
tr, uk, ur, vi, yo, zh-Hans, zh-Hant, auto
```

---

## 命令列表

| 命令 | 说明 |
| :--- | :--- |
| `/8 translate` | 打开设置窗口 |
| `/8 translate gui` | 打开设置窗口 |

---

## 致谢

- [teralove](https://github.com/teralove) — 创建了 translate-chat 初始版本，为本项目奠定基础
- [HakuryuuDom](https://github.com/HakuryuuDom) — 添加了发送翻译模式、自动更新等功能
- [Pravv](https://github.com/Pravv) — 重构代码并优化依赖
- [hsdn](https://github.com/hsdn) — 维护 TERA 模组生态，并提供游戏补丁兼容性支持
