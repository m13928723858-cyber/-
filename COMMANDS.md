# 命令参考手册

> 所有可用命令的完整参考

---

## 📋 命令格式说明

### 两种使用方式

#### 方式 1: 直接使用 Node.js（推荐）

```bash
node src/index.js <command> [options]
```

#### 方式 2: 使用 npm scripts

```bash
npm run <command> -- [options]
```

**注意**: 使用 npm scripts 时，`--` 后面是传递给脚本的参数。

---

## 🚀 基本命令

### 1. 爬取网页（crawl）

爬取网页并保存所有资源，不清理追踪代码。

#### 基本用法

```bash
# 方式 1: 直接使用
node src/index.js crawl -u "https://example.com"

# 方式 2: 使用 npm script
npm run crawl -- -u "https://example.com"
```

#### 完整选项
p
```bash
node src/index.js crawl \
  -u "https://example.com" \
  --headless \
  --timeout 60000 \
  --replace-order-link "https://your-affiliate-link.com"
```

#### 参数说明

| 参数 | 简写 | 必填 | 说明 | 默认值 |
|------|------|------|------|--------|
| `--url` | `-u` | ✅ | 目标网页URL | - |
| `--headless` | - | ❌ | 使用无头模式 | `true` |
| `--timeout` | - | ❌ | 超时时间（毫秒） | `30000` |
| `--replace-order-link` | - | ❌ | 替换订单链接为指定URL | - |

#### 示例

```bash
# 爬取单个网页
node src/index.js crawl -u "https://example.com"

# 显示浏览器窗口（调试用）
node src/index.js crawl -u "https://example.com" --no-headless

# 增加超时时间
node src/index.js crawl -u "https://example.com" --timeout 120000

# 爬取并替换订单链接
node src/index.js crawl -u "https://shop.example.com" --replace-order-link "https://affiliate.link.com"

# 使用 npm script
npm run crawl -- -u "https://example.com"
npm run crawl -- -u "https://example.com" --timeout 120000
```

---

### 2. 清理追踪代码（clean）

爬取网页并使用 AI 清理追踪代码。

#### 基本用法

```bash
# 方式 1: 直接使用
node src/index.js clean -u "https://example.com"

# 方式 2: 使用 npm script
npm run clean -- -u "https://example.com"
```

#### 完整选项

```bash
node src/index.js clean \
  -u "https://example.com" \
  --headless \
  --timeout 60000
```

#### 参数说明

| 参数 | 简写 | 必填 | 说明 | 默认值 |
|------|------|------|------|--------|
| `--url` | `-u` | ✅ | 目标网页URL | - |
| `--headless` | - | ❌ | 使用无头模式 | `true` |
| `--timeout` | - | ❌ | 超时时间（毫秒） | `30000` |

#### 前置要求

- ✅ 必须配置 `OPENAI_API_KEY` 环境变量
- ✅ 确保 `.env` 文件存在且配置正确

#### 示例

```bash
# 清理单个网页
node src/index.js clean -u "https://example.com"

# 显示浏览器窗口
node src/index.js clean -u "https://example.com" --no-headless

# 增加超时时间
node src/index.js clean -u "https://example.com" --timeout 120000

# 使用 npm script
npm run clean -- -u "https://example.com"
npm run clean -- -u "https://example.com" --timeout 120000
```

---

### 3. 批量处理（batch）

批量处理多个 URL。

#### 基本用法

```bash
# 批量爬取
node src/index.js batch -f urls.txt --mode crawl

# 批量清理
node src/index.js batch -f urls.txt --mode clean
```

#### 完整选项

```bash
node src/index.js batch \
  -f urls.txt \
  --mode crawl \
  --headless \
  --timeout 60000 \
  --delay 3000
```

#### 参数说明

| 参数 | 简写 | 必填 | 说明 | 默认值 |
|------|------|------|------|--------|
| `--file` | `-f` | ✅ | URL列表文件路径 | - |
| `--mode` | - | ❌ | 处理模式：`crawl` 或 `clean` | `clean` |
| `--headless` | - | ❌ | 使用无头模式 | `true` |
| `--timeout` | - | ❌ | 超时时间（毫秒） | `30000` |
| `--delay` | - | ❌ | 每个URL之间的延迟（毫秒） | `2000` |

