# 订单链接替换功能 - 通用版本总结

## 🎯 核心优势

**无需配置，自动识别不同网站的购买按钮**

- ✅ 支持任意按钮文本（"Buy Now"、"Order"、"购买"、"立即下单" 等）
- ✅ 支持任意 class 名称
- ✅ 支持多种 HTML 结构
- ✅ 支持多种 JavaScript 跳转模式

## 🔍 识别策略

### HTML 按钮（3种策略）

| 策略 | 匹配条件 | 示例 |
|------|---------|------|
| **策略 1** | 带 `onClick` 事件的 `<a>` 标签 | `<a onClick="buy()">Buy Now</a>` |
| **策略 2** | 带 `cursor:pointer` 样式的 `<a>` 标签 | `<a style="cursor:pointer">Order</a>` |
| **策略 3** | 包裹 `<button>` 的 `<a>` 标签 | `<a><button>购买</button></a>` |

### JavaScript 跳转（3种策略）

| 策略 | 匹配模式 | 示例 |
|------|---------|------|
| **策略 1** | 直接字符串赋值 | `window.location.href = "https://..."` |
| **策略 2** | 变量赋值 | `window.location.href = orderUrl` |
| **策略 3** | 函数中的跳转 | `let M = () => { window.location.href = ... }` |

## 📝 使用示例

### 集成到爬虫工作流

```bash
# 使用默认联盟链接
node src/index.js --url https://example.com --replace-order-link

# 使用自定义联盟链接
node src/index.js --url https://example.com --replace-order-link --affiliate-url "https://your-link.com"
```

### 独立使用

```bash
# 处理已爬取的网页
node -e "import('./tools/replaceOrderLinks.js').then(m => m.processDirectory('output/raw/example.com_xxx'))"
```

## 🌍 多语言支持

| 语言 | 按钮文本示例 | 是否支持 |
|------|-------------|---------|
| 英文 | Buy Now, Order Now, Add to Cart | ✅ |
| 中文 | 购买, 立即下单, 加入购物车 | ✅ |
| 日文 | 今すぐ購入, 注文する | ✅ |
| 法文 | Acheter, Commander | ✅ |
| 德文 | Kaufen, Bestellen | ✅ |
| 其他 | 任意文本 | ✅ |

**原理：** 不依赖文本内容，而是通过 HTML 结构和 JavaScript 模式识别

## 🛡️ 安全性

- ✅ 只替换没有 `href` 的链接（不会误替换导航链接）
- ✅ 不会重复替换已处理的链接
- ✅ 保留原有的事件处理逻辑

## 📊 实际测试结果

### buyautotrend.com

```
✅ HTML 替换: 1 个按钮
✅ JS 替换: 1 处跳转代码
✅ 总计: 2 处替换
```

**按钮文本：** "Order Now"  
**原始跳转：** JavaScript 动态生成  
**替换后：** 统一联盟链接

## 🔧 技术实现

### 文件位置

- **核心逻辑：** `tools/replaceOrderLinks.js`
- **工作流集成：** `src/workflow/index.js`
- **CLI 入口：** `src/index.js`

### 关键函数

```javascript
// 处理整个目录
await processDirectory(dirPath, targetUrl);

// 只处理 HTML
await replaceOrderLinks(htmlPath, targetUrl);

// 只处理 JavaScript
await replaceOrderLinksInJS(jsPath, targetUrl);
```

## 💡 常见问题

### Q: 会不会替换错误的链接？
**A:** 不会。只替换符合特定模式的购买按钮，普通导航链接不受影响。

### Q: 如果按钮是其他语言怎么办？
**A:** 完全支持！工具不依赖按钮文本，而是识别 HTML 结构和 JavaScript 模式。

### Q: 可以自定义联盟链接吗？
**A:** 可以！使用 `--affiliate-url` 参数或修改 `TARGET_URL` 常量。

### Q: 如何验证替换成功？
**A:** 工具会输出详细日志，显示每个替换的位置和数量。

## 📈 版本对比

| 特性 | v1.0（旧版本） | v2.0（通用版本） |
|------|---------------|-----------------|
| 按钮文本 | 仅支持特定文本 | ✅ 支持任意文本 |
| Class 名称 | 仅支持 `orderNwbtn` | ✅ 支持任意 class |
| HTML 策略 | 1种 | ✅ 3种 |
| JS 策略 | 1种 | ✅ 3种 |
| 多语言 | ❌ | ✅ |
| 配置需求 | 需要修改代码 | ✅ 无需配置 |

## 🚀 快速开始

1. **爬取网页并替换链接：**
   ```bash
   node src/index.js --url https://example.com --replace-order-link
   ```

2. **查看结果：**
   ```bash
   # 检查生成的 HTML 文件
   cat output/raw/example.com_xxx/index.html | grep "simplehonestreview.com"
   ```

3. **自定义联盟链接：**
   ```bash
   node src/index.js --url https://example.com --replace-order-link --affiliate-url "https://your-link.com"
   ```

## 📚 完整文档

详细说明请参考：[ORDER_LINK_REPLACEMENT.md](./ORDER_LINK_REPLACEMENT.md)

## ✨ 总结

**通用版本的核心价值：**
- 🎯 **零配置**：无需关心按钮文本或 class 名称
- 🌍 **多语言**：支持任意语言的网站
- 🔍 **智能识别**：6种策略覆盖绝大多数场景
- 🛡️ **安全可靠**：不会误替换其他链接
- 🚀 **易于使用**：一个参数即可启用

**适用场景：**
- ✅ 电商网站的产品页面
- ✅ 评测网站的购买链接
- ✅ 联盟营销的链接替换
- ✅ 任何需要统一跳转链接的场景
