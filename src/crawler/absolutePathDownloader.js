/**
 * 绝对路径资源下载器
 * 下载 HTML 中引用的绝对路径资源（如 /drivebright/_next/static/...）
 */

import fs from 'fs-extra';
import path from 'path';
import https from 'https';
import http from 'http';
import { parse } from 'node-html-parser';
import { Logger } from '../utils/logger.js';
import { urlToHash } from '../utils/helpers.js';

const logger = new Logger('ABSOLUTE-PATH-DOWNLOADER');

export class AbsolutePathDownloader {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.downloadedResources = new Map(); // 原始路径 -> 本地路径
  }

  /**
   * 扫描并下载所有绝对路径资源
   */
  async downloadAbsolutePathResources(htmlPath, resourcesDir) {
    logger.info('扫描 HTML 中的绝对路径资源...');

    const html = await fs.readFile(htmlPath, 'utf-8');
    const root = parse(html);
    const baseUrlObj = new URL(this.baseUrl);

    // 收集所有需要下载的资源
    const resourcesToDownload = new Set();

    // 1. 扫描 <script src="...">
    const scripts = root.querySelectorAll('script[src]');
    scripts.forEach(script => {
      const src = script.getAttribute('src');
      if (src && src.startsWith('/')) {
        resourcesToDownload.add(src);
        logger.debug(`发现 script: ${src}`);
      }
    });

    // 2. 扫描 <link href="...">
    const links = root.querySelectorAll('link[href]');
    links.forEach(link => {
      const href = link.getAttribute('href');
      if (href && href.startsWith('/')) {
        resourcesToDownload.add(href);
        logger.debug(`发现 link: ${href}`);
      }
    });

    // 3. 扫描内联 JavaScript 中的路径（仅扫描普通引用，不扫描转义的 JSON 字符串）
    // 注意：转义的路径（如 \"/path/...\"）是 Next.js 内部模块引用，不需要下载
    const inlineScripts = root.querySelectorAll('script:not([src])');
    inlineScripts.forEach(script => {
      const content = script.text;
      
      // 匹配普通的 "/path/to/file.js" 或 '/path/to/file.js'
      const pathRegex = /["'](\/([\w\-\.\/]+\.(js|css|woff2?|ttf|eot|svg|png|jpg|jpeg|gif|webp|ico)))['"]/gi;
      let match;
      while ((match = pathRegex.exec(content)) !== null) {
        const resourcePath = match[1];
        resourcesToDownload.add(resourcePath);
        logger.debug(`发现内联引用: ${resourcePath}`);
      }
    });

    logger.info(`找到 ${resourcesToDownload.size} 个绝对路径资源`);

    // 下载所有资源
    let downloadedCount = 0;
    let failedCount = 0;

    for (const resourcePath of resourcesToDownload) {
      try {
        const fullUrl = `${baseUrlObj.origin}${resourcePath}`;
        const localPath = await this.downloadResource(fullUrl, resourcePath, resourcesDir);
        
        if (localPath) {
          this.downloadedResources.set(resourcePath, localPath);
          downloadedCount++;
        }
      } catch (error) {
        logger.warn(`下载失败: ${resourcePath} - ${error.message}`);
        failedCount++;
      }
    }

    logger.success(`下载完成: ${downloadedCount} 成功, ${failedCount} 失败`);

    // 替换 HTML 中的路径（仅替换普通引用，不替换转义的 JSON 字符串）
    let modifiedHtml = html;
    let replacedCount = 0;

    for (const [originalPath, localPath] of this.downloadedResources.entries()) {
      // 转义特殊字符
      const escapedPath = originalPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      
      // 替换普通的路径引用: "path" 或 'path'（在标签属性中）
      const regex = new RegExp(`(["'])${escapedPath}(["'])`, 'g');
      const beforeReplace = modifiedHtml;
      modifiedHtml = modifiedHtml.replace(regex, `$1${localPath}$2`);
      
      if (beforeReplace !== modifiedHtml) {
        replacedCount++;
        logger.debug(`替换: ${originalPath} -> ${localPath}`);
      }
    }

    logger.info(`已替换 ${replacedCount} 个路径引用`);

    // 保存修改后的 HTML
    await fs.writeFile(htmlPath, modifiedHtml, 'utf-8');
    logger.success(`HTML 已更新: ${htmlPath}`);

    return {
      totalResources: resourcesToDownload.size,
      downloadedCount,
      failedCount,
      replacedCount,
      downloadedResources: Array.from(this.downloadedResources.entries()),
    };
  }

  /**
   * 下载单个资源
   */
  async downloadResource(fullUrl, resourcePath, resourcesDir) {
    try {
      logger.debug(`下载: ${fullUrl}`);

      // 使用 Node.js 内置的 http/https 模块
      const data = await this.fetchResource(fullUrl);

      // 生成本地文件名
      const resourceHash = urlToHash(fullUrl);
      const ext = path.extname(resourcePath) || '.bin';
      const localFileName = `${resourceHash}${ext}`;
      const localFilePath = path.join(resourcesDir, localFileName);

      // 保存文件
      await fs.writeFile(localFilePath, data);

      // 返回相对路径
      const relativePath = `resources/${localFileName}`;
      logger.debug(`✓ 已保存: ${relativePath}`);

      return relativePath;
    } catch (error) {
      logger.warn(`下载错误: ${error.message}`);
      return null;
    }
  }

  /**
   * 使用 Node.js 内置模块下载资源
   */
  fetchResource(url) {
    return new Promise((resolve, reject) => {
      const urlObj = new URL(url);
      const protocol = urlObj.protocol === 'https:' ? https : http;

      const options = {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': '*/*',
          'Accept-Encoding': 'gzip, deflate, br',
          'Connection': 'keep-alive',
        },
      };

      const request = protocol.get(url, options, (response) => {
        // 处理重定向
        if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
          return this.fetchResource(response.headers.location)
            .then(resolve)
            .catch(reject);
        }

        if (response.statusCode !== 200) {
          reject(new Error(`HTTP ${response.statusCode}`));
          return;
        }

        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => resolve(Buffer.concat(chunks)));
        response.on('error', reject);
      });

      request.on('error', reject);
      request.setTimeout(30000, () => {
        request.destroy();
        reject(new Error('请求超时'));
      });
    });
  }
}
