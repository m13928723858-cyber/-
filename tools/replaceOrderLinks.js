import fs from 'fs-extra';
import path from 'path';

/**
 * 替换购买按钮的跳转链接（通用版本）
 * 支持不同网站的不同按钮名称和样式
 */

const TARGET_URL = 'https://simplehonestreview.com/cf/click/1/';

/**
 * 检查是否为 Bootstrap 组件控制按钮（不应该被替换）
 */
function isBootstrapControl(tag) {
  // 检查轮播图控制按钮
  if (/class="[^"]*carousel-control/i.test(tag) || /data-slide=/i.test(tag)) {
    return true;
  }
  
  // 检查模态框、折叠面板等触发器
  if (/data-toggle="(modal|collapse|tab|dropdown)"/i.test(tag)) {
    return true;
  }
  
  // 检查选项卡控制
  if (/class="[^"]*(nav-link|tab-link)/i.test(tag) || /role="tab"/i.test(tag)) {
    return true;
  }
  
  // 检查锚点链接（页面内导航）
  if (/href="#[^"]*"/i.test(tag)) {
    return true;
  }
  
  return false;
}

/**
 * 智能查找最近的轮播图 ID
 * @param {string} content - HTML 内容
 * @param {number} position - 当前控制按钮在 HTML 中的位置
 * @returns {string} 轮播图 ID
 */
function findNearestCarouselId(content, position) {
  // 向前查找最近的轮播图容器
  const beforeContent = content.substring(0, position);
  
  // 查找所有轮播图容器的开始标签及其位置
  const carouselPattern = /<div[^>]*id="([^"]*carousel[^"]*)"[^>]*class="[^"]*carousel/gi;
  let match;
  let nearestId = 'carousel-1'; // 默认值
  let nearestDistance = Infinity;
  
  // 重置正则表达式
  carouselPattern.lastIndex = 0;
  
  while ((match = carouselPattern.exec(beforeContent)) !== null) {
    const carouselId = match[1];
    const carouselPosition = match.index;
    const distance = position - carouselPosition;
    
    // 找到最近的（距离最小的）轮播图
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestId = carouselId;
    }
  }
  
  return nearestId;
}

