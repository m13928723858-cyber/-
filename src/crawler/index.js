import { chromium } from 'playwright';
import path from 'path';
import { config } from '../utils/config.js';
import { Logger } from '../utils/logger.js';
import { ensureDir, urlToHash, extractDomain, saveJSON } from '../utils/helpers.js';

const logger = new Logger('CRAWLER');

export class WebCrawler {
  constructor(options = {}) {
    this.browser = null;
    this.context = null;
    this.page = null;
    this.options = {
      headless: options.headless ?? config.crawler.headless,
      timeout: options.timeout ?? config.crawler.timeout,
    };
    this.resources = [];
  }

  /**
   * 初始化浏览器
   */
  async init() {
    logger.info('初始化浏览器...');
    this.browser = await chromium.launch({
      headless: this.options.headless,
    });
    this.context = await this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    });
    this.page = await this.context.newPage();
    this.page.setDefaultTimeout(this.options.timeout);
    logger.success('浏览器初始化完成');
  }

  /**
   * 访问URL并获取页面内容
   */
  async crawl(url) {
    if (!this.page) {
      await this.init();
    }

    logger.info(`开始爬取: ${url}`);
    this.resources = [];

    try {
      // 拦截所有请求以记录资源
      await this.page.route('**/*', async (route) => {
        const request = route.request();
        const resourceType = request.resourceType();
        
        // 继续请求
        await route.continue();
        
        // 记录资源信息
        this.resources.push({
          url: request.url(),
          type: resourceType,
          method: request.method(),
        });
      });

      // 访问页面
      const response = await this.page.goto(url, {
        waitUntil: 'networkidle',
        timeout: this.options.timeout,
      });

      if (!response.ok()) {
        throw new Error(`HTTP ${response.status()}: ${response.statusText()}`);
      }

      // 等待页面完全加载
      await this.page.waitForLoadState('networkidle');
      
      // 获取页面内容
      const html = await this.page.content();
      const title = await this.page.title();

      logger.success(`页面爬取完成: ${title}`);
      logger.info(`资源数量: ${this.resources.length}`);

      return {
        url,
        title,
        html,
        resources: this.resources,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      logger.error(`爬取失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 保存页面和资源
   */
  async savePage(pageData, outputDir) {
    const urlHash = urlToHash(pageData.url);
    const domain = extractDomain(pageData.url);
    const pageDir = path.join(outputDir, `${domain}_${urlHash}`);

    await ensureDir(pageDir);
    logger.info(`保存页面到: ${pageDir}`);

    // 保存HTML
    const htmlPath = path.join(pageDir, 'index.html');
    await ensureDir(path.dirname(htmlPath));
    const fs = await import('fs-extra');
    await fs.writeFile(htmlPath, pageData.html, 'utf-8');

    // 保存元数据
    const metaPath = path.join(pageDir, 'metadata.json');
    await saveJSON(metaPath, {
      url: pageData.url,
      title: pageData.title,
      timestamp: pageData.timestamp,
      resourceCount: pageData.resources.length,
      resources: pageData.resources.map(r => ({
        url: r.url,
        type: r.type,
      })),
    });

    // 保存截图
    const screenshotPath = path.join(pageDir, 'screenshot.png');
    await this.page.screenshot({ path: screenshotPath, fullPage: true });

    logger.success(`页面保存完成: ${pageDir}`);

    return {
      pageDir,
      htmlPath,
      metaPath,
      screenshotPath,
    };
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
