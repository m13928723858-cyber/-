import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs-extra';
import { config } from '../utils/config.js';
import { Logger } from '../utils/logger.js';
import { ensureDir, urlToHash, extractDomain, saveJSON, getExtension } from '../utils/helpers.js';
import { CSSResourceHandler } from './cssResourceHandler.js';
import { LazyLoadHandler } from './lazyLoadHandler.js';
import { DownloadManager } from './downloadManager.js';
import { CDNHandler } from './cdnHandler.js';
import { ContentTypeDetector } from '../utils/contentTypeDetector.js';

const logger = new Logger('RESOURCE-CRAWLER');

export class ResourceCrawler {
  constructor(options = {}) {
    this.browser = null;
    this.context = null;
    this.page = null;
    this.options = {
      headless: options.headless ?? config.crawler.headless,
      timeout: options.timeout ?? config.crawler.timeout,
      enableLazyLoad: options.enableLazyLoad ?? true,        // 启用懒加载触发
      lazyLoadScrollTimes: options.lazyLoadScrollTimes ?? 5, // 滚动次数
      skipLargeFiles: options.skipLargeFiles ?? false,       // 跳过大文件
      useCDNMirrors: options.useCDNMirrors ?? true,          // 使用 CDN 镜像
    };
    this.resources = new Map();
    this.resourceContents = new Map();
    this.lazyLoadHandler = null;
    this.downloadManager = null;
    this.cdnHandler = new CDNHandler();
  }

  /**
   * 初始化浏览器
   */
  async init() {
    logger.info('初始化浏览器...');
    this.browser = await chromium.launch({
      headless: this.options.headless,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-dev-shm-usage',
        '--no-sandbox',
        '--disable-setuid-sandbox',
      ],
    });
    