#### URL 列表文件格式

```txt
# urls.txt
# 每行一个URL，以 # 开头的行为注释

https://example1.com
https://example2.com
https://example3.com
```

#### 示例

```bash
# 批量爬取
node src/index.js batch -f urls.txt --mode crawl

# 批量清理
node src/index.js batch -f urls.txt --mode clean

# 设置延迟时间（避免被封禁）
node src/index.js batch -f urls.txt --mode crawl --delay 5000

# 增加超时时间
node src/index.js batch -f urls.txt --mode crawl --timeout 120000

# 组合使用
node src/index.js batch \
  -f urls.txt \
  --mode crawl \
  --delay 5000 \
  --timeout 120000
```

---

### 4. 查看帮助（help）

查看命令帮助信息。

```bash
# 查看所有命令
node src/index.js --help

# 查看 crawl 命令帮助
node src/index.js crawl --help

# 查看 clean 命令帮助
node src/index.js clean --help

# 查看 batch 命令帮助
node src/index.js batch --help

# 查看版本
node src/index.js --version
```

---

## 🛠️ 工具脚本命令

### 1. 修复 UI 组件

```bash
# 修复单个文件
node tools/fixUIComponents.js output/raw/example.com_xxx/index.html

# 修复整个目录
node tools/fixUIComponents.js output/raw

# 修复特定网站目录
node tools/fixUIComponents.js output/raw/example.com_xxx
```

### 2. 替换订单链接

```bash
# 使用默认联盟链接
node tools/replaceOrderLinks.js output/raw/example.com_xxx

# 使用自定义联盟链接
node tools/replaceOrderLinks.js output/raw/example.com_xxx "https://your-affiliate-link.com"
```

### 3. 下载缺失资源

```bash
# 下载缺失的资源
node tools/downloadMissingResources.js output/raw/example.com_xxx
```

### 4. 检查外部链接

```bash
# 检查页面中的外部链接
node tools/checkExternalLinks.js output/raw/example.com_xxx/index.html
```

### 5. 修复内部导航

```bash
# 修复页面内锚点跳转
node tools/fixInternalNavigation.js output/raw/example.com_xxx/index.html
```

### 6. 修复哈希资源

```bash
# 修复哈希命名的资源文件
node tools/fixHashedResources.js output/raw/example.com_xxx
```

---

## 📝 常用命令组合

### 场景 1: 快速爬取测试

```bash
# 爬取单个页面，显示浏览器窗口
node src/index.js crawl -u "https://example.com" --no-headless
```

### 场景 2: 生产环境爬取

```bash
# 爬取页面，增加超时时间，后台运行
node src/index.js crawl -u "https://example.com" --timeout 120000 --headless
```

### 场景 3: 爬取并替换链接

```bash
# 爬取页面并替换订单链接
node src/index.js crawl \
  -u "https://shop.example.com" \
  --replace-order-link "https://affiliate.link.com" \
  --timeout 60000
```

### 场景 4: 批量爬取多个网站

```bash
# 创建 URL 列表
cat > urls.txt << EOF
https://example1.com
https://example2.com
https://example3.com
EOF

# 批量爬取，设置延迟
node src/index.js batch -f urls.txt --mode crawl --delay 5000
```

### 场景 5: 清理追踪代码

```bash
# 爬取并清理追踪代码
node src/index.js clean -u "https://example.com" --timeout 120000

# 查看清理报告
cat output/cleaned/example.com_*/cleaning_report.json
```

### 场景 6: 完整工作流

```bash
# 1. 爬取页面
node src/index.js crawl -u "https://example.com"

# 2. 修复 UI 组件
node tools/fixUIComponents.js output/raw/example.com_*

# 3. 替换订单链接
node tools/replaceOrderLinks.js output/raw/example.com_* "https://affiliate.link.com"

# 4. 查看结果
open output/raw/example.com_*/index.html
```

---

