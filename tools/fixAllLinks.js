/**
 * 修复HTML中所有未替换的外部链接和相对路径
 */
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 目标HTML文件
const htmlPath = path.join(__dirname, '../output/raw/get.woodrangertools.com_6f06ec90d71ae36832442f2d23f48c53/index.html');
const resourcesDir = path.join(__dirname, '../output/raw/get.woodrangertools.com_6f06ec90d71ae36832442f2d23f48c53/resources');

async function fixAllLinks() {
  console.log('🔧 开始修复所有链接...\n');
  
  // 读取HTML
  let html = await fs.readFile(htmlPath, 'utf-8');
  const originalHtml = html;
  
  // 获取所有已保存的资源文件
  const resourceFiles = await fs.readdir(resourcesDir);
  console.log(`📁 找到 ${resourceFiles.length} 个本地资源文件\n`);
  
  // 统计
  let fixCount = 0;
  const fixes = [];
  
  // 1. 修复 CDN 链接 (Bootstrap等)
  console.log('1️⃣ 处理 CDN 链接...');
  const cdnPatterns = [
    {
      pattern: /https:\/\/cdn\.jsdelivr\.net\/npm\/bootstrap@[\d.]+\/dist\/css\/bootstrap\.min\.css/g,
      replacement: 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.1/dist/css/bootstrap.min.css',
      note: 'Bootstrap CSS (保持CDN)'
    }
  ];
  
  for (const { pattern, replacement, note } of cdnPatterns) {
    if (pattern.test(html)) {
      html = html.replace(pattern, replacement);
      fixes.push(`  ✓ ${note}`);
      fixCount++;
    }
  }
  
  // 2. 修复 meta 标签中的 content 属性
  console.log('\n2️⃣ 处理 meta 标签...');
  const metaPatterns = [
    // og:image, twitter:image 等
    /<meta\s+([^>]*?)content=["'](https?:\/\/[^"']+)["']([^>]*?)>/gi,
    /<meta\s+([^>]*?)property=["']og:image["']([^>]*?)content=["'](https?:\/\/[^"']+)["']([^>]*?)>/gi,
  ];
  
  // 对于 meta 标签，我们保持外部链接（因为这些是用于社交媒体分享的）
  // 但记录下来
  const metaMatches = html.match(/<meta[^>]*content=["']https?:\/\/[^"']+["'][^>]*>/gi);
  if (metaMatches) {
    fixes.push(`  ℹ️ 保留 ${metaMatches.length} 个 meta 标签的外部链接（用于社交分享）`);
  }
  
  // 3. 修复相对路径 (最重要的部分)
  console.log('\n3️⃣ 处理相对路径...');
  
  // 常见的相对路径模式
  const relativePathPatterns = [
    // /powerblower/app/desktop/images/xxx
    { pattern: /\/powerblower\/app\/desktop\/images\/([^"'\s)]+)/g, type: 'absolute' },
    // /drivebright/xxx
    { pattern: /\/drivebright\/([^"'\s)]+)/g, type: 'absolute' },
    // 其他绝对路径
    { pattern: /\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\/[^"'\s)]+\.(png|jpg|jpeg|gif|webp|svg|css|js|woff|woff2|ttf|eot)/g, type: 'absolute' },
  ];
  
  // 收集所有需要替换的路径
  const pathsToFix = new Set();
  
  for (const { pattern } of relativePathPatterns) {
    const matches = html.matchAll(pattern);
    for (const match of matches) {
      pathsToFix.add(match[0]);
    }
  }
  
  console.log(`  找到 ${pathsToFix.size} 个相对路径需要处理`);
  
  // 4. 修复 source 标签
  console.log('\n4️⃣ 处理 <source> 标签...');
  
  // 使用全局替换来处理所有 source 标签
  html = html.replace(/<source\s+[^>]*?(?:src|srcset)=["']([^"']+)["'][^>]*?>/gi, (match, srcValue) => {
    // 如果是相对路径或外部链接，注释掉
    if (srcValue.startsWith('/') || srcValue.startsWith('http')) {
      fixes.push(`  ✓ 注释掉无效的 source 标签: ${srcValue.substring(0, 50)}...`);
      fixCount++;
      return `<!-- ${match} -->`;
    }
    return match;
  });
  
  // 5. 修复 img 标签中的相对路径
  console.log('\n5️⃣ 处理 <img> 标签...');
  
  html = html.replace(/<img\s+([^>]*?)src=["']([^"']+)["']([^>]*?)>/gi, (fullTag, before, srcValue, after) => {
    // 如果是相对路径且不是 resources/ 开头
    if (srcValue.startsWith('/') && !srcValue.startsWith('resources/')) {
      // 尝试找到对应的本地资源
      const filename = path.basename(srcValue);
      const ext = path.extname(filename);
      
      // 查找是否有对应的资源文件
      const matchingResource = resourceFiles.find(f => {
        const resourceExt = path.extname(f);
        const resourceName = path.basename(f, resourceExt);
        return f.includes(filename.replace(ext, '')) || filename.includes(resourceName);
      });
      
      if (matchingResource) {
        const newSrc = `resources/${matchingResource}`;
        fixes.push(`  ✓ 修复图片: ${srcValue} -> ${newSrc}`);
        fixCount++;
        return fullTag.replace(srcValue, newSrc);
      } else {
        // 如果找不到，注释掉
        fixes.push(`  ⚠️ 注释掉缺失的图片: ${srcValue}`);
        fixCount++;
        return `<!-- 缺失资源: ${fullTag} -->`;
      }
    }
    return fullTag;
  });
  
  // 6. 修复 link 标签中的相对路径
  console.log('\n6️⃣ 处理 <link> 标签...');
  
  html = html.replace(/<link\s+([^>]*?)href=["']([^"']+)["']([^>]*?)>/gi, (fullTag, before, hrefValue, after) => {
    // 如果是相对路径且不是 resources/ 开头
    if (hrefValue.startsWith('/') && !hrefValue.startsWith('resources/')) {
      const filename = path.basename(hrefValue);
      
      // 查找对应的资源文件
      const matchingResource = resourceFiles.find(f => {
        return f.includes(filename.replace(/\.[^.]+$/, ''));
      });
      
      if (matchingResource) {
        const newHref = `resources/${matchingResource}`;
        fixes.push(`  ✓ 修复链接: ${hrefValue} -> ${newHref}`);
        fixCount++;
        return fullTag.replace(hrefValue, newHref);
      } else {
        // 注释掉
        fixes.push(`  ⚠️ 注释掉缺失的链接: ${hrefValue}`);
        fixCount++;
        return `<!-- 缺失资源: ${fullTag} -->`;
      }
    }
    return fullTag;
  });
  
  // 7. 修复 a 标签中的相对路径（导航链接）
  console.log('\n7️⃣ 处理 <a> 标签...');
  
  html = html.replace(/<a\s+([^>]*?)href=["']([^"']+)["']([^>]*?)>/gi, (fullTag, before, hrefValue, after) => {
    // 如果是站内链接（以 / 开头但不是 http）
    if (hrefValue.startsWith('/') && !hrefValue.startsWith('//')) {
      // 将其改为 # (锚点)，因为这是单页面
      fixes.push(`  ✓ 修复导航链接: ${hrefValue} -> #`);
      fixCount++;
      return fullTag.replace(`href="${hrefValue}"`, 'href="#"').replace(`href='${hrefValue}'`, 'href="#"');
    }
    return fullTag;
  });
  
  // 保存修复后的HTML
  if (html !== originalHtml) {
    await fs.writeFile(htmlPath, html, 'utf-8');
    
    console.log('\n' + '='.repeat(60));
    console.log('✅ 修复完成！\n');
    console.log(`📊 修复统计:`);
    console.log(`  - 总共修复: ${fixCount} 处`);
    console.log(`\n📝 修复详情:`);
    fixes.forEach(fix => console.log(fix));
    console.log('\n' + '='.repeat(60));
    console.log(`\n💾 已保存到: ${htmlPath}`);
    console.log(`\n🌐 使用本地服务器查看:`);
    console.log(`   node serve.js`);
    console.log(`   然后访问: http://localhost:8888/get.woodrangertools.com_6f06ec90d71ae36832442f2d23f48c53/index.html\n`);
  } else {
    console.log('\n✨ 没有需要修复的内容\n');
  }
}

// 运行
fixAllLinks().catch(console.error);
