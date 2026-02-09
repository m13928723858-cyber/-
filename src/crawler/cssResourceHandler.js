import { URL } from 'url';
import fetch from 'node-fetch';
import { Logger } from '../utils/logger.js';

const logger = new Logger('CSS-HANDLER');

export class CSSResourceHandler {
  /**
   * 从 CSS 内容中提取所有 URL
   */
  static extractUrls(cssContent, baseUrl) {
    const urls = new Set();
    // 匹配 url() 中的内容，支持单引号、双引号或无引号
    const urlPattern = /url\s*\(\s*(['"]?)([^'")\s]+)\1\s*\)/gi;
    let match;

    while ((match = urlPattern.exec(cssContent)) !== null) {
      const url = match[2];
      
      // 跳过 data: URI
      if (url.startsWith('data:')) continue;
      
      // 跳过空 URL
      if (!url || url.trim() === '') continue;
      
      try {
        const absoluteUrl = new URL(url, baseUrl).href;
        urls.add(absoluteUrl);
      } catch (error) {
        logger.warn(`无法解析 URL: ${url} (base: ${baseUrl})`);
      }
    }

    return Array.from(urls);
  }

  /**
   * 下载资源
   */
  static async downloadResource(url) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
        timeout: 10000,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      return await response.buffer();
    } catch (error) {
      logger.warn(`下载失败: ${url} - ${error.message}`);
      return null;
    }
  }

  /**
   * 替换 CSS 中的 URL
   */
  static replaceUrls(cssContent, baseUrl, urlMap) {
    return cssContent.replace(/url\s*\(\s*(['"]?)([^'")\s]+)\1\s*\)/gi, (match, quote, url) => {
      // 保留 data: URI
      if (url.startsWith('data:')) return match;

      try {
        const absoluteUrl = new URL(url, baseUrl).href;
        const localPath = urlMap.get(absoluteUrl);

        if (localPath) {
          // CSS 文件在 resources/ 文件夹内，引用同文件夹的资源只需要文件名
          // 将 resources/xxx.ext 转换为 ./xxx.ext
          let relativePath = localPath;
          if (relativePath.startsWith('resources/') || relativePath.startsWith('resources\\')) {
            relativePath = './' + relativePath.substring('resources/'.length).replace(/\\/g, '/');
          }
          
          // 使用相对路径，保持原有的引号风格
          return `url(${quote}${relativePath}${quote})`;
        }
      } catch (error) {
        // 保持原样
      }

      return match;
    });
  }

  /**
   * 处理所有 CSS 文件
   */
  static async processAllCSS(resources, resourceContents) {
    const cssFiles = Array.from(resources.entries())
      .filter(([url, info]) => info.type === 'stylesheet');

    const newResources = new Map();
    let totalUrls = 0;
    let successCount = 0;

    for (const [cssUrl, cssInfo] of cssFiles) {
      const cssContent = resourceContents.get(cssUrl);
      if (!cssContent) continue;

      const cssText = cssContent.toString('utf-8');
      const urls = this.extractUrls(cssText, cssUrl);
      totalUrls += urls.length;

      if (urls.length > 0) {
        logger.info(`CSS 文件引用了 ${urls.length} 个资源: ${cssUrl.substring(0, 80)}...`);
      }

      for (const url of urls) {
        // 跳过已经下载的资源
        if (resources.has(url) || newResources.has(url)) {
          continue;
        }

        const buffer = await this.downloadResource(url);
        if (buffer) {
          newResources.set(url, {
            url: url,
            type: this.guessResourceType(url),
            method: 'GET',
            status: 200,
            headers: {},
            size: buffer.length,
          });
          resourceContents.set(url, buffer);
          successCount++;
          logger.debug(`✓ 下载成功: ${url}`);
        }
      }
    }

    if (totalUrls > 0) {
      logger.success(`CSS 资源处理完成: ${successCount}/${totalUrls} 成功`);
    } else {
      logger.info('未发现 CSS 中的外部资源引用');
    }

    return newResources;
  }

  /**
   * 根据 URL 猜测资源类型
   */
  static guessResourceType(url) {
    const ext = url.split('.').pop().split('?')[0].toLowerCase();
    const typeMap = {
      'woff': 'font',
      'woff2': 'font',
      'ttf': 'font',
      'eot': 'font',
      'otf': 'font',
      'svg': 'image',
      'png': 'image',
      'jpg': 'image',
      'jpeg': 'image',
      'gif': 'image',
      'webp': 'image',
      'ico': 'image',
      'bmp': 'image',
    };
    return typeMap[ext] || 'other';
  }

  /**
   * 更新 CSS 文件内容，替换 URL
   */
  static updateCSSContent(resources, resourceContents, urlMap) {
    let replacedCount = 0;

    for (const [cssUrl, cssInfo] of resources.entries()) {
      if (cssInfo.type !== 'stylesheet') continue;

      const cssContent = resourceContents.get(cssUrl);
      if (!cssContent) continue;

      const cssText = cssContent.toString('utf-8');
      const newCssText = this.replaceUrls(cssText, cssUrl, urlMap);

      // 检查是否有变化
      if (newCssText !== cssText) {
        resourceContents.set(cssUrl, Buffer.from(newCssText, 'utf-8'));
        replacedCount++;
        logger.debug(`✓ 更新 CSS: ${cssUrl.substring(0, 80)}...`);
      }
    }

    if (replacedCount > 0) {
      logger.success(`已更新 ${replacedCount} 个 CSS 文件`);
    }

    return replacedCount;
  }
}
