import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs-extra';
import crypto from 'crypto';
import { Logger } from '../utils/logger.js';
import { DownloadManager } from './downloadManager.js';
import { AbsolutePathDownloader } from './absolutePathDownloader.js';
import { ContentTypeDetector } from '../utils/contentTypeDetector.js';

const logger = new Logger('RESOURCE-补充');

/**
 * 补充下载 HTML 中引用但未被爬取的资源
 */
export class ResourceSupplementer {
  constructor() {
    this.browser = null;
    this.context = null;
    this.page = null;
  }

  /**
   * 初始化浏览器
   */
  async init() {
    if (this.browser) return;

    this.browser = await chromium.launch({ headless: true });
    this.context = await this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    });
    this.page = await this.context.newPage();
    
    // 初始化下载管理器
    this.downloadManager = new DownloadManager(this.page, {
      smallFileTimeout: 60000,
      largeFileTimeout: 180000,
      videoTimeout: 3000000,
      maxRetries: 3,
    });
  }

  /**
   * 关闭浏览器
   */
  async close() {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
      this.page = null;
    }
  }

  /**
   * 从 HTML 中提取所有资源引用
   */
  extractResourceUrls(html) {
    const resources = new Set();
    
    // 1. 匹配 href、src 和 poster 属性
    const hrefSrcRegex = /(?:href|src|poster)=["']([^"']+)["']/gi;
    let match;
    while ((match = hrefSrcRegex.exec(html)) !== null) {
      const url = match[1];
      // 跳过特殊协议和已经是本地资源路径的
      if (url.startsWith('data:') || url.startsWith('javascript:') || url.startsWith('#') || 
          url.startsWith('mailto:') || url.startsWith('tel:') || url.startsWith('resources/')) {
        continue;
      }
      // 处理所有类型的路径：绝对路径、相对路径（包括 images/xxx.png）
      if (url.startsWith('http') || url.startsWith('//') || url.startsWith('/') || 
          url.startsWith('./') || url.match(/^[a-zA-Z0-9_-]+\//)) {
        resources.add(url);
      }
    }

    // 2. 匹配 srcset 属性（响应式图片）
    // srcset 格式: "url1 1x, url2 2x" 或 "url1 100w, url2 200w"
    const srcsetRegex = /srcset=["']([^"']+)["']/gi;
    while ((match = srcsetRegex.exec(html)) !== null) {
      const srcsetValue = match[1];
      // 分割多个 URL（用逗号分隔）
      const urls = srcsetValue.split(',').map(s => s.trim());
      urls.forEach(urlWithDescriptor => {
        // 提取 URL（去掉描述符如 1x, 2x, 100w 等）
        const url = urlWithDescriptor.split(/\s+/)[0];
        // 处理所有类型的路径：绝对路径、相对路径（包括 images/xxx.png）
        if (url && (url.startsWith('http') || url.startsWith('//') || url.startsWith('/') || 
            url.startsWith('./') || url.match(/^[a-zA-Z0-9_-]+\//))) {
          if (!url.startsWith('resources/')) {
            resources.add(url);
          }
        }
      });
    }

    // 3. 匹配 data-src 和 data-srcset 属性（懒加载）
    const dataSrcRegex = /data-(?:src|srcset)=["']([^"']+)["']/gi;
    while ((match = dataSrcRegex.exec(html)) !== null) {
      const value = match[1];
      // 如果是 data-srcset，需要分割
      if (value.includes(',')) {
        const urls = value.split(',').map(s => s.trim());
        urls.forEach(urlWithDescriptor => {
          const url = urlWithDescriptor.split(/\s+/)[0];
          // 处理所有类型的路径：绝对路径、相对路径（包括 images/xxx.png）
          if (url && (url.startsWith('http') || url.startsWith('//') || url.startsWith('/') || 
              url.startsWith('./') || url.match(/^[a-zA-Z0-9_-]+\//))) {
            if (!url.startsWith('resources/')) {
              resources.add(url);
            }
          }
        });
      } else {
        const url = value;
        // 处理所有类型的路径：绝对路径、相对路径（包括 images/xxx.png）
        if (url.startsWith('http') || url.startsWith('//') || url.startsWith('/') || 
            url.startsWith('./') || url.match(/^[a-zA-Z0-9_-]+\//)) {
          if (!url.startsWith('resources/')) {
            resources.add(url);
          }
        }
      }
    }

    // 4. 匹配 self.__next_s.push() 中的路径（Next.js）
    const nextJsRegex = /self\.__next_s.*?\.push\(\["([^"]+)"/gi;
    while ((match = nextJsRegex.exec(html)) !== null) {
      resources.add(match[1]);
    }

    // 5. 匹配 CSS 中的 url()
    const cssUrlRegex = /url\(["']?([^"')]+)["']?\)/gi;
    while ((match = cssUrlRegex.exec(html)) !== null) {
      const url = match[1];
      if (url.startsWith('/') || url.startsWith('./') || url.startsWith('http')) {
        if (!url.startsWith('resources/') && !url.startsWith('data:')) {
          resources.add(url);
        }
      }
    }

    return Array.from(resources);
  }

  /**
   * 解析完整 URL
   */
  resolveUrl(resourceUrl, baseUrl) {
    try {
      if (resourceUrl.startsWith('http')) {
        return resourceUrl;
      } else if (resourceUrl.startsWith('//')) {
        // 协议相对URL
        const base = new URL(baseUrl);
        return `${base.protocol}${resourceUrl}`;
      } else if (resourceUrl.startsWith('/')) {
        // 绝对路径
        const base = new URL(baseUrl);
        return `${base.protocol}//${base.host}${resourceUrl}`;
      } else if (resourceUrl.startsWith('./')) {
        // 相对路径 ./xxx
        const base = new URL(baseUrl);
        const basePath = base.pathname.substring(0, base.pathname.lastIndexOf('/') + 1);
        return `${base.protocol}//${base.host}${basePath}${resourceUrl.substring(2)}`;
      } else {
        // 相对路径 xxx/yyy（如 images/logo.png）
        const base = new URL(baseUrl);
        const basePath = base.pathname.substring(0, base.pathname.lastIndexOf('/') + 1);
        return `${base.protocol}//${base.host}${basePath}${resourceUrl}`;
      }
    } catch (error) {
      logger.warn(`URL 解析失败: ${resourceUrl} - ${error.message}`);
    }
    return null;
  }

  /**
   * 生成本地文件名
   */
  generateLocalFileName(fullUrl) {
    const hash = crypto.createHash('md5').update(fullUrl).digest('hex');
    let ext = '.bin';
    
    try {
      const urlObj = new URL(fullUrl);
      const pathname = urlObj.pathname;
      const pathExt = path.extname(pathname);
      if (pathExt) {
        ext = pathExt;
      }
    } catch (error) {
      // 忽略
    }
    
    return `${hash}${ext}`;
  }

  /**
   * 下载单个资源（使用下载管理器）
   */
  async downloadResource(fullUrl, localPath) {
    await this.init();
    
    try {
      // 使用下载管理器下载
      const result = await this.downloadManager.downloadResource(fullUrl, localPath);
      return result;
    } catch (error) {
      return { 
        success: false, 
        error: error.message 
      };
    }
  }

  /**
   * 从 metadata.json 构建资源映射
   */
  async buildResourceMapFromMetadata(pageDir) {
    const metadataPath = path.join(pageDir, 'metadata.json');
    const resourceMap = new Map();
    
    if (await fs.pathExists(metadataPath)) {
      try {
        const metadata = await fs.readJSON(metadataPath);
        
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
        
        logger.debug(`从 metadata.json 加载了 ${resourceMap.size} 个资源映射`);
      } catch (error) {
        logger.warn(`读取 metadata.json 失败: ${error.message}`);
      }
    }
    
    return resourceMap;
  }

  /**
   * 替换 Next.js 动态脚本声明为普通的 script 标签
   */
  async replaceNextJsScripts(htmlPath, baseUrl) {
    logger.info('处理 Next.js 动态脚本...');
    
    // 读取 HTML（带重试机制）
    let html = await this.readFileWithRetry(htmlPath);
    const pageDir = path.dirname(htmlPath);
    const resourcesDir = path.join(pageDir, 'resources');
    
    // 从 metadata.json 构建资源映射
    const resourceMap = await this.buildResourceMapFromMetadata(pageDir);
    logger.info(`资源映射大小: ${resourceMap.size}`);
    
    // 查找所有 Next.js 动态脚本声明
    // 注意：匹配有空格或无空格的版本（HTML 可能被压缩）
    const nextJsRegex = /\(self\.__next_s\s*=\s*self\.__next_s\s*\|\|\s*\[\]\)\.push\(\["([^"]+)",\s*\{\}\]\)/g;
    let match;
    const replacements = [];
    
    logger.info('开始查找 Next.js 动态脚本...');
    
    // 测试正则表达式
    const testMatch = html.match(nextJsRegex);
    if (testMatch) {
      logger.info(`正则测试: 找到 ${testMatch.length} 个匹配`);
    } else {
      logger.warn('正则测试: 未找到任何匹配');
      logger.info(`HTML 长度: ${html.length} 字符`);
      // 检查是否包含 self.__next_s
      if (html.includes('self.__next_s')) {
        logger.warn('HTML 中包含 self.__next_s，但正则未匹配！');
        // 显示一小段包含 self.__next_s 的内容
        const index = html.indexOf('self.__next_s');
        const snippet = html.substring(index, index + 200);
        logger.info(`示例内容: ${snippet}`);
      } else {
        logger.info('HTML 中不包含 self.__next_s');
      }
    }
    
    while ((match = nextJsRegex.exec(html)) !== null) {
      const scriptPath = match[1]; // 例如: "./js/inter/popper.min.js"
      const fullMatch = match[0];
      
      logger.info(`找到 Next.js 脚本引用: ${scriptPath}`);
      
      // 尝试多种方式查找对应的本地文件
      let localPath = null;
      
      // 1. 直接从资源映射查找
      if (resourceMap.has(scriptPath)) {
        localPath = resourceMap.get(scriptPath);
        logger.info(`  ✓ 方法1成功: 直接匹配`);
      }
      
      // 2. 去掉 ./ 前缀查找
      if (!localPath && scriptPath.startsWith('./')) {
        const pathWithoutDot = scriptPath.substring(2);
        logger.info(`  尝试方法2: 去掉 ./ 前缀 -> ${pathWithoutDot}`);
        if (resourceMap.has(pathWithoutDot)) {
          localPath = resourceMap.get(pathWithoutDot);
          logger.info(`  ✓ 方法2成功: 去前缀匹配`);
        }
      }
      
      // 3. 解析为完整 URL 查找
      if (!localPath) {
        const fullUrl = this.resolveUrl(scriptPath, baseUrl);
        logger.info(`  尝试方法3: 完整 URL -> ${fullUrl}`);
        if (fullUrl && resourceMap.has(fullUrl)) {
          localPath = resourceMap.get(fullUrl);
          logger.info(`  ✓ 方法3成功: 完整 URL 匹配`);
        }
      }
      
      // 4. 只用文件名查找
      if (!localPath) {
        const filename = path.basename(scriptPath);
        logger.info(`  尝试方法4: 文件名 -> ${filename}`);
        if (resourceMap.has(filename)) {
          localPath = resourceMap.get(filename);
          logger.info(`  ✓ 方法4成功: 文件名匹配`);
        }
      }
      
      // 5. 如果还是找不到，尝试传统方法（计算哈希）
      if (!localPath) {
        const fullUrl = this.resolveUrl(scriptPath, baseUrl);
        if (fullUrl) {
          logger.info(`  尝试方法5: 计算哈希 -> ${fullUrl}`);
          const hash = crypto.createHash('md5').update(fullUrl).digest('hex');
          const ext = path.extname(scriptPath) || '.js';
          const localFileName = `${hash}${ext}`;
          const localFilePath = path.join(resourcesDir, localFileName);
          
          logger.info(`  检查文件: ${localFileName}`);
          // 检查文件是否存在
          if (await fs.pathExists(localFilePath)) {
            localPath = path.relative(pageDir, localFilePath).replace(/\\/g, '/');
            logger.info(`  ✓ 方法5成功: 哈希匹配`);
          }
        }
      }
      
      if (localPath) {
        replacements.push({
          original: fullMatch,
          scriptPath: scriptPath,
          localPath: localPath
        });
        logger.success(`✓ 找到 Next.js 脚本: ${scriptPath} -> ${localPath}`);
      } else {
        logger.warn(`✗ 未找到 Next.js 脚本的本地文件: ${scriptPath}`);
      }
    }
    
    // 执行替换
    if (replacements.length > 0) {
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
          logger.success(`✓ 替换 Next.js 脚本: ${replacement.scriptPath} -> ${replacement.localPath}`);
        } else {
          logger.warn(`✗ 替换失败: ${replacement.scriptPath}`);
        }
      }
      
      // 保存修改后的 HTML
      await this.writeFileWithRetry(htmlPath, html);
      logger.success(`✅ 已替换 ${replacements.length} 个 Next.js 动态脚本`);
    } else {
      logger.debug('未找到 Next.js 动态脚本');
    }
    
    return replacements.length;
  }

  /**
   * 带重试的文件读取（处理Windows文件锁定问题）
   */
  async readFileWithRetry(filePath, maxRetries = 10, delayMs = 2000) {
    for (let i = 0; i < maxRetries; i++) {
      try {
        return await fs.readFile(filePath, 'utf-8');
      } catch (error) {
        if ((error.code === 'EBUSY' || error.code === 'EPERM') && i < maxRetries - 1) {
          logger.warn(`文件被锁定 (${error.code})，等待 ${delayMs}ms 后重试读取 (${i + 1}/${maxRetries})...`);
          await new Promise(resolve => setTimeout(resolve, delayMs));
        } else {
          throw error;
        }
      }
    }
  }

  /**
   * 写入文件（带重试机制，处理 Windows 文件锁定问题）
   */
  async writeFileWithRetry(filePath, content, maxRetries = 10, delayMs = 2000) {
    for (let i = 0; i < maxRetries; i++) {
      try {
        await fs.writeFile(filePath, content, 'utf-8');
        // 写入成功后等待一小段时间，确保文件系统完成操作
        await new Promise(resolve => setTimeout(resolve, 500));
        return;
      } catch (error) {
        if ((error.code === 'EBUSY' || error.code === 'EPERM') && i < maxRetries - 1) {
          logger.warn(`文件被锁定 (${error.code})，等待 ${delayMs}ms 后重试写入 (${i + 1}/${maxRetries})...`);
          await new Promise(resolve => setTimeout(resolve, delayMs));
        } else {
          throw error;
        }
      }
    }
  }

  /**
   * 补充下载缺失的资源
   */
  async supplementResources(htmlPath, baseUrl) {
    logger.info(`分析文件: ${htmlPath}`);
    logger.info(`基础URL: ${baseUrl}`);

    // 读取 HTML（带重试机制）
    const html = await this.readFileWithRetry(htmlPath);
    const pageDir = path.dirname(htmlPath);
    const resourcesDir = path.join(pageDir, 'resources');
    await fs.ensureDir(resourcesDir);

    // 步骤 1: 下载绝对路径资源（如 /drivebright/_next/static/...）
    logger.info('\n[步骤 1/2] 下载绝对路径资源...');
    const absolutePathDownloader = new AbsolutePathDownloader(baseUrl);
    let absolutePathResult = null;
    try {
      absolutePathResult = await absolutePathDownloader.downloadAbsolutePathResources(htmlPath, resourcesDir);
      logger.success(`✅ 绝对路径资源: ${absolutePathResult.downloadedCount} 个下载成功, ${absolutePathResult.failedCount} 个失败`);
    } catch (error) {
      logger.warn(`绝对路径资源下载失败: ${error.message}`);
    }

    // 重新读取更新后的 HTML（因为 absolutePathDownloader 可能已经修改了它）
    const updatedHtml = await this.readFileWithRetry(htmlPath);

    // 步骤 2: 提取并下载其他资源引用
    logger.info('\n[步骤 2/2] 下载其他资源引用...');
    const resourceUrls = this.extractResourceUrls(updatedHtml);
    logger.info(`找到 ${resourceUrls.length} 个资源引用`);

    const urlMap = new Map();
    let downloadedCount = 0;
    let failedCount = 0;
    let skippedCount = 0;

    for (const resourceUrl of resourceUrls) {
      const fullUrl = this.resolveUrl(resourceUrl, baseUrl);
      if (!fullUrl) {
        skippedCount++;
        continue;
      }

      const localFileName = this.generateLocalFileName(fullUrl);
      const localPath = path.join(resourcesDir, localFileName);

      // 检查是否已经存在
      if (await fs.pathExists(localPath)) {
        logger.debug(`⏭️  跳过（已存在）: ${resourceUrl}`);
        // 即使文件已存在，也要建立URL映射关系，以便后续替换HTML中的路径
        const relativePath = path.relative(pageDir, localPath).replace(/\\/g, '/');
        urlMap.set(resourceUrl, relativePath);
        skippedCount++;
        continue;
      }

      // 尝试下载
      logger.info(`⬇️  下载: ${fullUrl}`);
      const result = await this.downloadResource(fullUrl, localPath);

      if (result.success) {
        // 使用实际保存的路径（可能已被修正扩展名）
        const actualPath = result.finalPath || localPath;
        const relativePath = path.relative(pageDir, actualPath).replace(/\\/g, '/');
        urlMap.set(resourceUrl, relativePath);
        downloadedCount++;
        
        if (result.corrected) {
          logger.success(`✅ 成功（已修正扩展名 ${result.detectedExt}）: ${path.basename(actualPath)} (${result.size} bytes)`);
        } else {
          logger.success(`✅ 成功: ${path.basename(actualPath)} (${result.size} bytes)`);
        }
      } else {
        failedCount++;
        logger.warn(`❌ 失败: ${result.error}`);
      }
    }

    logger.info(`\n=== 下载统计 ===`);
    logger.info(`绝对路径资源: ${absolutePathResult ? absolutePathResult.downloadedCount : 0}`);
    logger.info(`其他资源成功: ${downloadedCount}`);
    logger.info(`失败: ${failedCount}`);
    logger.info(`跳过: ${skippedCount}`);
    
    // 打印下载管理器的详细统计
    if (this.downloadManager) {
      this.downloadManager.printStats();
    }

    // 更新 HTML 中的引用
    let finalHtml = await this.readFileWithRetry(htmlPath);
    let replacedCount = 0;

    if (urlMap.size > 0) {
      logger.info(`\n更新 HTML 中的资源引用...`);

      // 按 URL 长度降序排序，避免短 URL 误替换长 URL
      const sortedUrls = Array.from(urlMap.entries())
        .sort((a, b) => b[0].length - a[0].length);

      for (const [originalUrl, localPath] of sortedUrls) {
        const escapedUrl = originalUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        
        // 1. 匹配 href/src 属性
        const attrRegex = new RegExp(`((?:href|src)=["'])${escapedUrl}(["'])`, 'gi');
        const before = finalHtml;
        finalHtml = finalHtml.replace(attrRegex, `$1${localPath}$2`);
        
        // 2. 匹配 srcset 属性（响应式图片）
        const srcsetRegex = new RegExp(`(srcset=["'][^"']*?)${escapedUrl}([^"']*?["'])`, 'gi');
        finalHtml = finalHtml.replace(srcsetRegex, `$1${localPath}$2`);
        
        // 3. 匹配 data-src 和 data-srcset 属性（懒加载）
        const dataSrcRegex = new RegExp(`(data-(?:src|srcset)=["'][^"']*?)${escapedUrl}([^"']*?["'])`, 'gi');
        finalHtml = finalHtml.replace(dataSrcRegex, `$1${localPath}$2`);
        
        // 4. 匹配 CSS url()
        const cssRegex = new RegExp(`(url\\(["']?)${escapedUrl}(["']?\\))`, 'gi');
        finalHtml = finalHtml.replace(cssRegex, `$1${localPath}$2`);
        
        if (before !== finalHtml) {
          replacedCount++;
          logger.debug(`  替换: ${originalUrl} -> ${localPath}`);
        }
      }

      if (replacedCount > 0) {
        await this.writeFileWithRetry(htmlPath, finalHtml);
        logger.success(`✅ 已更新 ${replacedCount} 个资源引用`);
      }
    }
    
    // 特别处理 poster 属性（视频封面）
    finalHtml = await this.readFileWithRetry(htmlPath);
    const posterRegex = /(poster=["'])([^"']+)(["'])/gi;
    let posterMatch;
    let posterReplacedCount = 0;
    
    while ((posterMatch = posterRegex.exec(finalHtml)) !== null) {
      const posterUrl = posterMatch[2];
      
      // 如果已经是本地路径，跳过
      if (posterUrl.startsWith('resources/')) {
        continue;
      }
      
      // 查找对应的本地文件
      if (urlMap.has(posterUrl)) {
        const localPath = urlMap.get(posterUrl);
        const escapedUrl = posterUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const posterReplaceRegex = new RegExp(`(poster=["'])${escapedUrl}(["'])`, 'gi');
        const before = finalHtml;
        finalHtml = finalHtml.replace(posterReplaceRegex, `$1${localPath}$2`);
        
        if (before !== finalHtml) {
          posterReplacedCount++;
          logger.debug(`  替换 poster: ${posterUrl} -> ${localPath}`);
        }
      }
    }
    
    if (posterReplacedCount > 0) {
      await this.writeFileWithRetry(htmlPath, finalHtml);
      logger.success(`✅ 已更新 ${posterReplacedCount} 个 poster 属性`);
      replacedCount += posterReplacedCount;
    }

    // 替换 Next.js 动态脚本
    const nextJsReplacedCount = await this.replaceNextJsScripts(htmlPath, baseUrl);

    return {
      totalFound: resourceUrls.length,
      downloaded: downloadedCount,
      failed: failedCount,
      skipped: skippedCount,
      replaced: replacedCount,
      nextJsReplaced: nextJsReplacedCount,
      absolutePathDownloaded: absolutePathResult ? absolutePathResult.downloadedCount : 0,
      absolutePathReplaced: absolutePathResult ? absolutePathResult.replacedCount : 0,
      urlMap: Array.from(urlMap.entries()),
    };
  }

  /**
   * 验证所有资源是否已本地化
   */
  async verifyLocalResources(htmlPath) {
    const html = await this.readFileWithRetry(htmlPath);
    const externalLinks = [];
    
    // 检查 href 和 src
    const hrefSrcRegex = /(?:href|src)=["']([^"']+)["']/gi;
    let match;
    while ((match = hrefSrcRegex.exec(html)) !== null) {
      const url = match[1];
      if (url.startsWith('http') || url.startsWith('//')) {
        externalLinks.push(url);
      }
    }

    // 检查 CSS url()
    const cssUrlRegex = /url\(["']?([^"')]+)["']?\)/gi;
    while ((match = cssUrlRegex.exec(html)) !== null) {
      const url = match[1];
      if ((url.startsWith('http') || url.startsWith('//')) && !url.startsWith('data:')) {
        externalLinks.push(url);
      }
    }

    // 检查 Next.js 动态脚本
    const nextJsRegex = /\(self\.__next_s = self\.__next_s \|\| \[\]\)\.push\(\["([^"]+)"/gi;
    while ((match = nextJsRegex.exec(html)) !== null) {
      externalLinks.push(`Next.js动态脚本: ${match[1]}`);
    }

    return {
      isFullyLocal: externalLinks.length === 0,
      externalLinks: externalLinks,
      count: externalLinks.length,
    };
  }
}
