# 订单链接替换功能（通用版本）

## 概述

本功能用于将爬取的网页中的订单/购买按钮链接替换为统一的联盟链接（Affiliate Link）。

**🎯 通用设计**：无需关心按钮的具体文本（"Buy Now"、"Order"、"购买"等），自动识别所有购买按钮。

## 功能特点

- ✅ **智能识别**：自动识别不同网站的购买按钮，无需配置
- ✅ **多策略匹配**：HTML 3种策略 + JavaScript 3种策略
- ✅ 替换 HTML 中的订单按钮链接
- ✅ 替换 JavaScript 文件中的跳转逻辑
- ✅ 支持批量处理整个目录
- ✅ 集成到爬虫工作流中
- ✅ 可独立使用的命令行工具

## 工作原理

### HTML 按钮识别策略

工具使用 **3种策略** 自动识别购买按钮，无需依赖特定的 class 名称或按钮文本：

#### 策略 1：匹配带 `onClick` 事件的链接
识别所有使用 JavaScript 跳转的按钮（最常见）

**匹配示例：**
```html
<!-- 原始代码 -->
<a onClick="jumpToOrder()">Buy Now</a>
<a onClick="M()">Order</a>
<a onClick="checkout()">购买</a>

<!-- 替换后 -->
<a href="https://simplehonestreview.com/cf/click/1/" onClick="return false;">Buy Now</a>
<a href="https://simplehonestreview.com/cf/click/1/" onClick="return false;">Order</a>
<a href="https://simplehonestreview.com/cf/click/1/" onClick="return false;">购买</a>
```

#### 策略 2：匹配带 `cursor:pointer` 样式的链接
识别看起来像按钮的链接（有手型光标但没有 href）

**匹配示例：**
```html
<!-- 原始代码 -->
<a style="cursor:pointer" class="orderNwbtn">Order Now</a>

<!-- 替换后 -->
<a href="https://simplehonestreview.com/cf/click/1/" class="orderNwbtn">Order Now</a>
```

#### 策略 3：匹配包裹 `<button>` 的链接
识别外层是 `<a>` 内层是 `<button>` 的结构

**匹配示例：**
```html
<!-- 原始代码 -->
<a><button>立即购买</button></a>

<!-- 替换后 -->
<a href="https://simplehonestreview.com/cf/click/1/"><button>立即购买</button></a>
```

### JavaScript 跳转识别策略

工具使用 **3种策略** 识别和替换 JavaScript 中的跳转代码：

#### 策略 1：直接字符串赋值
```javascript
// 原始代码
window.location.href = "https://example.com/order";

// 替换后
window.location.href = "https://simplehonestreview.com/cf/click/1/";
```

#### 策略 2：变量赋值
```javascript
// 原始代码
let orderUrl = "https://example.com/order";
window.location.href = orderUrl;

// 替换后
window.location.href = "https://simplehonestreview.com/cf/click/1/";
```

#### 策略 3：函数模式
```javascript
// 原始代码
let M = () => {
  let url = getOrderUrl();
  window.location.href = url;
}

// 替换后
let M = () => {
  window.location.href = "https://simplehonestreview.com/cf/click/1/";
}
```

## 使用方法

### 方法 1：集成到爬虫工作流（推荐）

在爬取网页时自动替换订单链接：

```bash
# 基本用法
node src/index.js --url https://example.com --replace-order-link

# 指定自定义联盟链接
node src/index.js --url https://example.com --replace-order-link --affiliate-url "https://your-affiliate-link.com"

# 完整示例（包含其他选项）
node src/index.js \
  --url https://example.com \
  --replace-order-link \
  --affiliate-url "https://your-affiliate-link.com" \
  --max-depth 2 \
  --max-pages 50
```

**工作流程：**
1. 爬取网页
2. 下载资源文件
3. 替换 Next.js 脚本（如果有）
4. **替换订单链接** ← 新增步骤
5. 生成最终页面

### 方法 2：独立使用工具

对已爬取的网页进行链接替换：

```bash
# 处理单个网站目录
node -e "import('./tools/replaceOrderLinks.js').then(m => m.processDirectory('output/raw/example.com_xxx'))"

# 指定自定义联盟链接
node -e "import('./tools/replaceOrderLinks.js').then(m => m.processDirectory('output/raw/example.com_xxx', 'https://your-link.com'))"
```

### 方法 3：在代码中使用

```javascript
import { processDirectory, replaceOrderLinks, replaceOrderLinksInJS } from './tools/replaceOrderLinks.js';

// 处理整个目录
await processDirectory('output/raw/example.com_xxx', 'https://your-affiliate-link.com');

// 只处理 HTML 文件
await replaceOrderLinks('path/to/index.html', 'https://your-affiliate-link.com');

// 只处理 JS 文件
await replaceOrderLinksInJS('path/to/script.js', 'https://your-affiliate-link.com');
```

## 命令行参数

### `--replace-order-link`
启用订单链接替换功能

**类型：** 布尔值（flag）  
**默认值：** false  
**示例：**
```bash
node src/index.js --url https://example.com --replace-order-link
```

### `--affiliate-url <url>`
指定自定义的联盟链接

**类型：** 字符串  
**默认值：** `https://simplehonestreview.com/cf/click/1/`  
**示例：**
```bash
node src/index.js --url https://example.com --replace-order-link --affiliate-url "https://custom-link.com"
```

## 实际案例

### 案例 1：buyautotrend.com

**网站特点：**
- 使用 `onClick` 事件处理跳转
- 按钮文本：`Order Now`
- JavaScript 动态生成跳转链接

