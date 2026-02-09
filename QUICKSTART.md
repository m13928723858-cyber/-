# 快速开始指南

> 5分钟快速部署和使用网页爬虫与JS追踪代码清理系统

---

## 📦 一键部署（macOS）

### 步骤 1: 安装 Node.js

```bash
# 安装 Homebrew（如果尚未安装）
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 安装 Node.js
brew install node@18

# 验证安装
node --version  # 应显示 v18.x.x 或更高
```

### 步骤 2: 安装项目依赖

```bash
# 进入项目目录
cd /path/to/web-crawler-tracker-remover

# 安装依赖
npm install

# 安装浏览器
npx playwright install chromium
```

### 步骤 3: 配置环境变量

```bash
# 创建配置文件
cat > .env << 'EOF'
OPENAI_API_KEY=your_api_key_here
OPENAI_MODEL=gemini-3-flash-preview
OPENAI_BASE_URL=https://dolphin-chat.ihippogame.com/api/v1
OUTPUT_DIR=./output
RAW_DIR=./output/raw
CLEANED_DIR=./output/cleaned
HEADLESS=true
TIMEOUT=60000
MAX_CONCURRENT=3
EOF

# 编辑配置文件，填入真实的 API Key
nano .env
```

### 步骤 4: 测试运行

```bash
# 测试爬取功能（无需 API Key）
node src/index.js crawl -u https://example.com

# 查看结果
open output/raw/example.com_*/index.html
```

---

## 🚀 常用命令

### 爬取网页（不清理追踪代码）

```bash
# 基本用法
node src/index.js crawl -u https://example.com

# 显示浏览器窗口（调试用）
node src/index.js crawl -u https://example.com --no-headless

# 增加超时时间
node src/index.js crawl -u https://example.com --timeout 120000
```

### 爬取并清理追踪代码

```bash
# 需要配置 OPENAI_API_KEY
node src/index.js clean -u https://example.com

# 查看清理报告
cat output/cleaned/example.com_*/cleaning_report.json
```

### 批量处理

```bash
# 创建 URL 列表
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

---

## 🛠️ 工具脚本

### 修复 UI 组件

```bash
# 修复单个页面
node tools/fixUIComponents.js output/raw/example.com_xxx/index.html

# 修复整个目录
node tools/fixUIComponents.js output/raw
```

### 替换订单链接

```bash
# 使用默认联盟链接
node tools/replaceOrderLinks.js output/raw/example.com_xxx

# 使用自定义联盟链接
node tools/replaceOrderLinks.js output/raw/example.com_xxx https://your-link.com
```

### 下载缺失资源

```bash
node tools/downloadMissingResources.js output/raw/example.com_xxx
```

---

## 📂 输出文件说明

### 目录结构

```
output/
├── raw/                          # 原始爬取的页面
│   └── example.com_xxx/
│       ├── index.html           # 主页面
│       ├── resources/           # 所有资源文件
│       │   ├── *.css           # 样式文件
│       │   ├── *.js            # JavaScript 文件
│       │   ├── *.jpg/png/svg   # 图片文件
│       │   └── *.woff/ttf      # 字体文件
│       └── page_data.json      # 页面元数据
└── cleaned/                      # 清理后的页面
    └── example.com_xxx/
        ├── index.html           # 清理后的页面
        ├── resources/           # 资源文件
        └── cleaning_report.json # 清理报告
```

### 查看结果

```bash
# 在浏览器中打开
open output/raw/example.com_*/index.html

# 使用本地服务器（推荐）
cd output/raw/example.com_xxx
python3 -m http.server 8000
# 访问: http://localhost:8000
```

---

## ⚡ 快捷命令（可选）

### 创建别名

```bash
# 编辑 shell 配置
nano ~/.zshrc

# 添加以下内容
alias webcrawl='node /path/to/project/src/index.js crawl -u'
alias webclean='node /path/to/project/src/index.js clean -u'
alias webbatch='node /path/to/project/src/index.js batch -f'

# 重新加载配置
source ~/.zshrc

# 现在可以使用简短命令
webcrawl https://example.com
webclean https://example.com
```

---

## 🔧 常见问题

### 问题 1: 命令找不到

```bash
# 检查 Node.js 是否安装
which node

# 如果没有输出，重新安装
brew install node@18
```

### 问题 2: Playwright 下载失败

```bash
# 使用镜像源（中国大陆用户）
export PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright/
npx playwright install chromium
```

### 问题 3: API Key 无效

```bash
# 检查 .env 文件
cat .env | grep OPENAI_API_KEY

