import fs from 'fs-extra';
import path from 'path';
import crypto from 'crypto';

/**
 * 替换 Next.js 动态脚本声明为普通的 script 标签
 */
async function replaceNextJsScripts(htmlPath, baseUrl) {
  console.log(`\n处理文件: ${htmlPath}\n`);
  
  // 读取 HTML
  let html = await fs.readFile(htmlPath, 'utf-8');
  const pageDir = path.dirname(htmlPath);
  const resourcesDir = path.join(pageDir, 'resources');
  
  // 查找所有 Next.js 动态脚本声明
  const nextJsRegex = /\(self\.__next_s = self\.__next_s \|\| \[\]\)\.push\(\["([^"]+)", \{\}\]\)/g;
  let match;
  const replacements = [];
  
  while ((match = nextJsRegex.exec(html)) !== null) {
    const scriptPath = match[1]; // 例如: "./js/inter/popper.min.js"
    const fullMatch = match[0];
    
    console.log(`找到 Next.js 脚本: ${scriptPath}`);
    
    // 计算完整 URL
    let fullUrl;
    if (scriptPath.startsWith('./')) {
      const base = new URL(baseUrl);
      const basePath = base.pathname.substring(0, base.pathname.lastIndexOf('/') + 1);
      fullUrl = `${base.protocol}//${base.host}${basePath}${scriptPath.substring(2)}`;
    } else if (scriptPath.startsWith('/')) {
      const base = new URL(baseUrl);
      fullUrl = `${base.protocol}//${base.host}${scriptPath}`;
    } else {
      fullUrl = scriptPath;
    }
    
    // 计算哈希文件名
    const hash = crypto.createHash('md5').update(fullUrl).digest('hex');
    const ext = path.extname(scriptPath) || '.js';
    const localFileName = `${hash}${ext}`;
    const localPath = path.join(resourcesDir, localFileName);
    
    // 检查文件是否存在
    if (await fs.pathExists(localPath)) {
      const relativePath = path.relative(pageDir, localPath).replace(/\\/g, '/');
      replacements.push({
        original: fullMatch,
        scriptPath: scriptPath,
        localPath: relativePath,
        fullUrl: fullUrl
      });
      console.log(`✅ 找到本地文件: ${localFileName}`);
    } else {
      console.log(`❌ 本地文件不存在: ${localFileName}`);
    }
  }
  
  // 执行替换
  if (replacements.length > 0) {
    console.log(`\n开始替换 ${replacements.length} 个 Next.js 脚本...\n`);
    
    for (const replacement of replacements) {
      // 将 Next.js 动态声明替换为普通的 script 标签
      const newScript = `<script src="${replacement.localPath}"></script>`;
      
      // 转义特殊字符
      const escapedOriginal = replacement.original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`<script>${escapedOriginal}</script>`, 'g');
      
      html = html.replace(regex, newScript);
      
      console.log(`替换: ${replacement.scriptPath}`);
      console.log(`  → ${replacement.localPath}\n`);
    }
    
    // 保存修改后的 HTML
    await fs.writeFile(htmlPath, html, 'utf-8');
    console.log(`✅ 已保存修改后的 HTML`);
    console.log(`✅ 共替换 ${replacements.length} 个 Next.js 脚本\n`);
  } else {
    console.log(`\n⚠️  没有找到需要替换的 Next.js 脚本\n`);
  }
  
  return replacements.length;
}

// 主函数
const htmlPath = process.argv[2];
const baseUrl = process.argv[3];

if (!htmlPath || !baseUrl) {
  console.error('用法: node replaceNextJsScripts.js <HTML文件路径> <基础URL>');
  console.error('示例: node replaceNextJsScripts.js output/raw/example/index.html https://example.com/page');
  process.exit(1);
}

replaceNextJsScripts(htmlPath, baseUrl)
  .then(count => {
    console.log(`✅ 完成！替换了 ${count} 个脚本`);
    process.exit(0);
  })
  .catch(error => {
    console.error('❌ 错误:', error);
    process.exit(1);
  });
