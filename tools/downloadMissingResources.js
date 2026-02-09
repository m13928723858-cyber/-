import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs-extra';
import crypto from 'crypto';

/**
 * 手动下载 HTML 中引用但未被爬取的资源
 */
async function downloadMissingResources(htmlPath, baseUrl) {
  console.log(`\n分析文件: ${htmlPath}`);
  console.log(`基础URL: ${baseUrl}\n`);

  // 读取 HTML
  const html = await fs.readFile(htmlPath, 'utf-8');
  const pageDir = path.dirname(htmlPath);
  const resourcesDir = path.join(pageDir, 'resources');
  await fs.ensureDir(resourcesDir);

  // 提取所有资源引用
  const resources = new Set();
  
  // 匹配 href 和 src 属性
  const hrefSrcRegex = /(?:href|src)=["']([^"']+)["']/gi;
  let match;
  while ((match = hrefSrcRegex.exec(html)) !== null) {
    const url = match[1];
    // 只处理相对路径和绝对路径（不处理已经是本地路径的）
    if (url.startsWith('/') || url.startsWith('./') || url.startsWith('http')) {
      resources.add(url);
    }
  }

  // 匹配 self.__next_s.push() 中的路径
  const nextJsRegex = /self\.__next_s.*?\.push\(\["([^"]+)"/gi;
  while ((match = nextJsRegex.exec(html)) !== null) {
    resources.add(match[1]);
  }

  console.log(`找到 ${resources.size} 个资源引用\n`);

  // 启动浏览器
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();

  let downloadedCount = 0;
  let failedCount = 0;
  const urlMap = new Map();

  for (const resourceUrl of resources) {
    try {
      // 解析完整 URL
      let fullUrl;
      if (resourceUrl.startsWith('http')) {
        fullUrl = resourceUrl;
      } else if (resourceUrl.startsWith('/')) {
        const base = new URL(baseUrl);
        fullUrl = `${base.protocol}//${base.host}${resourceUrl}`;
      } else if (resourceUrl.startsWith('./')) {
        const base = new URL(baseUrl);
        const basePath = base.pathname.substring(0, base.pathname.lastIndexOf('/') + 1);
        fullUrl = `${base.protocol}//${base.host}${basePath}${resourceUrl.substring(2)}`;
      } else {
        continue;
      }

      // 检查是否已经下载
      const hash = crypto.createHash('md5').update(fullUrl).digest('hex');
      const ext = path.extname(new URL(fullUrl).pathname) || '.bin';
      const localFileName = `${hash}${ext}`;
      const localPath = path.join(resourcesDir, localFileName);

      if (await fs.pathExists(localPath)) {
        console.log(`⏭️  跳过（已存在）: ${resourceUrl}`);
        continue;
      }

      // 尝试下载
      console.log(`⬇️  下载: ${fullUrl}`);
      const response = await page.goto(fullUrl, { 
        waitUntil: 'domcontentloaded',
        timeout: 30000 
      });

      if (response && response.ok()) {
        const content = await response.body();
        await fs.writeFile(localPath, content);
        
        const relativePath = path.relative(pageDir, localPath).replace(/\\/g, '/');
        urlMap.set(resourceUrl, relativePath);
        
        downloadedCount++;
        console.log(`✅ 成功: ${localFileName} (${content.length} bytes)\n`);
      } else {
        failedCount++;
        console.log(`❌ 失败: HTTP ${response?.status() || 'N/A'}\n`);
      }
    } catch (error) {
      failedCount++;
      console.log(`❌ 错误: ${error.message}\n`);
    }
  }

  await browser.close();

  console.log(`\n=== 下载完成 ===`);
  console.log(`成功: ${downloadedCount}`);
  console.log(`失败: ${failedCount}`);
  console.log(`跳过: ${resources.size - downloadedCount - failedCount}`);

  // 更新 HTML 中的引用
  if (urlMap.size > 0) {
    console.log(`\n更新 HTML 中的资源引用...`);
    let updatedHtml = html;
    let replacedCount = 0;

    for (const [originalUrl, localPath] of urlMap.entries()) {
      const escapedUrl = originalUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`((?:href|src)=["'])${escapedUrl}(["'])`, 'gi');
      
      const before = updatedHtml;
      updatedHtml = updatedHtml.replace(regex, `$1${localPath}$2`);
      
      if (before !== updatedHtml) {
        replacedCount++;
        console.log(`  替换: ${originalUrl} -> ${localPath}`);
      }
    }

    if (replacedCount > 0) {
      await fs.writeFile(htmlPath, updatedHtml, 'utf-8');
      console.log(`\n✅ 已更新 ${replacedCount} 个资源引用`);
    }
  }
}

// 主函数
const htmlPath = process.argv[2];
const baseUrl = process.argv[3];

if (!htmlPath || !baseUrl) {
  console.error('用法: node downloadMissingResources.js <HTML文件路径> <基础URL>');
  console.error('示例: node downloadMissingResources.js output/raw/example/index.html https://example.com/page');
  process.exit(1);
}

downloadMissingResources(htmlPath, baseUrl)
  .then(() => {
    console.log('\n✅ 全部完成！');
    process.exit(0);
  })
  .catch(error => {
    console.error('\n❌ 错误:', error);
    process.exit(1);
  });