# 确保没有多余空格，格式正确
OPENAI_API_KEY=sk-xxxxxxxxxxxxx
```

### 问题 4: 爬取超时

```bash
# 增加超时时间
node src/index.js crawl -u https://example.com --timeout 120000

# 或修改 .env 文件
echo "TIMEOUT=120000" >> .env
```

### 问题 5: 权限被拒绝

```bash
# 修复 npm 权限
sudo chown -R $(whoami) ~/.npm

# 修复项目目录权限
chmod -R 755 .
```

---

## 📚 更多文档

- **完整文档**: 查看 `README.md`
- **部署指南**: 查看 `DEPLOYMENT.md`
- **配置示例**: 查看 `env.example.txt`
- **功能文档**: 查看 `docs/` 目录

---

## 🎯 使用场景示例

### 场景 1: 爬取单个产品页面

```bash
# 爬取页面
node src/index.js crawl -u https://shop.example.com/product/123

# 查看结果
open output/raw/shop.example.com_*/index.html
```

### 场景 2: 批量爬取多个页面

```bash
# 创建 URL 列表
cat > products.txt << EOF
https://shop.example.com/product/1
https://shop.example.com/product/2
https://shop.example.com/product/3
EOF

# 批量爬取
node src/index.js batch -f products.txt --mode crawl --delay 2000
```

### 场景 3: 爬取并清理追踪代码

```bash
# 爬取并清理
node src/index.js clean -u https://example.com

# 查看清理报告
cat output/cleaned/example.com_*/cleaning_report.json | jq .

# 对比原始和清理后的页面
open output/raw/example.com_*/index.html
open output/cleaned/example.com_*/index.html
```

### 场景 4: 替换订单链接

```bash
# 爬取页面
node src/index.js crawl -u https://shop.example.com

# 替换订单链接
node tools/replaceOrderLinks.js output/raw/shop.example.com_* https://affiliate.link.com

# 查看结果
open output/raw/shop.example.com_*/index.html
```

---

## 💡 最佳实践

### 1. 测试新网站时

```bash
# 先使用非无头模式观察
node src/index.js crawl -u https://new-site.com --no-headless

# 如果成功，再使用无头模式
node src/index.js crawl -u https://new-site.com
```

### 2. 处理复杂页面时

```bash
# 增加超时时间
node src/index.js crawl -u https://complex-site.com --timeout 120000

# 或在 .env 中设置
TIMEOUT=120000
```

### 3. 批量处理时

```bash
# 设置合理的延迟，避免被封禁
node src/index.js batch -f urls.txt --delay 5000

# 分批处理，避免一次处理太多
split -l 10 urls.txt batch_
node src/index.js batch -f batch_aa --mode crawl
node src/index.js batch -f batch_ab --mode crawl
```

### 4. 定期清理输出目录

```bash
# 清理 7 天前的文件
find output/raw -type d -mtime +7 -exec rm -rf {} +
find output/cleaned -type d -mtime +7 -exec rm -rf {} +
```

---

## 📊 性能参考

| 页面类型 | 平均时间 | 资源数量 | 输出大小 |
|---------|---------|---------|---------|
| 简单页面 | 10-15秒 | 10-30个 | 1-5MB |
| 中等页面 | 20-30秒 | 30-100个 | 5-20MB |
| 复杂页面 | 30-60秒 | 100+个 | 20MB+ |

---

## 🔐 安全提醒

1. **保护 API Key**: 不要将 `.env` 文件提交到 Git
2. **定期更换**: 定期更换 API Key
3. **权限控制**: 设置 `.env` 文件权限为 600
4. **备份重要数据**: 定期备份配置和输出文件

```bash
# 设置 .env 文件权限
chmod 600 .env

# 备份配置
cp .env .env.backup

# 备份输出
tar -czf output_backup_$(date +%Y%m%d).tar.gz output/
```

---

## ✅ 部署检查清单

部署完成后，请确认：

- [ ] Node.js 已安装（v18+）
- [ ] 项目依赖已安装（npm install）
- [ ] Playwright 浏览器已安装
- [ ] .env 文件已创建并配置
- [ ] 输出目录已创建
- [ ] 基本爬取功能测试通过
- [ ] 清理功能测试通过（如需使用）
- [ ] 批量处理功能测试通过

---

## 📞 获取帮助

```bash
# 查看命令帮助
node src/index.js --help
node src/index.js crawl --help
node src/index.js clean --help
node src/index.js batch --help
```

---

<div align="center">

**准备就绪！开始使用吧 🎉**

</div>
