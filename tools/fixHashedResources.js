/**
 * 修复哈希资源引用工具
 * 自动查找并替换 HTML 中的资源引用为已下载的哈希命名文件
 */

import fs from 'fs-extra';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * 生成 URL 的哈希值
 */
function urlToHash(url) {
  return crypto.createHash('md5').update(url).digest('hex');
}

/**
 * 从 metadata.json 构建 URL 到本地路径的映射
 */
async function buildResourceMap(metadataPath) {
  const metadata = await fs.readJSON(metadataPath);
  const resourceMap = new Map();
  
  if (metadata.resources && Array.isArray(metadata.resources)) {
    for (const resource of metadata.resources) {
      if (resource.url && resource.localPath) {
        // 存储完整 URL 到本地路径的映射
        resourceMap.set(resource.url, resource.localPath.replace(/\\/g, '/'));
        
        // 也存储路径部分（用于匹配相对路径）
        try {
          const urlObj = new URL(resource.url);
          const pathname = urlObj.pathname;
          resourceMap.set(pathname, resource.localPath.replace(/\\/g, '/'));
          
          // 存储文件名（用于匹配 ./filename 这种引用）
          const filename = path.basename(pathname);
          if (!resourceMap.has(filename)) {
            resourceMap.set(filename, resource.localPath.replace(/\\/g, '/'));
          }
        } catch (error) {
          // 忽略无效的 URL
        }
      }
    }
  }
  
  return resourceMap;
}

/**
 * 解析相对路径为完整 URL
 */
function resolveUrl(resourcePath, baseUrl) {
  try {
    if (resourcePath.startsWith('http')) {
      return resourcePath;
    } else if (resourcePath.startsWith('/')) {
      const base = new URL(baseUrl);
      return `${base.protocol}//${base.host}${resourcePath}`;
    } else if (resourcePath.startsWith('./')) {
      const base = new URL(baseUrl);
      const basePath = base.pathname.substring(0, base.pathname.lastIndexOf('/') + 1);
      return `${base.protocol}//${base.host}${basePath}${resourcePath.substring(2)}`;
    }
  } catch (error) {
    console.warn(`URL 解析失败: ${resourcePath}`);
  }
  return null;
}

/**
 * 修复 Next.js 动态脚本引用
 */
async function fixNextJsScripts(htmlPath, resourceMap, baseUrl) {
  let html = await fs.readFile(htmlPath, 'utf-8');
  let replacedCount = 0;
  
  // 匹配 Next.js 动态脚本: (self.__next_s = self.__next_s || []).push(["./path/to/file.js", {}])
  // 注意：匹配有空格或无空格的版本（HTML 可能被压缩）
  const nextJsRegex = /\(self\.__next_s\s*=\s*self\.__next_s\s*\|\|\s*\[\]\)\.push\(\["([^"]+)",\s*\{\}\]\)/g;
  let match;
  const replacements = [];
  
  while ((match = nextJsRegex.exec(html)) !== null) {
    const scriptPath = match[1]; // 例如: "./js/inter/popper.min.js"
    const fullMatch = match[0];
    
    // 尝试多种方式查找对应的本地文件
    let localPath = null;
    
    // 1. 直接查找路径
    if (resourceMap.has(scriptPath)) {
      localPath = resourceMap.get(scriptPath);
    }
    
    // 2. 去掉 ./ 前缀查找
    if (!localPath && scriptPath.startsWith('./')) {
      const pathWithoutDot = scriptPath.substring(2);
      if (resourceMap.has(pathWithoutDot)) {
        localPath = resourceMap.get(pathWithoutDot);
      }
    }
    
    // 3. 解析为完整 URL 查找
    if (!localPath) {
      const fullUrl = resolveUrl(scriptPath, baseUrl);
      if (fullUrl && resourceMap.has(fullUrl)) {
        localPath = resourceMap.get(fullUrl);
      }
    }
    
    // 4. 只用文件名查找
    if (!localPath) {
      const filename = path.basename(scriptPath);
      if (resourceMap.has(filename)) {
        localPath = resourceMap.get(filename);
      }
    }
    
    if (localPath) {
      replacements.push({
        original: fullMatch,
        scriptPath: scriptPath,
        localPath: localPath
      });
      console.log(`✓ 找到映射: ${scriptPath} -> ${localPath}`);
    } else {
      console.warn(`✗ 未找到映射: ${scriptPath}`);
    }
  }
  
  // 执行替换
  for (const replacement of replacements) {
    // 将 Next.js 动态声明替换为普通的 script 标签
    const newScript = `<script src="${replacement.localPath}"></script>`;
    
    // 转义特殊字符，并使用灵活的空格匹配
    const escapedOriginal = replacement.original
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s*'); // 将所有空格替换为 \s*，匹配0个或多个空格
    
    const regex = new RegExp(`<script>${escapedOriginal}</script>`, 'g');
    
    const before = html;
    html = html.replace(regex, newScript);
    
    if (before !== html) {
      replacedCount++;
      console.log(`✓ 替换: ${replacement.scriptPath} -> ${replacement.localPath}`);
    } else {
      console.warn(`✗ 替换失败: ${replacement.scriptPath}`);
    }
  }
  
  if (replacedCount > 0) {
    await fs.writeFile(htmlPath, html, 'utf-8');
  }
  
  return replacedCount;
}

