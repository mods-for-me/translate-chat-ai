# 内置 ELD

这里包含官方 [ELD 2.1.1](https://www.npmjs.com/package/eld/v/2.1.1) 的 medium（M60，60 种语言）静态模型，打包为 CommonJS，运行时无需下载模型或安装 npm 依赖。

- 官方仓库：https://github.com/nitotm/efficient-language-detector-js
- 固定来源：https://registry.npmjs.org/eld/-/eld-2.1.1.tgz
- npm 包完整性：`sha512-+WPgDcsV5rAuZR3BTW3rnnv03YvlP2JoHnFGDMLAp13XrDt7n58TBIL9hTmFs4VBVcozGxG/GC5WQILqRqd1pw==`
- 许可证：原样保留官方 Apache-2.0 正文及 Nito T.M. 的版权信息，见 `LICENSE`。

更新时先校验并解压对应 npm 包，再用固定版本 `esbuild@0.28.2` 构建其中的 `src/entries/static.medium.js`。构建工具仅供本地使用。

```powershell
$taskEldEntry = 'C:\解压目录\package\src\entries\static.medium.js'
$taskEldBanner = '/*! Efficient Language Detector (ELD) 2.1.1, medium (M60). Copyright 2023, 2025 Nito T.M. (https://github.com/nitotm). Apache-2.0; see ../LICENSE. CommonJS bundle generated from the official npm static.medium.js with esbuild 0.28.2, target node14.17; upstream sources and model unchanged. */'
npm exec --yes --package=esbuild@0.28.2 -- esbuild $taskEldEntry --bundle --platform=node --format=cjs --target=node14.17 --minify --charset=utf8 --legal-comments=inline "--banner:js=$taskEldBanner" --outfile=lib/language-detector/lib/eld.cjs
```

构建产物还必须保留文件头中的版本、模型、上游版权、Apache-2.0 及 CommonJS 转换说明。上游代码和模型数据不做业务修改。

在项目根目录调用时，沿用官方 API：

```javascript
const { eld } = require('./lib/language-detector');
const detector = eld.newInstance();
detector.enableTextCleanup(false);
const language = detector.detect('Hola, cómo te llamas?').language; // es
```

ELD 的原始中文代码是 `zh`。插件适配器 `lib/language-detector.js` 与 `eld.cjs` 放在同一目录，合并了繁体特征字表和检测逻辑，负责映射为 `zh-Hans` / `zh-Hant`，并保留原有短文本规则。适配器和字表沿用 MIT；字表的来源及完整声明保留在适配器内，这些规则不属于 ELD 模型。

在项目根目录使用插件的检测规则：

```javascript
const { detectLanguage } = require('./lib/language-detector/lib/language-detector');
const language = detectLanguage('這是一個中文測試。'); // zh-Hant
```
