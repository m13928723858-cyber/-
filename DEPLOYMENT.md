# 项目移交部署文档（macOS）

<div align="center">

**Web Crawler & Tracker Remover - macOS 部署指南**

本文档提供在 macOS 系统上部署和运行本项目的完整指南

</div>

---

## 📋 目录

- [系统要求](#系统要求)
- [部署前准备](#部署前准备)
- [详细部署步骤](#详细部署步骤)
- [配置说明](#配置说明)
- [功能测试](#功能测试)
- [常见问题排查](#常见问题排查)
- [日常使用指南](#日常使用指南)
- [维护建议](#维护建议)

---

## 系统要求

### 硬件要求
- **处理器**: Intel 或 Apple Silicon (M1/M2/M3)
- **内存**: 至少 4GB RAM（推荐 8GB+）
- **硬盘**: 至少 2GB 可用空间（不包括输出文件）

### 软件要求
- **操作系统**: macOS 10.15 (Catalina) 或更高版本
- **Node.js**: 18.0.0 或更高版本
- **npm**: 9.0.0 或更高版本（通常随 Node.js 安装）

### 网络要求
- 稳定的互联网连接
- 能够访问目标网站
- 能够访问 AI API 服务（如需使用清理功能）

---

## 部署前准备

### 1. 检查系统版本

打开终端（Terminal），执行以下命令：

```bash
# 查看 macOS 版本
sw_vers

# 应该看到类似输出：
# ProductName:    macOS
# ProductVersion: 14.0
# BuildVersion:   23A344
```

### 2. 安装 Homebrew（如果尚未安装）

Homebrew 是 macOS 的包管理器，用于安装 Node.js。

```bash
# 安装 Homebrew
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 验证安装
brew --version
```

**注意**: 如果你使用的是 Apple Silicon (M1/M2/M3)，安装完成后需要执行：

```bash
# 添加 Homebrew 到 PATH（Apple Silicon）
echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> ~/.zprofile
eval "$(/opt/homebrew/bin/brew shellenv)"
```

### 3. 安装 Node.js

```bash
# 使用 Homebrew 安装 Node.js
brew install node@18

# 验证安装
node --version  # 应该显示 v18.x.x 或更高
npm --version   # 应该显示 9.x.x 或更高
```

**替代方案**: 也可以从 [Node.js 官网](https://nodejs.org/) 下载 macOS 安装包。

---

## 详细部署步骤

### 步骤 1: 获取项目文件

```bash
# 方法 1: 如果项目在 GitHub 上
git clone <repository-url>
cd web-crawler-tracker-remover

# 方法 2: 如果是压缩包
# 1. 解压项目文件到目标目录
# 2. 在终端中进入项目目录
cd /path/to/web-crawler-tracker-remover
```

### 步骤 2: 安装项目依赖

```bash
# 确保在项目根目录下
pwd  # 应该显示项目路径

# 安装所有依赖包
npm install

# 这个过程可能需要 2-5 分钟，取决于网络速度
```

**预期输出**:
```
added 234 packages, and audited 235 packages in 2m
found 0 vulnerabilities
```

### 步骤 3: 安装 Playwright 浏览器

Playwright 需要下载 Chromium 浏览器：

```bash
# 安装 Chromium 浏览器
npx playwright install chromium

# 如果需要安装所有浏览器（可选）
npx playwright install
```

**预期输出**:
```
Downloading Chromium 119.0.6045.9 (playwright build v1091)
...
✔ Chromium 119.0.6045.9 downloaded to /Users/username/Library/Caches/ms-playwright/chromium-1091
```

### 步骤 4: 配置环境变量

```bash
# 创建 .env 文件
touch .env

# 使用文本编辑器打开（选择其一）
nano .env
# 或
open -e .env
# 或
code .env  # 如果安装了 VS Code
```

**在 .env 文件中添加以下内容**:

```env
# ============================================
# AI API 配置
# ============================================
# 必填：AI API 密钥（用于追踪代码清理功能）
OPENAI_API_KEY=your_api_key_here

# 可选：AI 模型名称
OPENAI_MODEL=gemini-3-flash-preview

# 可选：API 基础 URL（如果使用第三方服务）
OPENAI_BASE_URL=https://dolphin-chat.ihippogame.com/api/v1

# ============================================
# 输出目录配置
# ============================================
OUTPUT_DIR=./output
RAW_DIR=./output/raw
CLEANED_DIR=./output/cleaned

# ============================================
# 爬虫配置
# ============================================
# 是否使用无头模式（true=后台运行，false=显示浏览器）
HEADLESS=true

# 超时时间（毫秒）
TIMEOUT=60000

# 最大并发下载数
MAX_CONCURRENT=3
```

**保存文件**:
- 如果使用 nano: 按 `Ctrl+O` 保存，`Ctrl+X` 退出
- 如果使用其他编辑器: 直接保存并关闭

### 步骤 5: 创建必要的目录

```bash
# 创建输出目录
mkdir -p output/raw
mkdir -p output/cleaned

# 验证目录结构
ls -la output/
```

### 步骤 6: 验证安装

```bash
# 检查项目是否正确安装
npm run start -- --help

# 应该看到帮助信息
```

---

## 配置说明

### API Key 获取

#### 选项 1: OpenAI API
1. 访问 [OpenAI Platform](https://platform.openai.com/)
2. 注册/登录账号
3. 进入 API Keys 页面
4. 创建新的 API Key
5. 复制 Key 到 `.env` 文件

#### 选项 2: Gemini API
1. 访问 [Google AI Studio](https://makersuite.google.com/)
2. 获取 API Key
3. 在 `.env` 中配置：
```env
OPENAI_API_KEY=your_gemini_api_key
OPENAI_MODEL=gemini-pro
OPENAI_BASE_URL=https://generativelanguage.googleapis.com/v1beta
```

#### 选项 3: 第三方兼容服务
如果使用 Dolphin AI 或其他兼容 OpenAI API 的服务：
```env
OPENAI_API_KEY=your_service_api_key
OPENAI_MODEL=gemini-3-flash-preview
OPENAI_BASE_URL=https://your-service-url.com/api/v1
```

### 目录权限设置

确保项目目录有正确的权限：

```bash
# 给予执行权限
chmod +x src/index.js

# 如果遇到权限问题，可以修改整个项目目录
chmod -R 755 .
```

---

## 功能测试

### 测试 1: 基本爬取功能（无需 API Key）

```bash
# 测试爬取一个简单的网页
node src/index.js crawl -u https://example.com

# 预期结果：
# ✓ 爬取成功！
# 保存位置: output/raw/example.com_xxx/index.html
# 资源数量: XX
# 已保存资源: XX
```

**验证输出**:
```bash
# 查看生成的文件
ls -la output/raw/

# 打开生成的 HTML 文件
open output/raw/example.com_*/index.html
```

### 测试 2: 追踪代码清理功能（需要 API Key）

```bash
# 测试清理功能
node src/index.js clean -u https://example.com

# 预期结果：
# ✓ 清理成功！
# 原始页面: output/raw/example.com_xxx
# 清理后页面: output/cleaned/example.com_xxx
# 总脚本数: XX
# 追踪脚本: XX
# 已删除: XX
```

**验证输出**:
```bash
# 查看清理报告
cat output/cleaned/example.com_*/cleaning_report.json

# 打开清理后的页面
open output/cleaned/example.com_*/index.html
```

### 测试 3: 批量处理功能

```bash
# 创建测试 URL 列表
cat > test_urls.txt << EOF
https://example.com
https://example.org
EOF

# 批量爬取
node src/index.js batch -f test_urls.txt --mode crawl --delay 2000

# 预期结果：
# === 批量处理完成 ===
# 总数: 2
# 成功: 2
# 失败: 0
```

### 测试 4: UI 修复工具

```bash
# 测试 UI 修复工具
node tools/fixUIComponents.js output/raw/example.com_*/index.html

# 预期结果：
# ✓ UI组件修复完成
```

---

## 常见问题排查

### 问题 1: 命令找不到 (command not found)

**症状**:
```bash
node: command not found
```

**解决方案**:
```bash
# 检查 Node.js 是否正确安装
which node

# 如果没有输出，重新安装 Node.js
brew install node@18

# 添加到 PATH（如果需要）
echo 'export PATH="/usr/local/opt/node@18/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

### 问题 2: 权限被拒绝 (Permission denied)

**症状**:
```bash
Error: EACCES: permission denied
```

**解决方案**:
```bash
# 修复 npm 权限
sudo chown -R $(whoami) ~/.npm
sudo chown -R $(whoami) /usr/local/lib/node_modules

# 或者使用 nvm 管理 Node.js（推荐）
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
nvm install 18
nvm use 18
```

### 问题 3: Playwright 浏览器下载失败

**症状**:
```bash
Error: Failed to download Chromium
```

**解决方案**:
```bash
# 方法 1: 使用代理（如果在中国大陆）
export PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright/
npx playwright install chromium

# 方法 2: 手动下载
npx playwright install --with-deps chromium

# 方法 3: 清除缓存重试
rm -rf ~/Library/Caches/ms-playwright
npx playwright install chromium
```

### 问题 4: API Key 无效

**症状**:
```bash
Error: Invalid API key
```

**解决方案**:
```bash
# 1. 检查 .env 文件是否存在
ls -la .env

# 2. 检查 API Key 是否正确（不要有多余空格）
cat .env | grep OPENAI_API_KEY

# 3. 确保 .env 文件格式正确（Unix 格式）
dos2unix .env  # 如果安装了 dos2unix

# 4. 重新加载环境变量
source .env
```

### 问题 5: 爬取超时

**症状**:
```bash
Error: Timeout exceeded
```

**解决方案**:
```bash
# 增加超时时间
node src/index.js crawl -u https://example.com --timeout 120000

# 或修改 .env 文件
echo "TIMEOUT=120000" >> .env
```

### 问题 6: 输出文件无法打开

**症状**:
生成的 HTML 文件在浏览器中显示不正常

**解决方案**:
```bash
# 检查文件完整性
ls -lh output/raw/*/index.html

# 检查资源文件是否下载完整
ls -la output/raw/*/resources/

# 使用本地服务器打开（推荐）
cd output/raw/example.com_xxx
python3 -m http.server 8000
# 然后在浏览器访问: http://localhost:8000
```

### 问题 7: Apple Silicon (M1/M2/M3) 兼容性问题

**症状**:
某些依赖包安装失败

**解决方案**:
```bash
# 使用 Rosetta 2 运行（如果需要）
arch -x86_64 npm install

# 或者确保使用 ARM 版本的 Node.js
brew install node@18
```

---

## 日常使用指南

### 快速命令参考

```bash
# ============================================
# 基本操作
# ============================================

# 1. 爬取单个网页
node src/index.js crawl -u <URL>

# 2. 爬取并清理追踪代码
node src/index.js clean -u <URL>

# 3. 批量处理
node src/index.js batch -f urls.txt --mode crawl

# ============================================
# 高级选项
# ============================================

# 显示浏览器窗口（调试用）
node src/index.js crawl -u <URL> --no-headless

# 增加超时时间
node src/index.js crawl -u <URL> --timeout 120000

# 批量处理时设置延迟
node src/index.js batch -f urls.txt --delay 5000

# ============================================
# 工具脚本
# ============================================

# 修复 UI 组件
node tools/fixUIComponents.js output/raw/<directory>

# 替换订单链接
node tools/replaceOrderLinks.js output/raw/<directory>

# 下载缺失资源
node tools/downloadMissingResources.js output/raw/<directory>

# 检查外部链接
node tools/checkExternalLinks.js output/raw/<directory>/index.html
```

### 创建快捷命令（可选）

为了方便使用，可以创建别名：

```bash
# 编辑 shell 配置文件
nano ~/.zshrc  # macOS Catalina 及以后使用 zsh
# 或
nano ~/.bash_profile  # 旧版本 macOS 使用 bash

# 添加以下别名
alias webcrawl='node /path/to/project/src/index.js crawl -u'
alias webclean='node /path/to/project/src/index.js clean -u'
alias webbatch='node /path/to/project/src/index.js batch -f'

# 保存并重新加载
source ~/.zshrc
# 或
source ~/.bash_profile

# 现在可以使用简短命令
webcrawl https://example.com
webclean https://example.com
```

### 使用 npm scripts

项目已配置了 npm scripts，可以更方便地使用：

```bash
# 使用 npm scripts
npm run crawl -- -u https://example.com
npm run clean -- -u https://example.com

# 注意: -- 后面是传递给脚本的参数
```

---

## 维护建议

### 定期更新

```bash
# 更新项目依赖
npm update

# 检查过时的包
npm outdated

# 更新 Playwright 浏览器
npx playwright install chromium
```

### 清理输出目录

```bash
# 清理所有输出文件
rm -rf output/raw/*
rm -rf output/cleaned/*

# 只清理旧文件（7天前）
find output/raw -type d -mtime +7 -exec rm -rf {} +
find output/cleaned -type d -mtime +7 -exec rm -rf {} +
```

### 备份重要数据

```bash
# 备份配置文件
cp .env .env.backup

# 备份输出文件
tar -czf output_backup_$(date +%Y%m%d).tar.gz output/

# 恢复备份
tar -xzf output_backup_20240101.tar.gz
```

### 日志管理

```bash
# 将输出保存到日志文件
node src/index.js crawl -u https://example.com > logs/crawl_$(date +%Y%m%d_%H%M%S).log 2>&1

# 查看最近的日志
tail -f logs/crawl_*.log

# 清理旧日志（30天前）
find logs -name "*.log" -mtime +30 -delete
```

### 性能优化

```bash
# 如果处理大量页面，可以调整并发数
echo "MAX_CONCURRENT=5" >> .env

# 如果内存不足，减少并发数
echo "MAX_CONCURRENT=1" >> .env

# 监控系统资源
top -pid $(pgrep -f "node src/index.js")
```

---

## 故障排除清单

在遇到问题时，按以下顺序检查：

### ✅ 基础检查

- [ ] Node.js 版本是否 >= 18.0.0
- [ ] npm 依赖是否完整安装
- [ ] Playwright 浏览器是否已安装
- [ ] .env 文件是否存在且配置正确
- [ ] 输出目录是否有写入权限

### ✅ 网络检查

- [ ] 互联网连接是否正常
- [ ] 目标网站是否可访问
- [ ] API 服务是否可访问（如使用清理功能）
- [ ] 防火墙是否阻止连接

### ✅ 配置检查

- [ ] API Key 是否有效
- [ ] 超时时间是否足够
- [ ] 输出目录路径是否正确
- [ ] 环境变量是否正确加载

### ✅ 文件检查

- [ ] 项目文件是否完整
- [ ] 配置文件是否存在
- [ ] 输出文件是否正确生成
- [ ] 资源文件是否完整下载

---

## 技术支持

### 获取帮助

```bash
# 查看命令帮助
node src/index.js --help
node src/index.js crawl --help
node src/index.js clean --help
node src/index.js batch --help
```

### 调试模式

```bash
# 启用详细日志
DEBUG=* node src/index.js crawl -u https://example.com

# 使用非无头模式查看浏览器行为
node src/index.js crawl -u https://example.com --no-headless
```

### 系统信息收集

如果需要报告问题，请收集以下信息：

```bash
# 创建系统信息报告
cat > system_info.txt << EOF
=== 系统信息 ===
macOS 版本: $(sw_vers -productVersion)
Node.js 版本: $(node --version)
npm 版本: $(npm --version)
项目路径: $(pwd)

=== 依赖版本 ===
$(npm list --depth=0)

=== 环境变量 ===
$(cat .env | grep -v "API_KEY")
EOF

cat system_info.txt
```

---

## 安全建议

### 保护 API Key

```bash
# 确保 .env 文件不被提交到 Git
echo ".env" >> .gitignore

# 设置文件权限（只有所有者可读写）
chmod 600 .env

# 定期轮换 API Key
# 在 API 提供商的控制台中定期更新密钥
```

### 安全的文件传输

```bash
# 如果需要传输项目到其他机器
# 方法 1: 使用 rsync（不包含敏感文件）
rsync -av --exclude='.env' --exclude='node_modules' --exclude='output' \
  /path/to/project/ user@remote:/path/to/destination/

# 方法 2: 创建压缩包（不包含敏感文件）
tar -czf project.tar.gz \
  --exclude='.env' \
  --exclude='node_modules' \
  --exclude='output' \
  .
```

---

## 附录

### A. 完整的环境变量列表

| 变量名 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `OPENAI_API_KEY` | String | - | AI API 密钥（必填，用于清理功能） |
| `OPENAI_MODEL` | String | `gemini-3-flash-preview` | AI 模型名称 |
| `OPENAI_BASE_URL` | String | `https://dolphin-chat...` | API 基础 URL |
| `OUTPUT_DIR` | String | `./output` | 输出根目录 |
| `RAW_DIR` | String | `./output/raw` | 原始页面目录 |
| `CLEANED_DIR` | String | `./output/cleaned` | 清理后页面目录 |
| `HEADLESS` | Boolean | `true` | 是否使用无头模式 |
| `TIMEOUT` | Number | `60000` | 超时时间（毫秒） |
| `MAX_CONCURRENT` | Number | `3` | 最大并发下载数 |

### B. 常用命令速查表

| 操作 | 命令 |
|------|------|
| 安装依赖 | `npm install` |
| 安装浏览器 | `npx playwright install chromium` |
| 爬取网页 | `node src/index.js crawl -u <URL>` |
| 清理追踪代码 | `node src/index.js clean -u <URL>` |
| 批量处理 | `node src/index.js batch -f urls.txt` |
| 修复 UI | `node tools/fixUIComponents.js <path>` |
| 查看帮助 | `node src/index.js --help` |
| 更新依赖 | `npm update` |
| 清理输出 | `rm -rf output/*` |

### C. 目录结构说明

```
项目根目录/
├── config/              # 配置文件（追踪规则等）
├── docs/                # 文档
├── src/                 # 源代码
│   ├── analyzer/       # 分析模块
│   ├── cleaner/        # 清理模块
│   ├── crawler/        # 爬虫模块
│   ├── utils/          # 工具模块
│   └── workflow/       # 工作流模块
├── tools/               # 工具脚本
├── output/              # 输出目录（自动创建）
│   ├── raw/            # 原始页面
│   └── cleaned/        # 清理后页面
├── .env                 # 环境变量（需手动创建）
├── package.json         # 项目配置
└── README.md            # 项目文档
```

### D. macOS 特定注意事项

1. **Apple Silicon (M1/M2/M3) 用户**:
   - 确保使用 ARM 版本的 Node.js
   - 某些依赖可能需要 Rosetta 2

2. **文件路径**:
   - macOS 使用 `/` 作为路径分隔符
   - 路径区分大小写

3. **权限管理**:
   - 可能需要授予终端完全磁盘访问权限
   - 系统偏好设置 > 安全性与隐私 > 隐私 > 完全磁盘访问权限

4. **防火墙**:
   - 首次运行可能提示允许网络访问
   - 点击"允许"即可

---

## 快速开始检查清单

部署完成后，请按此清单验证：

- [ ] Node.js 已安装且版本正确
- [ ] 项目依赖已完整安装
- [ ] Playwright 浏览器已安装
- [ ] .env 文件已创建并配置
- [ ] 输出目录已创建
- [ ] 基本爬取功能测试通过
- [ ] 清理功能测试通过（如需使用）
- [ ] 批量处理功能测试通过
- [ ] 工具脚本可正常运行

---

## 联系与支持

如果在部署过程中遇到问题：

1. 查看本文档的"常见问题排查"部分
2. 查看项目的 README.md 文档
3. 查看 docs/ 目录下的详细文档
4. 收集系统信息并联系技术支持

---

<div align="center">

**祝部署顺利！**

如有任何问题，请随时联系。

---

*最后更新: 2024年*

</div>