/**
 * 修复其他资源引用（如果有遗漏的）
 */
async function fixOtherResources(htmlPath, resourceMap, baseUrl) {
  let html = await fs.readFile(htmlPath, 'utf-8');
  let replacedCount = 0;
  
  // 查找所有可能的外部资源引用
  const patterns = [
    // href 和 src 属性
    /(?:href|src)=["']([^"']+)["']/gi,
    // srcset 属性
    /srcset=["']([^"']+)["']/gi,
    // data-src 和 data-srcset
    /data-(?:src|srcset)=["']([^"']+)["']/gi,
  ];
  
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(html)) !== null) {
      const resourceUrl = match[1];
      
      // 跳过已经是本地路径的
      if (resourceUrl.startsWith('resources/')) continue;
      if (resourceUrl.startsWith('data:')) continue;
      if (resourceUrl.startsWith('#')) continue;
      
      // 尝试查找对应的本地文件
      let localPath = null;
      
      if (resourceMap.has(resourceUrl)) {
        localPath = resourceMap.get(resourceUrl);
      } else {
        const fullUrl = resolveUrl(resourceUrl, baseUrl);
        if (fullUrl && resourceMap.has(fullUrl)) {
          localPath = resourceMap.get(fullUrl);
        }
      }
      
      if (localPath) {
        // 转义特殊字符
        const escapedUrl = resourceUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`(["'])${escapedUrl}(["'])`, 'g');
        
        const before = html;
        html = html.replace(regex, `$1${localPath}$2`);
        
        if (before !== html) {
          replacedCount++;
          console.log(`✓ 替换资源: ${resourceUrl} -> ${localPath}`);
        }
      }
    }
  }
  
  if (replacedCount > 0) {
    await fs.writeFile(htmlPath, html, 'utf-8');
  }
  
  return replacedCount;
}

/**
 * 处理单个目录
 */
async function processDirectory(dirPath) {
  console.log(`\n处理目录: ${dirPath}`);
  
  const htmlPath = path.join(dirPath, 'index.html');
  const metadataPath = path.join(dirPath, 'metadata.json');
  
  // 检查文件是否存在
  if (!await fs.pathExists(htmlPath)) {
    console.warn(`✗ 未找到 index.html`);
    return { success: false, error: 'index.html not found' };
  }
  
  if (!await fs.pathExists(metadataPath)) {
    console.warn(`✗ 未找到 metadata.json`);
    return { success: false, error: 'metadata.json not found' };
  }
  
  // 读取 metadata 获取基础 URL
  const metadata = await fs.readJSON(metadataPath);
  const baseUrl = metadata.url;
  
  if (!baseUrl) {
    console.warn(`✗ metadata.json 中未找到 URL`);
    return { success: false, error: 'base URL not found' };
  }
  
  console.log(`基础 URL: ${baseUrl}`);
  
  // 构建资源映射
  console.log(`\n构建资源映射...`);
  const resourceMap = await buildResourceMap(metadataPath);
  console.log(`✓ 找到 ${resourceMap.size} 个资源映射`);
  
  // 修复 Next.js 脚本
  console.log(`\n修复 Next.js 动态脚本...`);
  const nextJsCount = await fixNextJsScripts(htmlPath, resourceMap, baseUrl);
  console.log(`✓ 替换了 ${nextJsCount} 个 Next.js 脚本`);
  
  // 修复其他资源
  console.log(`\n修复其他资源引用...`);
  const otherCount = await fixOtherResources(htmlPath, resourceMap, baseUrl);
  console.log(`✓ 替换了 ${otherCount} 个其他资源`);
  
  return {
    success: true,
    nextJsCount,
    otherCount,
    totalCount: nextJsCount + otherCount
  };
}

/**
 * 主函数
 */
async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.log('用法: node fixHashedResources.js <目录路径>');
    console.log('示例: node fixHashedResources.js ../output/raw/example.com_hash');
    process.exit(1);
  }
  
  const targetDir = path.resolve(args[0]);
  
  if (!await fs.pathExists(targetDir)) {
    console.error(`错误: 目录不存在: ${targetDir}`);
    process.exit(1);
  }
  
  console.log('=== 修复哈希资源引用工具 ===');
  
  const result = await processDirectory(targetDir);
  
  if (result.success) {
    console.log(`\n=== 完成 ===`);
    console.log(`总共替换: ${result.totalCount} 个引用`);
  } else {
    console.error(`\n=== 失败 ===`);
    console.error(`错误: ${result.error}`);
    process.exit(1);
  }
}

// 如果直接运行此脚本
if (import.meta.url.startsWith('file:')) {
  const modulePath = fileURLToPath(import.meta.url);
  if (modulePath === __filename) {
    main().catch(error => {
      console.error('错误:', error);
      process.exit(1);
    });
  }
}

// 导出函数供其他模块使用
export { processDirectory, buildResourceMap, fixNextJsScripts, fixOtherResources };