**处理结果：**
```
🔄 开始处理目录: output/raw/buyautotrend.com_xxx
📍 目标链接: https://simplehonestreview.com/cf/click/1/
📋 使用通用匹配策略，支持不同网站的按钮样式

处理文件: output/raw/buyautotrend.com_xxx/index.html
  🔗 替换 cursor:pointer 按钮
  ✅ 替换了 1 个按钮链接

处理 JS 文件: resources/c70b3879b0fe9453e367b88becbf5466.js
  🔗 替换变量赋值: window
  ✅ JS 文件已更新，共 1 处替换

✅ 完成！共替换 2 个链接
```

### 案例 2：不同语言的按钮

**中文网站：**
```html
<!-- 原始 -->
<a onClick="buy()">立即购买</a>
<a onClick="order()">马上下单</a>

<!-- 替换后 -->
<a href="https://simplehonestreview.com/cf/click/1/" onClick="return false;">立即购买</a>
<a href="https://simplehonestreview.com/cf/click/1/" onClick="return false;">马上下单</a>
```

**英文网站：**
```html
<!-- 原始 -->
<a onClick="checkout()">Buy Now</a>
<a onClick="purchase()">Add to Cart</a>

<!-- 替换后 -->
<a href="https://simplehonestreview.com/cf/click/1/" onClick="return false;">Buy Now</a>
<a href="https://simplehonestreview.com/cf/click/1/" onClick="return false;">Add to Cart</a>
```

**✅ 无需任何配置，自动识别所有按钮！**

## 技术细节

### 安全性

- ✅ 只替换没有 `href` 属性的链接（避免误替换导航链接）
- ✅ 保留原有的 `onClick` 事件（添加 `return false;` 防止冲突）
- ✅ 不会重复替换已处理的链接

### 兼容性

- ✅ 支持各种 HTML 结构
- ✅ 支持压缩和未压缩的 JavaScript
- ✅ 支持 ES6+ 语法
- ✅ 支持不同的编码格式

### 性能

- ✅ 使用正则表达式批量替换，速度快
- ✅ 只处理包含相关代码的文件，避免不必要的 I/O
- ✅ 异步处理，支持大量文件

## 常见问题

### Q1: 会不会误替换其他链接？

**A:** 不会。工具只替换符合以下条件的链接：
- 没有 `href` 属性的 `<a>` 标签
- 带有 `onClick` 事件或 `cursor:pointer` 样式
- JavaScript 中的 `window.location.href` 赋值

普通的导航链接（如 `<a href="./about">About</a>`）不会被替换。

### Q2: 如果按钮文本是其他语言怎么办？

**A:** 完全没问题！工具不依赖按钮文本，而是通过以下特征识别：
- HTML 结构（`<a>` 标签 + `onClick` 事件）
- CSS 样式（`cursor:pointer`）
- JavaScript 模式（`window.location.href`）

无论按钮文本是 "Buy Now"、"购买"、"Acheter" 还是其他任何语言，都能正确识别。

### Q3: 如果网站使用了不同的按钮实现方式？

**A:** 工具使用 **6种策略**（3种 HTML + 3种 JavaScript）覆盖了绝大多数情况：

**已支持：**
- ✅ `<a onClick="...">` 
- ✅ `<a style="cursor:pointer">`
- ✅ `<a><button>...</button></a>`
- ✅ `window.location.href = "..."`
- ✅ `window.location.href = variable`
- ✅ 函数中的跳转逻辑

**如果遇到特殊情况：**
可以在 `tools/replaceOrderLinks.js` 中添加新的匹配策略。

### Q4: 可以使用不同的联盟链接吗？

**A:** 可以！有两种方式：

**方式 1：命令行参数**
```bash
node src/index.js --url https://example.com --replace-order-link --affiliate-url "https://your-link.com"
```

**方式 2：修改默认值**
编辑 `tools/replaceOrderLinks.js`：
```javascript
const TARGET_URL = 'https://your-default-link.com/';
```

### Q5: 如何验证替换是否成功？

**A:** 工具会输出详细的日志：

```
处理文件: output/raw/example.com_xxx/index.html
  🔗 替换 onClick 按钮: <a onClick="buy()">Buy Now</a>...
  🔗 替换 cursor:pointer 按钮
  ✅ 替换了 2 个按钮链接

处理 JS 文件: resources/script.js
  🔗 替换直接赋值: https://example.com/order...
  ✅ JS 文件已更新，共 1 处替换

✅ 完成！共替换 3 个链接
```

你也可以手动检查生成的 HTML 文件，搜索你的联盟链接。

## 文件结构

```
网页爬取自动化/
├── tools/
│   └── replaceOrderLinks.js          # 核心替换逻辑（通用版本）
├── src/
│   ├── index.js                       # CLI 入口（支持 --replace-order-link）
│   └── workflow/
│       └── index.js                   # 工作流集成
└── docs/
    ├── ORDER_LINK_REPLACEMENT.md      # 本文档
    └── ORDER_LINK_REPLACEMENT_SUMMARY.md  # 功能总结
```

## 更新日志

### v2.0.0 - 通用版本（当前）
- ✅ **重大改进**：无需配置，自动识别不同网站的按钮
- ✅ 新增 3种 HTML 识别策略
- ✅ 新增 3种 JavaScript 识别策略
- ✅ 支持任意语言的按钮文本
- ✅ 更详细的日志输出

### v1.0.0 - 初始版本
- ✅ 基本的链接替换功能
- ✅ 支持特定 class 名称的按钮
- ✅ 集成到工作流

## 贡献

如果你发现某些网站的按钮无法被识别，欢迎：
1. 提供网站 URL 和按钮的 HTML 结构
2. 在 `tools/replaceOrderLinks.js` 中添加新的匹配策略
3. 提交 Pull Request

## 许可证

MIT
