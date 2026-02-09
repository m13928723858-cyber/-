import * as cheerio from 'cheerio';
import { Logger } from '../utils/logger.js';
import fs from 'fs-extra';
import path from 'path';

const logger = new Logger('JS-EXTRACTOR');

export class JavaScriptExtractor {
  constructor() {
    this.scripts = [];
  }

  /**
   * 从HTML中提取所有JavaScript代码
   */
  async extractFromHTML(html, baseUrl = '') {
    logger.info('开始提取JavaScript代码...');
    this.scripts = [];

    const $ = cheerio.load(html);
    let scriptIndex = 0;

    // 提取内联脚本
    $('script').each((index, element) => {
      const $script = $(element);
      const src = $script.attr('src');
      const type = $script.attr('type') || 'text/javascript';
      const content = $script.html();

      if (src) {
        // 外部脚本
        const absoluteUrl = this.resolveUrl(src, baseUrl);
        this.scripts.push({
          id: `script_${scriptIndex++}`,
          type: 'external',
          src: absoluteUrl,
          originalSrc: src,
          scriptType: type,
          content: null,
          location: {
            tag: 'script',
            index,
          },
        });
      } else if (content && content.trim()) {
        // 内联脚本
        this.scripts.push({
          id: `script_${scriptIndex++}`,
          type: 'inline',
          src: null,
          scriptType: type,
          content: content.trim(),
          location: {
            tag: 'script',
            index,
          },
        });
      }
    });

    // 提取内联事件处理器
    const eventAttributes = [
      'onclick', 'onload', 'onerror', 'onmouseover', 'onmouseout',
      'onchange', 'onsubmit', 'onfocus', 'onblur', 'onkeydown', 'onkeyup'
    ];

    eventAttributes.forEach(attr => {
      $(`[${attr}]`).each((index, element) => {
        const $element = $(element);
        const content = $element.attr(attr);
        if (content && content.trim()) {
          this.scripts.push({
            id: `script_${scriptIndex++}`,
            type: 'inline_event',
            src: null,
            scriptType: 'text/javascript',
            content: content.trim(),
            location: {
              tag: element.name,
              attribute: attr,
              index,
            },
          });
        }
      });
    });

    // 提取 javascript: 协议的链接
    $('a[href^="javascript:"]').each((index, element) => {
      const $element = $(element);
      const href = $element.attr('href');
      const content = href.replace(/^javascript:/i, '').trim();
      if (content) {
        this.scripts.push({
          id: `script_${scriptIndex++}`,
          type: 'javascript_protocol',
          src: null,
          scriptType: 'text/javascript',
          content,
          location: {
            tag: 'a',
            attribute: 'href',
            index,
          },
        });
      }
    });

    logger.success(`提取完成，共找到 ${this.scripts.length} 个JavaScript代码块`);
    logger.info(`- 外部脚本: ${this.scripts.filter(s => s.type === 'external').length}`);
    logger.info(`- 内联脚本: ${this.scripts.filter(s => s.type === 'inline').length}`);
    logger.info(`- 事件处理器: ${this.scripts.filter(s => s.type === 'inline_event').length}`);
    logger.info(`- JavaScript协议: ${this.scripts.filter(s => s.type === 'javascript_protocol').length}`);

    return this.scripts;
  }

  /**
   * 从保存的资源中加载外部JS文件内容
   */
  async loadExternalScripts(scripts, resourcesDir) {
    logger.info('加载外部JavaScript文件内容...');
    let loadedCount = 0;

    for (const script of scripts) {
      if (script.type === 'external' && script.src) {
        try {
          // 从 src 中提取文件名（可能是哈希文件名）
          const srcUrl = new URL(script.src);
          const srcFilename = path.basename(srcUrl.pathname);
          
          // 尝试直接匹配文件名
          const directPath = path.join(resourcesDir, srcFilename);
          if (await fs.pathExists(directPath)) {
            const content = await fs.readFile(directPath, 'utf-8');
            if (content.trim()) {
              script.content = content.trim();
              script.localPath = directPath;
              loadedCount++;
              logger.debug(`已加载: ${srcFilename}`);
              continue;
            }
          }
          
          // 如果直接匹配失败，尝试模糊匹配（用于处理URL参数等情况）
          const files = await fs.readdir(resourcesDir);
          const cleanSrcFilename = srcFilename.split('?')[0]; // 移除URL参数
          
          for (const file of files) {
            if (file.endsWith('.js') && file === cleanSrcFilename) {
              const filePath = path.join(resourcesDir, file);
              const content = await fs.readFile(filePath, 'utf-8');
              
              if (content.trim()) {
                script.content = content.trim();
                script.localPath = filePath;
                loadedCount++;
                logger.debug(`已加载（模糊匹配）: ${file}`);
                break;
              }
            }
          }
        } catch (error) {
          logger.warn(`加载外部脚本失败: ${script.src} - ${error.message}`);
        }
      }
    }

    logger.success(`已加载 ${loadedCount} 个外部JavaScript文件`);
    return scripts;
  }

  /**
   * 解析相对URL为绝对URL
   */
  resolveUrl(url, baseUrl) {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('//')) {
      return url.startsWith('//') ? `https:${url}` : url;
    }
    if (!baseUrl) return url;
    
    try {
      return new URL(url, baseUrl).href;
    } catch (error) {
      return url;
    }
  }

  /**
   * 获取所有脚本
   */
  getScripts() {
    return this.scripts;
  }

  /**
   * 获取有内容的脚本（用于AI分析）
   */
  getScriptsWithContent() {
    return this.scripts.filter(s => s.content && s.content.trim());
  }

  /**
   * 保存提取结果
   */
  async saveExtractedScripts(outputPath) {
    await fs.writeJSON(outputPath, {
      totalCount: this.scripts.length,
      scripts: this.scripts,
      timestamp: new Date().toISOString(),
    }, { spaces: 2 });
    logger.success(`提取结果已保存: ${outputPath}`);
  }
}