    this.context = await this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      viewport: { width: 1920, height: 1080 },
      locale: 'en-US',
      timezoneId: 'America/New_York',
      extraHTTPHeaders: {
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-User': '?1',
        'Cache-Control': 'max-age=0',
      },
    });
    
    this.page = await this.context.newPage();
    
    // 初始化 DownloadManager
    this.downloadManager = new DownloadManager(this.page, {
      videoTimeout: 1800000,        // 30分钟
      useChunkedDownload: true,     // 使用分块下载
      skipLargeFiles: this.options.skipLargeFiles,
    });
    
    // 隐藏自动化特征
    await this.page.addInitScript(() => {
      // 覆盖 navigator.webdriver
      Object.defineProperty(navigator, 'webdriver', {
        get: () => false,
      });
      
      // 覆盖 plugins
      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5],
      });
      
      // 覆盖 languages
      Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en'],
      });
      
      // 覆盖 chrome
      window.chrome = {
        runtime: {},
      };
      
      // 覆盖 permissions
      const originalQuery = window.navigator.permissions.query;
      window.navigator.permissions.query = (parameters) => (
        parameters.name === 'notifications' ?
          Promise.resolve({ state: Notification.permission }) :
          originalQuery(parameters)
      );
    });
    
    this.page.setDefaultTimeout(this.options.timeout);
    logger.success('浏览器初始化完成');
  }

  /**
   * 爬取页面并保存所有资源
   */
  async crawlWithResources(url) {
    if (!this.page) {
      await this.init();
    }

    logger.info(`开始爬取页面及资源: ${url}`);
    this.resources.clear();
    this.resourceContents.clear();
    
    // 用于存储视频 URL，稍后单独下载
    const videoUrls = new Set();

    try {
      // 拦截所有请求并保存响应内容
      await this.page.route('**/*', async (route) => {
        const request = route.request();
        const resourceUrl = request.url();
        const resourceType = request.resourceType();

        try {
          // 检测是否为视频文件
          const isVideo = resourceType === 'media' || 
                         resourceUrl.match(/\.(mp4|webm|ogg|avi|mov)(\?|$)/i);
          
          if (isVideo) {
            // 视频文件：记录 URL，稍后单独下载，现在让浏览器正常加载
            logger.info(`检测到视频文件，稍后单独下载: ${resourceUrl}`);
            videoUrls.add(resourceUrl);
            
            // 保存视频资源信息（但不保存内容）
            this.resources.set(resourceUrl, {
              url: resourceUrl,
              type: resourceType,
              method: request.method(),
              status: 0, // 稍后更新
              headers: {},
              size: 0, // 稍后更新
              isVideo: true,
            });
            
            // 让浏览器正常加载视频
            await route.continue();
          } else {
            // 其他资源：正常拦截和保存
            const response = await route.fetch();
            const body = await response.body();

            // 保存资源信息和内容
            this.resources.set(resourceUrl, {
              url: resourceUrl,
              type: resourceType,
              method: request.method(),
              status: response.status(),
              headers: response.headers(),
              size: body.length,
            });

            this.resourceContents.set(resourceUrl, body);

            // 继续路由
            await route.fulfill({ response });
          }
        } catch (error) {
          logger.warn(`资源加载失败: ${resourceUrl} - ${error.message}`);
          await route.abort();
        }
      });

      // 访问页面（带重试机制）
      let response;
      let lastError;
      const maxRetries = 3;
      
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          logger.info(`尝试访问页面 (${attempt}/${maxRetries})...`);
          
          // 如果不是第一次尝试，等待一段时间
          if (attempt > 1) {
            const waitTime = attempt * 2000; // 2秒、4秒、6秒
            logger.info(`等待 ${waitTime/1000} 秒后重试...`);
            await new Promise(resolve => setTimeout(resolve, waitTime));
          }
          
          response = await this.page.goto(url, {
            waitUntil: 'domcontentloaded', // 改为更宽松的等待条件
            timeout: this.options.timeout,
          });

          if (!response) {
            throw new Error('无响应');
          }

          if (!response.ok()) {
            throw new Error(`HTTP ${response.status()}: ${response.statusText()}`);
          }

          // 等待页面加载
          try {
            await this.page.waitForLoadState('networkidle', { timeout: 10000 });
          } catch (e) {
            // 如果networkidle超时，继续执行（页面可能已经加载完成）
            logger.warn('networkidle 超时，继续执行...');
          }
          
          // 成功，跳出循环
          logger.success(`页面访问成功 (尝试 ${attempt}/${maxRetries})`);
          break;
          
        } catch (error) {
          lastError = error;
          logger.warn(`尝试 ${attempt}/${maxRetries} 失败: ${error.message}`);
          
          if (attempt === maxRetries) {
            throw new Error(`页面访问失败（已重试${maxRetries}次）: ${error.message}`);
          }
        }
      }
      
      // 新增：触发懒加载资源
      if (this.options.enableLazyLoad) {
        logger.info('触发懒加载资源...');
        this.lazyLoadHandler = new LazyLoadHandler(this.page);
        
        await this.lazyLoadHandler.triggerLazyLoad({
          scrollTimes: this.options.lazyLoadScrollTimes,
          scrollDelay: 1000,
          waitForImages: true,
          waitForVideos: false,  // 视频不在这里等待，后续单独下载
          hoverElements: true,
          clickElements: false,  // 避免误触发导航
        });
        
        // 打印资源统计
        await this.lazyLoadHandler.logResourceStats();
        
        // 再等待一下，确保懒加载资源被捕获
        try {
          await this.page.waitForLoadState('networkidle', { timeout: 5000 });
        } catch (e) {
          // 忽略超时
        }
      }
      
      // 获取页面内容
      const html = await this.page.content();
      const title = await this.page.title();

      logger.success(`页面爬取完成: ${title}`);
      logger.info(`资源数量: ${this.resources.size}`);
      
      // 单独下载视频文件
      if (videoUrls.size > 0) {
        logger.info(`开始下载 ${videoUrls.size} 个视频文件...`);
        
        for (const videoUrl of videoUrls) {
          try {
            logger.info(`下载视频: ${videoUrl}`);
            
            // 使用 DownloadManager 的 videoDownloader 下载
            const tempPath = path.join(process.cwd(), 'temp_video.mp4');
            const result = await this.downloadManager.videoDownloader.downloadVideo(videoUrl, tempPath);
            
            if (result.success) {
              // 读取下载的视频文件
              const videoContent = await fs.readFile(tempPath);
              
              // 保存到内存
              this.resourceContents.set(videoUrl, videoContent);
              
              // 更新资源信息
              const resourceInfo = this.resources.get(videoUrl);
              if (resourceInfo) {
                resourceInfo.size = videoContent.length;
                resourceInfo.status = 200;
              }
              
              // 删除临时文件
              await fs.remove(tempPath);
              
              logger.success(`✅ 视频下载成功: ${videoUrl} (${(videoContent.length / 1024 / 1024).toFixed(2)} MB)`);
            } else {
              logger.error(`❌ 视频下载失败: ${videoUrl} - ${result.error}`);
            }
          } catch (error) {
            logger.error(`视频下载异常: ${videoUrl} - ${error.message}`);
          }
        }
      }

      return {
        url,
        title,
        html,
        resources: Array.from(this.resources.values()),
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      logger.error(`爬取失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 保存页面和所有资源文件
   */
  async savePageWithResources(pageData, outputDir) {
    const urlHash = urlToHash(pageData.url);
    const domain = extractDomain(pageData.url);
    const pageDir = path.join(outputDir, `${domain}_${urlHash}`);
    const resourcesDir = path.join(pageDir, 'resources');

    await ensureDir(pageDir);
    await ensureDir(resourcesDir);
    logger.info(`保存页面到: ${pageDir}`);

    // 创建URL映射表（原始URL -> 本地路径）
    const urlMap = new Map();
    let savedCount = 0;

    // 保存所有资源文件
    for (const [resourceUrl, content] of this.resourceContents.entries()) {
      try {
        const resource = this.resources.get(resourceUrl);
        if (!resource) continue;

        // 生成本地文件路径
        const resourceHash = urlToHash(resourceUrl);
        const urlExt = this.getResourceExtension(resourceUrl, resource.type);
        const tempFileName = `${resourceHash}${urlExt}`;
        const tempPath = path.join(resourcesDir, tempFileName);
        
        // 获取 Content-Type
        const contentType = resource.headers ? resource.headers['content-type'] : null;
        
        // 检测并修正文件扩展名
        const validation = ContentTypeDetector.validateAndCorrectExtension(
          tempPath,
          content,
          contentType
        );
        
        // 使用正确的路径保存
        const localPath = validation.correctPath;
        const relativePath = path.relative(pageDir, localPath);

        // 保存资源文件
        await fs.writeFile(localPath, content);
        urlMap.set(resourceUrl, relativePath);
        savedCount++;

        if (validation.needsRename) {
          logger.debug(`保存资源（已修正扩展名 ${validation.detectedExt}）: ${resource.type} - ${path.basename(localPath)}`);
        } else {
          logger.debug(`保存资源: ${resource.type} - ${path.basename(localPath)}`);
        }
      } catch (error) {
        logger.warn(`保存资源失败: ${resourceUrl} - ${error.message}`);
      }
    }

    logger.info(`已保存 ${savedCount} 个资源文件`);

    // 新增: 处理 CSS 中的资源引用
    logger.info('解析 CSS 文件中的资源引用...');
    const cssResources = await CSSResourceHandler.processAllCSS(
      this.resources,
      this.resourceContents
    );

    // 保存 CSS 中引用的资源
    for (const [cssResourceUrl, cssResourceInfo] of cssResources.entries()) {
      try {
        const content = this.resourceContents.get(cssResourceUrl);
        if (!content) continue;

        const resourceHash = urlToHash(cssResourceUrl);
        const urlExt = this.getResourceExtension(cssResourceUrl, cssResourceInfo.type);
        const tempFileName = `${resourceHash}${urlExt}`;
        const tempPath = path.join(resourcesDir, tempFileName);
        
        // 获取 Content-Type
        const contentType = cssResourceInfo.headers ? cssResourceInfo.headers['content-type'] : null;
        
        // 检测并修正文件扩展名
        const validation = ContentTypeDetector.validateAndCorrectExtension(
          tempPath,
          content,
          contentType
        );
        
        // 使用正确的路径保存
        const localPath = validation.correctPath;
        const relativePath = path.relative(pageDir, localPath);

        // 保存资源文件
        await fs.writeFile(localPath, content);
        urlMap.set(cssResourceUrl, relativePath);
        savedCount++;

        // 合并到主资源列表
        this.resources.set(cssResourceUrl, cssResourceInfo);

        if (validation.needsRename) {
          logger.debug(`保存 CSS 资源（已修正扩展名 ${validation.detectedExt}）: ${cssResourceInfo.type} - ${path.basename(localPath)}`);
        } else {
          logger.debug(`保存 CSS 资源: ${cssResourceInfo.type} - ${path.basename(localPath)}`);
        }
      } catch (error) {
        logger.warn(`保存 CSS 资源失败: ${cssResourceUrl} - ${error.message}`);
      }
    }

    if (cssResources.size > 0) {
      logger.success(`额外保存了 ${cssResources.size} 个 CSS 引用的资源`);
    }

    // 修改HTML中的资源引用路径
    let modifiedHtml = pageData.html;
    
    // 创建 URL 到本地路径的映射（包括各种形式的 URL）
    const urlToLocalPath = new Map();
    const baseUrl = new URL(pageData.url);
    
    for (const [originalUrl, localPath] of urlMap.entries()) {
      const normalizedPath = localPath.replace(/\\/g, '/');
      
      // 1. 完整 URL
      urlToLocalPath.set(originalUrl, normalizedPath);
      
      // 2. 尝试提取相对路径和绝对路径
      try {
        const urlObj = new URL(originalUrl);
        
        // 绝对路径（如 /drivebright/favicon.ico）
        const absolutePath = urlObj.pathname + urlObj.search + urlObj.hash;
        urlToLocalPath.set(absolutePath, normalizedPath);
        
        // 相对路径（如 ./images/logo.webp）
        if (urlObj.origin === baseUrl.origin) {
          // 计算相对于页面的路径
          const pagePath = baseUrl.pathname;
          const pageDir = pagePath.substring(0, pagePath.lastIndexOf('/') + 1);
          
          if (absolutePath.startsWith(pageDir)) {
            const relativePath = './' + absolutePath.substring(pageDir.length);
            urlToLocalPath.set(relativePath, normalizedPath);
          }
        }
        
        // 协议相对 URL（如 //cdn.example.com/script.js）
        const protocolRelative = '//' + urlObj.host + urlObj.pathname + urlObj.search + urlObj.hash;
        urlToLocalPath.set(protocolRelative, normalizedPath);
        
      } catch (error) {
        // 忽略 URL 解析错误
      }
    }
    
    // 按 URL 长度降序排序，避免短 URL 误替换长 URL
    const sortedUrls = Array.from(urlToLocalPath.entries())
      .sort((a, b) => b[0].length - a[0].length);
    
    let replacedCount = 0;
    
    // 替换所有资源引用
    for (const [urlPattern, localPath] of sortedUrls) {
      // 转义特殊字符用于正则表达式
      const escapedUrl = urlPattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      
      // 1. 匹配 href="..." 或 src="..." 中的 URL
      const attrRegex = new RegExp(`((?:href|src)=["'])${escapedUrl}(["'])`, 'gi');
      
      const beforeReplace = modifiedHtml;
      modifiedHtml = modifiedHtml.replace(attrRegex, `$1${localPath}$2`);
      
      // 2. 匹配 srcset="..." 中的 URL（支持响应式图片）
      // srcset 可能包含多个 URL，格式如: "url1 1x, url2 2x" 或 "url1 100w, url2 200w"
      const srcsetRegex = new RegExp(`(srcset=["'][^"']*?)${escapedUrl}([^"']*?["'])`, 'gi');
      modifiedHtml = modifiedHtml.replace(srcsetRegex, `$1${localPath}$2`);
      
      // 3. 匹配 data-src="..." 和 data-srcset="..." (懒加载属性)
      const dataSrcRegex = new RegExp(`(data-(?:src|srcset)=["'])${escapedUrl}(["'])`, 'gi');
      modifiedHtml = modifiedHtml.replace(dataSrcRegex, `$1${localPath}$2`);
      
      if (beforeReplace !== modifiedHtml) {
        replacedCount++;
        logger.debug(`替换: ${urlPattern} -> ${localPath}`);
      }
    }
    
    logger.info(`已替换 ${replacedCount} 个资源引用（包括 srcset）`);

    // 新增: 更新 CSS 文件中的 URL 引用
    logger.info('更新 CSS 文件中的资源引用...');
    const cssReplacedCount = CSSResourceHandler.updateCSSContent(
      this.resources,
      this.resourceContents,
      urlToLocalPath
    );

    // 重新保存更新后的 CSS 文件
    if (cssReplacedCount > 0) {
      for (const [cssUrl, cssInfo] of this.resources.entries()) {
        if (cssInfo.type !== 'stylesheet') continue;

        const localPath = urlMap.get(cssUrl);
        if (!localPath) continue;

        const cssContent = this.resourceContents.get(cssUrl);
        if (!cssContent) continue;

        const fullPath = path.join(pageDir, localPath);
        await fs.writeFile(fullPath, cssContent);
      }
      logger.success(`已更新并保存 ${cssReplacedCount} 个 CSS 文件`);
    }

    // 保存修改后的HTML
    const htmlPath = path.join(pageDir, 'index.html');
    await fs.writeFile(htmlPath, modifiedHtml, 'utf-8');

    // 保存元数据
    const metaPath = path.join(pageDir, 'metadata.json');
    await saveJSON(metaPath, {
      url: pageData.url,
      title: pageData.title,
      timestamp: pageData.timestamp,
      resourceCount: pageData.resources.length,
      savedResourceCount: savedCount,
      resources: pageData.resources.map(r => ({
        url: r.url,
        type: r.type,
        size: r.size,
        localPath: urlMap.get(r.url) || null,
      })),
    });

    // 保存截图
    const screenshotPath = path.join(pageDir, 'screenshot.png');
    await this.page.screenshot({ path: screenshotPath, fullPage: true });

    logger.success(`页面和资源保存完成: ${pageDir}`);

    return {
      pageDir,
      htmlPath,
      metaPath,
      screenshotPath,
      savedResourceCount: savedCount,
      urlMap: Array.from(urlMap.entries()),
    };
  }

  /**
   * 根据资源类型获取文件扩展名
   */
  getResourceExtension(url, type) {
    // 尝试从URL获取扩展名
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      const ext = path.extname(pathname);
      if (ext) return ext;
    } catch (error) {
      // 忽略URL解析错误
    }

    // 根据资源类型返回默认扩展名
    const typeMap = {
      'document': '.html',
      'stylesheet': '.css',
      'script': '.js',
      'image': '.png',
      'font': '.woff2',
      'media': '.mp4',
      'xhr': '.json',
      'fetch': '.json',
    };

    return typeMap[type] || '.bin';
  }

  /**
   * 关闭浏览器
   */
  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info('浏览器已关闭');
    }
  }
}