async function replaceOrderLinks(htmlPath, targetUrl = TARGET_URL) {
  console.log(`\n处理文件: ${htmlPath}`);
  
  let content = await fs.readFile(htmlPath, 'utf-8');
  let replacements = 0;

  // 策略 1: 替换所有带 onClick 但没有 href 的 <a> 标签
  // 这是最通用的方法，适用于大多数动态跳转按钮
  const onClickPattern = /<a\s+([^>]*?)onClick="[^"]*"([^>]*?)>/gi;
  
  content = content.replace(onClickPattern, (match, before, after) => {
    // 检查是否已经有 href 属性
    if (/href\s*=/i.test(match)) {
      return match; // 已有 href，不替换
    }
    
    // 检查是否为 Bootstrap 组件控制按钮
    if (isBootstrapControl(match)) {
      console.log(`  ⏭️  跳过 Bootstrap 控制按钮: ${match.substring(0, 60)}...`);
      return match;
    }
    
    replacements++;
    console.log(`  🔗 替换 onClick 按钮: ${match.substring(0, 80)}...`);
    return `<a ${before}href="${targetUrl}" onClick="return false;"${after}>`;
  });

  // 策略 2: 替换带 cursor:pointer 但没有 href 的 <a> 标签
  const cursorPattern = /<a\s+([^>]*?)style="[^"]*cursor:\s*pointer[^"]*"([^>]*?)>/gi;
  
  content = content.replace(cursorPattern, (match, before, after) => {
    if (/href\s*=/i.test(match)) {
      return match; // 已有 href，不替换
    }
    
    // 检查是否为 Bootstrap 组件控制按钮
    if (isBootstrapControl(match)) {
      console.log(`  ⏭️  跳过 Bootstrap 控制按钮`);
      return match;
    }
    
    replacements++;
    console.log(`  🔗 替换 cursor:pointer 按钮`);
    return `<a ${before}href="${targetUrl}"${after}>`;
  });

  // 策略 3: 替换 <button> 标签外包裹的 <a> 标签（没有 href）
  const buttonWrapperPattern = /<a\s+([^>]*?)>\s*<button/gi;
  
  content = content.replace(buttonWrapperPattern, (match, attributes) => {
    if (/href\s*=/i.test(match)) {
      return match; // 已有 href，不替换
    }
    if (/onClick\s*=/i.test(match)) {
      return match; // 已被策略1处理
    }
    
    // 检查是否为 Bootstrap 组件控制按钮
    if (isBootstrapControl(match)) {
      console.log(`  ⏭️  跳过 Bootstrap 控制按钮`);
      return match;
    }
    
    replacements++;
    console.log(`  🔗 替换 button 包裹链接`);
    return `<a ${attributes}href="${targetUrl}"><button`;
  });

  // 策略 4: 替换所有指向 .bin 文件的链接
  // 这些 .bin 文件是爬虫保存的外部跳转链接
  const binLinkPattern = /<a\s+([^>]*?)href="resources\/[a-f0-9]+\.bin"([^>]*?)>/gi;
  let binMatch;
  const binReplacements = [];
  
  // 先收集所有需要替换的位置
  while ((binMatch = binLinkPattern.exec(content)) !== null) {
    const match = binMatch[0];
    const before = binMatch[1];
    const after = binMatch[2];
    const position = binMatch.index;
    
    // 检查是否为 Bootstrap 组件控制按钮
    if (isBootstrapControl(match)) {
      // 智能查找最近的轮播图 ID
      const carouselId = findNearestCarouselId(content, position);
      
      binReplacements.push({
        original: match,
        replacement: `<a ${before}href="#${carouselId}"${after}>`,
        position: position,
        type: 'carousel',
        carouselId: carouselId
      });
    } else {
      binReplacements.push({
        original: match,
        replacement: `<a ${before}href="${targetUrl}"${after}>`,
        position: position,
        type: 'order'
      });
    }
  }
  
  // 从后往前替换，避免位置偏移
  for (let i = binReplacements.length - 1; i >= 0; i--) {
    const item = binReplacements[i];
    content = content.substring(0, item.position) + 
              item.replacement + 
              content.substring(item.position + item.original.length);
    
    replacements++;
    if (item.type === 'carousel') {
      console.log(`  🔧 修复 Bootstrap 控制按钮（.bin -> #${item.carouselId}）`);
    } else {
      console.log(`  🔗 替换 .bin 文件链接: ${item.original.substring(0, 80)}...`);
    }
  }

  // 策略 5: 修复已经被错误替换的轮播图控制按钮
  // 将外部链接的 href 改回正确的轮播图 ID
  const carouselControlPattern = /<a\s+([^>]*?)class="([^"]*carousel-control[^"]*)"([^>]*?)href="[^"#]*"([^>]*?)data-slide="(prev|next)"([^>]*?)>/gi;
  let carouselMatch;
  const carouselReplacements = [];
  
  // 先收集所有需要替换的位置
  while ((carouselMatch = carouselControlPattern.exec(content)) !== null) {
    const match = carouselMatch[0];
    const before = carouselMatch[1];
    const className = carouselMatch[2];
    const middle = carouselMatch[3];
    const href = carouselMatch[4];
    const slideDir = carouselMatch[5];
    const after = carouselMatch[6];
    const position = carouselMatch.index;
    
    // 智能查找最近的轮播图 ID
    const carouselId = findNearestCarouselId(content, position);
    
    carouselReplacements.push({
      original: match,
      replacement: `<a ${before}class="${className}"${middle}href="#${carouselId}"${href}data-slide="${slideDir}"${after}>`,
      position: position,
      slideDir: slideDir,
      carouselId: carouselId
    });
  }
  
  // 从后往前替换，避免位置偏移
  for (let i = carouselReplacements.length - 1; i >= 0; i--) {
    const item = carouselReplacements[i];
    content = content.substring(0, item.position) + 
              item.replacement + 
              content.substring(item.position + item.original.length);
    
    replacements++;
    console.log(`  🔧 修复轮播图控制按钮: ${item.slideDir} -> #${item.carouselId}`);
  }

  await fs.writeFile(htmlPath, content, 'utf-8');
  
  console.log(`  ✅ 替换了 ${replacements} 个按钮链接`);
  return replacements;
}

async function replaceOrderLinksInJS(jsPath, targetUrl = TARGET_URL) {
  console.log(`\n处理 JS 文件: ${jsPath}`);
  
  let content = await fs.readFile(jsPath, 'utf-8');
  let replacements = 0;

  // 策略 1: 替换所有 window.location.href 赋值
  // 匹配模式: window.location.href = "..." 或 window.location.href="..."
  const directAssignPattern = /window\.location\.href\s*=\s*["']([^"']+)["']/g;
  
  content = content.replace(directAssignPattern, (match, originalUrl) => {
    // 跳过已经是目标 URL 的情况
    if (originalUrl === targetUrl) {
      return match;
    }
    replacements++;
    console.log(`  🔗 替换直接赋值: ${originalUrl.substring(0, 50)}...`);
    return `window.location.href="${targetUrl}"`;
  });

  // 策略 2: 替换函数中的 window.location.href 赋值（带变量）
  // 匹配模式: window.location.href=t 或 window.location.href = t
  const variableAssignPattern = /window\.location\.href\s*=\s*([a-zA-Z_$][a-zA-Z0-9_$]*)/g;
  
  content = content.replace(variableAssignPattern, (match, varName) => {
    replacements++;
    console.log(`  🔗 替换变量赋值: ${varName}`);
    return `window.location.href="${targetUrl}"`;
  });

  // 策略 3: 替换特定的函数模式（保留原有逻辑）
  const functionPattern = /let\s+[a-zA-Z_$][a-zA-Z0-9_$]*\s*=\s*\(\)\s*=>\s*\{[^}]*window\.location\.href[^}]*\}/g;
  
  content = content.replace(functionPattern, (match) => {
    // 检查是否已经被前面的策略替换
    if (match.includes(targetUrl)) {
      return match;
    }
    replacements++;
    console.log(`  🔗 替换函数模式`);
    // 提取函数名
    const funcNameMatch = match.match(/let\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/);
    const funcName = funcNameMatch ? funcNameMatch[1] : 'M';
    return `let ${funcName}=()=>{window.location.href="${targetUrl}"}`;
  });

  if (replacements > 0) {
    await fs.writeFile(jsPath, content, 'utf-8');
    console.log(`  ✅ JS 文件已更新，共 ${replacements} 处替换`);
  } else {
    console.log(`  ℹ️  未找到需要替换的代码`);
  }

  return replacements;
}

