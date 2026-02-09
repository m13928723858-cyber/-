# 网页爬虫与JS追踪代码清理系统

<div align="center">

**Web Crawler & Tracker Remover**

一个强大的网页爬取与隐私保护工具，能够自动爬取网页、清理追踪代码、修复UI组件，并智能替换链接。

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg)](https://nodejs.org/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

---

## 📋 目录

- [核心功能](#-核心功能)
- [技术架构](#-技术架构)
- [快速开始](#-快速开始)
- [使用指南](#-使用指南)
- [配置说明](#-配置说明)
- [项目结构](#-项目结构)
- [高级功能](#-高级功能)
- [常见问题](#-常见问题)

---

## 🚀 核心功能

### 1. 智能网页爬取
- ✅ **完整资源下载** - 自动下载HTML、CSS、JavaScript、图片、字体、视频等所有资源
- ✅ **动态内容捕获** - 使用 Playwright 渲染页面，捕获JavaScript动态生成的内容
- ✅ **资源补全** - 智能识别并下载CSS中引用的背景图、字体等资源
- ✅ **CDN资源处理** - 自动下载并本地化CDN资源（Bootstrap、jQuery等）
- ✅ **懒加载处理** - 自动触发懒加载，确保所有图片都被下载
- ✅ **视频下载** - 支持下载页面中的视频资源

### 2. 追踪代码清理
- ✅ **规则匹配** - 基于预定义规则识别常见追踪服务（Google Analytics、Facebook Pixel等）
- ✅ **AI智能分析** - 使用AI分析JavaScript代码，识别未知的追踪脚本
- ✅ **安全清理** - 智能删除追踪代码，保留功能性脚本
- ✅ **详细报告** - 生成清理报告，展示删除的追踪服务和脚本数量

### 3. UI组件自动修复
- ✅ **手风琴交互** - 自动添加JavaScript，使手风琴组件可展开/收起
- ✅ **图片显示修复** - 修复1x1像素占位图、SVG图片、懒加载图片
- ✅ **响应式图片** - 修复`<picture>`标签的source路径
- ✅ **内部导航** - 修复页面内锚点跳转功能
- ✅ **Bootstrap组件** - 自动修复Bootstrap的Collapse、Modal等组件

### 4. 智能链接替换
- ✅ **订单链接替换** - AI识别购买按钮，替换为指定的联盟链接
- ✅ **外部链接替换** - 自动识别并替换外部跳转链接
- ✅ **动态链接处理** - 为JavaScript动态跳转的元素添加href属性
- ✅ **多语言支持** - 支持识别多种语言的购买按钮（Buy Now、Order、购买等）

### 5. 批量处理
- ✅ **批量爬取** - 从文件读取URL列表，批量处理多个网站
- ✅ **进度跟踪** - 实时显示处理进度和结果
- ✅ **错误处理** - 自动跳过失败的URL，继续处理后续任务
- ✅ **批量报告** - 生成JSON格式的批量处理报告

---

## 🏗️ 技术架构

### 核心技术栈

```
┌─────────────────────────────────────────────────────────┐
│                    命令行界面 (CLI)                      │
│                   Commander + Chalk                      │
└─────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────┐
│                   工作流引擎 (Workflow)                  │
│              协调各模块完成完整的处理流程                 │
└─────────────────────────────────────────────────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        ▼                   ▼                   ▼
┌──────────────┐   ┌──────────────┐   ┌──────────────┐
│  爬虫模块     │   │  分析模块     │   │  清理模块     │
│  Crawler     │   │  Analyzer    │   │  Cleaner     │
├──────────────┤   ├──────────────┤   ├──────────────┤
│• Playwright  │   │• AI分析器     │   │• 规则匹配     │
│• 资源下载     │   │• JS提取器     │   │• HTML清理     │
│• CDN处理     │   │• 链接分析     │   │• 代码删除     │
│• 懒加载处理   │   │• UI修复器     │   │• 报告生成     │
└──────────────┘   └──────────────┘   └──────────────┘
```

### 模块说明

#### 1. 爬虫模块 (`src/crawler/`)
- **ResourceCrawler** - 主爬虫引擎，使用Playwright爬取页面
- **ResourceSupplementer** - 资源补全器，下载CSS中引用的资源
- **CDNHandler** - CDN资源处理器
- **LazyLoadHandler** - 懒加载处理器
- **VideoDownloader** - 视频下载器
- **HTMLPostProcessor** - HTML后处理器，修复UI组件

#### 2. 分析模块 (`src/analyzer/`)
- **AIAnalyzer** - AI分析器，识别追踪代码
- **AILinkAnalyzer** - AI链接分析器，识别外部跳转链接
- **AIDynamicLinkAnalyzer** - 动态链接分析器
- **JavaScriptExtractor** - JavaScript提取器
- **UIComponentFixer** - UI组件修复器
- **InternalNavFixer** - 内部导航修复器
- **ImagePathFixer** - 图片路径修复器

#### 3. 清理模块 (`src/cleaner/`)
- **RuleMatcher** - 规则匹配器，基于规则识别追踪代码
- **HTMLCleaner** - HTML清理器，删除追踪代码

#### 4. 工作流模块 (`src/workflow/`)
- **CrawlerWorkflow** - 工作流引擎，协调各模块完成完整流程

---

## 🎯 快速开始

### 环境要求

- **Node.js** >= 18.0.0
- **npm** 或 **yarn**
- **操作系统**: Windows、macOS、Linux

### 安装步骤

```bash
# 1. 克隆或解压项目
cd web-crawler-tracker-remover

# 2. 安装依赖
npm install

# 3. 安装 Playwright 浏览器
npx playwright install chromium

# 4. 配置环境变量（可选）
cp .env.example .env
# 编辑 .env 文件，配置 OpenAI API Key
```

### 配置 API Key

创建 `.env` 文件：

```env
# AI API 配置（支持 OpenAI、Gemini、Dolphin AI 等）
OPENAI_API_KEY=your_api_key_here
OPENAI_MODEL=gemini-3-flash-preview
OPENAI_BASE_URL=https://dolphin-chat.ihippogame.com/api/v1

# 输出目录配置
OUTPUT_DIR=./output
RAW_DIR=./output/raw
CLEANED_DIR=./output/cleaned

# 爬虫配置
HEADLESS=true
TIMEOUT=60000
MAX_CONCURRENT=3
```

### 第一次运行

```bash
# 爬取单个网页（不清理追踪代码）
npm run crawl -- -url https://example.com

# 爬取并清理追踪代码（需要配置API Key）
npm run clean -- -url https://example.com
```

---

## 📖 使用指南

### 1. 爬取网页（不清理）

```bash
# 基本用法
node src/index.js crawl url https://example.com

# 使用选项
node src/index.js crawl \
  url https://example.com \
  --headless \
  --timeout 60000
```

**输出结果：**
- 原始HTML文件：`output/raw/example.com_xxx/index.html`
- 所有资源：`output/raw/example.com_xxx/resources/`
- 自动应用UI修复、链接替换等功能

### 2. 爬取并清理追踪代码

```bash
# 基本用法（需要配置 OPENAI_API_KEY）
node src/index.js clean url https://example.com

# 使用选项
node src/index.js clean \
  url https://example.com \
  --headless \
  --timeout 60000
```

**输出结果：**
- 原始页面：`output/raw/example.com_xxx/`
- 清理后页面：`output/cleaned/example.com_xxx/`
- 清理报告：`output/cleaned/example.com_xxx/cleaning_report.json`

### 3. 批量处理

```bash
# 创建 URL 列表文件
cat > urls.txt << EOF
https://example1.com
https://example2.com
https://example3.com
EOF

# 批量爬取
node src/index.js batch -f urls.txt --mode crawl

# 批量清理
node src/index.js batch -f urls.txt --mode clean --delay 3000
```

**批量处理选项：**
- `--mode` - 处理模式：`crawl` 或 `clean`
- `--delay` - 每个URL之间的延迟（毫秒）
- `--headless` - 使用无头模式
- `--timeout` - 超时时间

### 4. 手动修复已下载的页面

```bash
# 修复单个页面的UI组件
node tools/fixUIComponents.js output/raw/example.com_xxx/index.html

# 修复整个目录
node tools/fixUIComponents.js output/raw

# 替换订单链接
node tools/replaceOrderLinks.js output/raw/example.com_xxx
```

---

## ⚙️ 配置说明

### 环境变量

| 变量名 | 说明 | 默认值 |
|--------|------|--------|
| `OPENAI_API_KEY` | AI API密钥 | - |
| `OPENAI_MODEL` | AI模型名称 | `gemini-3-flash-preview` |
| `OPENAI_BASE_URL` | API基础URL | `https://dolphin-chat.ihippogame.com/api/v1` |
| `OUTPUT_DIR` | 输出根目录 | `./output` |
| `RAW_DIR` | 原始页面目录 | `./output/raw` |
| `CLEANED_DIR` | 清理后页面目录 | `./output/cleaned` |
| `HEADLESS` | 无头模式 | `true` |
| `TIMEOUT` | 超时时间（毫秒） | `60000` |
| `MAX_CONCURRENT` | 最大并发数 | `3` |

### 追踪代码规则

规则文件位于 `config/rules.json`，包含常见追踪服务的识别规则：

```json
{
  "rules": [
    {
      "name": "Google Analytics",
      "type": "analytics",
      "patterns": ["google-analytics.com", "gtag", "ga("],
      "action": "remove",
      "priority": 1
    },
    {
      "name": "Facebook Pixel",
      "type": "social_tracking",
      "patterns": ["facebook.com/tr", "fbq("],
      "action": "remove",
      "priority": 1
    }
  ]
}
```

**支持的追踪服务：**
- Google Analytics
- Google Tag Manager
- Facebook Pixel
- Cloudflare Beacon
- Hotjar
- TikTok Pixel
- 以及更多...

---

## 📁 项目结构

```
web-crawler-tracker-remover/
├── config/                      # 配置文件
│   └── rules.json              # 追踪代码识别规则
├── docs/                        # 文档
│   ├── UI组件自动修复.md
│   ├── ORDER_LINK_REPLACEMENT.md
│   └── ...
├── src/                         # 源代码
│   ├── analyzer/               # 分析模块
│   │   ├── aiAnalyzer.js      # AI分析器
│   │   ├── aiLinkAnalyzer.js  # 链接分析器
│   │   ├── extractor.js       # JS提取器
│   │   └── uiComponentFixer.js # UI修复器
│   ├── cleaner/                # 清理模块
│   │   ├── htmlCleaner.js     # HTML清理器
│   │   └── ruleMatcher.js     # 规则匹配器
│   ├── crawler/                # 爬虫模块
│   │   ├── resourceCrawler.js # 资源爬虫
│   │   ├── resourceSupplementer.js # 资源补全
│   │   ├── cdnHandler.js      # CDN处理
│   │   ├── lazyLoadHandler.js # 懒加载处理
│   │   └── videoDownloader.js # 视频下载
│   ├── utils/                  # 工具模块
│   │   ├── config.js          # 配置管理
│   │   ├── logger.js          # 日志工具
│   │   └── helpers.js         # 辅助函数
│   ├── workflow/               # 工作流模块
│   │   └── index.js           # 工作流引擎
│   ├── api.js                  # API导出
│   └── index.js                # CLI入口
├── tools/                       # 工具脚本
│   ├── fixUIComponents.js     # UI修复工具
│   ├── replaceOrderLinks.js   # 订单链接替换
│   ├── downloadMissingResources.js # 资源补全
│   └── ...
├── output/                      # 输出目录
│   ├── raw/                    # 原始页面
│   └── cleaned/                # 清理后页面
├── test/                        # 测试文件
├── package.json                # 项目配置
├── urls.txt                    # URL列表示例
└── README.md                   # 项目文档
```

---

## 🔥 高级功能

### 1. 订单链接智能替换

系统能够自动识别网页中的购买按钮，并替换为指定的联盟链接。

**支持的按钮类型：**
- 带 `onClick` 事件的链接
- 带 `cursor:pointer` 样式的链接
- 包裹 `<button>` 的链接
- JavaScript 动态跳转

**使用方法：**

```bash
# 在爬取时自动替换
node src/index.js crawl \
  url https://example.com \
  --replace-order-link https://your-affiliate-link.com
```

**识别的按钮文本（多语言）：**
- 英文：Buy Now, Order Now, Purchase, Add to Cart
- 中文：购买、立即购买、下单、加入购物车
- 其他语言：Acheter, Comprar, Kaufen 等

### 2. UI组件自动修复

所有新爬取的页面都会自动应用UI修复，包括：

**手风琴组件：**
```javascript
// 自动添加交互代码
document.querySelectorAll('.accordion-button').forEach(button => {
  button.addEventListener('click', function() {
    const target = document.querySelector(this.dataset.bsTarget);
    target.classList.toggle('show');
  });
});
```

**图片显示修复：**
- 移除 `loading="lazy"` 属性
- 修复 1x1 像素占位图
- 修复 `data-src` 懒加载图片
- 修复 `<picture>` 标签的 source 路径

**内部导航修复：**
- 修复锚点跳转（`#section1`）
- 添加平滑滚动效果

### 3. 资源补全

系统会自动下载CSS中引用的所有资源：

- 背景图片：`background-image: url(...)`
- 字体文件：`@font-face { src: url(...) }`
- 导入的CSS：`@import url(...)`

### 4. CDN资源本地化

自动下载并本地化常见的CDN资源：

- Bootstrap CSS/JS
- jQuery
- Font Awesome
- Google Fonts
- 其他CDN资源

### 5. 视频下载

支持下载页面中的视频资源：

- `<video>` 标签的视频
- 支持多种视频格式（MP4、WebM等）
- 自动更新视频路径

---

## 🛠️ 工具脚本

### 1. UI组件修复工具

```bash
# 修复单个文件
node tools/fixUIComponents.js path/to/index.html

# 修复整个目录
node tools/fixUIComponents.js output/raw

# 修复特定网站
node tools/fixUIComponents.js output/raw/example.com_xxx
```

### 2. 订单链接替换工具

```bash
# 使用默认联盟链接
node tools/replaceOrderLinks.js output/raw/example.com_xxx

# 使用自定义联盟链接
node tools/replaceOrderLinks.js output/raw/example.com_xxx https://custom-link.com
```

### 3. 资源补全工具

```bash
# 下载缺失的资源
node tools/downloadMissingResources.js output/raw/example.com_xxx
```

### 4. 外部链接检查工具

```bash
# 检查页面中的外部链接
node tools/checkExternalLinks.js output/raw/example.com_xxx/index.html
```

---

## ❓ 常见问题

### 1. 如何配置 API Key？

创建 `.env` 文件并添加：

```env
OPENAI_API_KEY=your_api_key_here
```

系统支持任何兼容 OpenAI API 的服务（OpenAI、Gemini、Dolphin AI等）。

### 2. 爬取失败怎么办？

**常见原因：**
- 网络连接问题
- 超时时间太短
- 网站有反爬虫机制

**解决方法：**
```bash
# 增加超时时间
node src/index.js crawl url https://example.com --timeout 120000

# 使用非无头模式（可以看到浏览器）
node src/index.js crawl url https://example.com --no-headless
```

### 3. 如何只爬取不清理？

使用 `crawl` 命令而不是 `clean` 命令：

```bash
node src/index.js crawl url https://example.com
```

这样不需要配置 API Key，也不会进行追踪代码清理。

### 4. 批量处理时某些URL失败怎么办？

批量处理会自动跳过失败的URL，继续处理后续任务。最后会生成报告显示成功和失败的数量。

### 5. 如何查看详细日志？

系统会自动输出详细日志到控制台。如果需要更详细的调试信息，可以修改 `src/utils/logger.js` 中的日志级别。

### 6. 输出的页面可以直接使用吗？

是的！输出的页面是完全独立的，包含所有资源，可以直接：
- 在浏览器中打开
- 部署到Web服务器
- 分发给其他人使用

### 7. 如何自定义追踪代码规则？

编辑 `config/rules.json` 文件，添加自定义规则：

```json
{
  "name": "Custom Tracker",
  "type": "custom",
  "patterns": ["tracker.example.com", "customTrack("],
  "action": "remove",
  "priority": 1
}
```

---

## 📊 性能指标

- **爬取速度**: 平均 10-30 秒/页面（取决于页面复杂度）
- **资源下载**: 支持并发下载，最大并发数可配置
- **内存占用**: 约 200-500 MB（取决于页面大小）
- **支持的页面大小**: 无限制（已测试 10MB+ 的页面）

---

## 🤝 贡献指南

欢迎提交 Issue 和 Pull Request！

---

## 📄 许可证

MIT License

---

## 📞 联系方式

如有问题或建议，请提交 Issue。

---

## 🎉 致谢

本项目使用了以下优秀的开源项目：

- [Playwright](https://playwright.dev/) - 浏览器自动化
- [Cheerio](https://cheerio.js.org/) - HTML解析
- [OpenAI](https://openai.com/) - AI分析
- [Commander.js](https://github.com/tj/commander.js) - CLI框架
- [Chalk](https://github.com/chalk/chalk) - 终端样式

---

<div align="center">

**Made with ❤️ by Web Crawler Team**

</div>