## 🔍 调试命令

### 显示浏览器窗口

```bash
# 爬取时显示浏览器
node src/index.js crawl -u "https://example.com" --no-headless

# 清理时显示浏览器
node src/index.js clean -u "https://example.com" --no-headless
```

### 增加超时时间

```bash
# 设置 2 分钟超时
node src/index.js crawl -u "https://example.com" --timeout 120000

# 设置 5 分钟超时
node src/index.js crawl -u "https://example.com" --timeout 300000
```

### 查看详细日志

```bash
# 启用调试模式
DEBUG=* node src/index.js crawl -u "https://example.com"

# 保存日志到文件
node src/index.js crawl -u "https://example.com" > crawl.log 2>&1
```

---

## 💡 快捷命令（可选）

### 创建别名

在 `~/.zshrc` 或 `~/.bash_profile` 中添加：

```bash
# 进入项目目录
alias cdweb='cd /path/to/web-crawler-tracker-remover'

# 爬取命令
alias webcrawl='node /path/to/project/src/index.js crawl -u'

# 清理命令
alias webclean='node /path/to/project/src/index.js clean -u'

# 批量处理
alias webbatch='node /path/to/project/src/index.js batch -f'

# 查看输出
alias webout='cd /path/to/project/output && ls -la'

# 打开最新的爬取结果
alias webopen='open $(ls -t /path/to/project/output/raw/*/index.html | head -1)'
```

重新加载配置：

```bash
source ~/.zshrc
# 或
source ~/.bash_profile
```

使用别名：

```bash
# 爬取网页
webcrawl "https://example.com"

# 清理追踪代码
webclean "https://example.com"

# 批量处理
webbatch urls.txt

# 查看输出目录
webout

# 打开最新结果
webopen
```

---

## 📊 输出说明

### 爬取成功输出

```
✓ 爬取成功！
保存位置: output/raw/example.com_abc123/index.html
资源数量: 45
已保存资源: 45
订单链接替换: 3 个 -> https://affiliate.link.com
外部链接替换: 5 个 -> https://simplehonestreview.com/cf/click/1
动态链接处理: 2 个添加 href
```

### 清理成功输出

```
✓ 清理成功！
原始页面: output/raw/example.com_abc123
清理后页面: output/cleaned/example.com_abc123
总脚本数: 15
追踪脚本: 5
已删除: 5
外部链接替换: 3 个
动态链接处理: 2 个添加 href

检测到的追踪服务:
  - Google Analytics: 2
  - Facebook Pixel: 1
  - Cloudflare Beacon: 1
```

### 批量处理输出

```
=== 批量处理完成 ===
总数: 10
成功: 9
失败: 1

报告已保存: output/batch_report_1234567890.json
```

---

## ⚠️ 常见错误

### 错误 1: 缺少必填参数

```
error: required option '-u, --url <url>' not specified
```

**解决**: 添加 `-u` 参数指定 URL

```bash
node src/index.js crawl -u "https://example.com"
```

### 错误 2: API Key 未配置

```
✗ 错误: 未配置 OPENAI_API_KEY
请在 .env 文件中配置 OpenAI API 密钥
```

**解决**: 创建 `.env` 文件并配置 API Key

```bash
echo "OPENAI_API_KEY=your_api_key_here" > .env
```

### 错误 3: 超时

```
✗ 爬取失败: Timeout exceeded
```

**解决**: 增加超时时间

```bash
node src/index.js crawl -u "https://example.com" --timeout 120000
```

### 错误 4: URL 格式错误

```
✗ 爬取失败: Invalid URL
```

**解决**: 确保 URL 包含协议（http:// 或 https://）

```bash
# 错误
node src/index.js crawl -u "example.com"

# 正确
node src/index.js crawl -u "https://example.com"
```

---

## 📚 相关文档

- **完整文档**: `README.md`
- **部署指南**: `DEPLOYMENT.md`
- **快速开始**: `QUICKSTART.md`
- **移交清单**: `HANDOVER_CHECKLIST.md`

---

<div align="center">

**命令参考手册 v1.0.0**

</div>