async function findFiles(dirPath, pattern) {
  const results = [];
  
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.match(pattern)) {
        results.push(fullPath);
      }
    }
  }
  
  await walk(dirPath);
  return results;
}

/**
 * 分析 HTML 文件，找出所有可能的购买按钮（用于调试）
 * @param {string} htmlPath - HTML 文件路径
 * @returns {Promise<Array>} 找到的按钮信息
 */
async function analyzeButtons(htmlPath) {
  console.log(`\n🔍 分析文件中的按钮: ${htmlPath}\n`);
  
  const content = await fs.readFile(htmlPath, 'utf-8');
  const buttons = [];
  
  // 查找所有 <a> 和 <button> 标签
  const tagPattern = /<(a|button)\s+[^>]*>/gi;
  let match;
  
  while ((match = tagPattern.exec(content)) !== null) {
    const tag = match[0];
    
    // 提取 class
    const classMatch = tag.match(/class="([^"]*)"/i);
    const className = classMatch ? classMatch[1] : '';
    
    // 提取 href
    const hrefMatch = tag.match(/href="([^"]*)"/i);
    const href = hrefMatch ? hrefMatch[1] : '';
    
    // 提取 onclick
    const onclickMatch = tag.match(/onclick="([^"]*)"/i);
    const onclick = onclickMatch ? onclickMatch[1] : '';
    
    // 提取 style
    const styleMatch = tag.match(/style="([^"]*)"/i);
    const style = styleMatch ? styleMatch[1] : '';
    
    // 提取按钮文本（简化版）
    const textMatch = content.slice(match.index).match(/^[^>]*>([^<]*)</);
    const text = textMatch ? textMatch[1].trim() : '';
    
    // 判断是否可能是购买按钮
    const isPossibleBuyButton = 
      /buy|order|purchase|cart|checkout|立即|购买|下单/i.test(className) ||
      /buy|order|purchase|cart|checkout|立即|购买|下单/i.test(text) ||
      /buy|order|purchase|cart|checkout/i.test(href) ||
      onclick.includes('location.href') ||
      style.includes('cursor') ||
      /orderNwbtn/i.test(className);
    
    if (isPossibleBuyButton) {
      buttons.push({
        tag: match[1],
        class: className,
        href: href,
        onclick: onclick.substring(0, 50) + (onclick.length > 50 ? '...' : ''),
        style: style.substring(0, 50) + (style.length > 50 ? '...' : ''),
        text: text.substring(0, 30) + (text.length > 30 ? '...' : '')
      });
    }
  }
  
  console.log(`找到 ${buttons.length} 个可能的购买按钮:\n`);
  buttons.forEach((btn, i) => {
    console.log(`${i + 1}. <${btn.tag}>`);
    if (btn.class) console.log(`   class: ${btn.class}`);
    if (btn.text) console.log(`   text: ${btn.text}`);
    if (btn.href) console.log(`   href: ${btn.href}`);
    if (btn.onclick) console.log(`   onclick: ${btn.onclick}`);
    if (btn.style) console.log(`   style: ${btn.style}`);
    console.log('');
  });
  
  return buttons;
}

async function processDirectory(dirPath, targetUrl = TARGET_URL) {
  console.log(`\n🔄 开始处理目录: ${dirPath}`);
  console.log(`📍 目标链接: ${targetUrl}`);
  console.log(`📋 使用通用匹配策略，支持不同网站的按钮样式\n`);

  let totalReplacements = 0;

  // 1. 处理 HTML 文件
  const htmlFiles = await findFiles(dirPath, /index\.html$/);
  
  for (const htmlFile of htmlFiles) {
    const count = await replaceOrderLinks(htmlFile, targetUrl);
    totalReplacements += count;
  }

  // 2. 处理 JS 文件
  const resourcesDir = path.join(dirPath, 'resources');
  if (await fs.pathExists(resourcesDir)) {
    const jsFiles = await findFiles(resourcesDir, /\.js$/);
    
    for (const jsFile of jsFiles) {
      const content = await fs.readFile(jsFile, 'utf-8');
      // 检查是否包含 window.location.href
      if (content.includes('window.location.href')) {
        const count = await replaceOrderLinksInJS(jsFile, targetUrl);
        totalReplacements += count;
      }
    }
  }

  console.log(`\n✅ 完成！共替换 ${totalReplacements} 个链接`);
  return totalReplacements;
}

export { 
  replaceOrderLinks, 
  replaceOrderLinksInJS, 
  processDirectory,
  analyzeButtons
};
