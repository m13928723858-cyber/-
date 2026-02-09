import * as cheerio from 'cheerio';
import { Logger } from '../utils/logger.js';
import fs from 'fs-extra';
import path from 'path';

const logger = new Logger('HTML-CLEANER');

export class HTMLCleaner {
  constructor() {
    this.removedScripts = [];
    this.modifiedElements = [];
    this.trackingPatterns = this.initTrackingPatterns();
  }

  /**
   * 初始化追踪代码匹配模式
   */
  initTrackingPatterns() {
    return {
      // Google Tag Manager
      gtm: {
        patterns: [
          /googletagmanager\.com\/gtm\.js/i,
          /GTM-[A-Z0-9]+/,
          /window\[['"]dataLayer['"]\]/,
          /dataLayer\.push/,
          /gtag\(/,
        ],
        name: 'Google Tag Manager',
      },
      // Google Analytics
      ga: {
        patterns: [
          /google-analytics\.com\/analytics\.js/i,
          /google-analytics\.com\/ga\.js/i,
          /\bga\(['"]create/,
          /\b_gaq\b/,
          /\bgtag\(/,
        ],
        name: 'Google Analytics',
      },
      // Facebook Pixel
      facebook: {
        patterns: [
          /connect\.facebook\.net\/.*\/fbevents\.js/i,
          /\bfbq\(/,
          /\b_fbq\b/,
          /facebook\.com\/tr/i,
        ],
        name: 'Facebook Pixel',
      },
      // Hotjar
      hotjar: {
        patterns: [
          /static\.hotjar\.com/i,
          /script\.hotjar\.com/i,
          /_hjSafeContext/,
          /hjSafeContext/,
        ],
        name: 'Hotjar',
      },
      // Microsoft Clarity
      clarity: {
        patterns: [
          /clarity\.ms/i,
          /window\.clarity/,
        ],
        name: 'Microsoft Clarity',
      },
      // Everflow
      everflow: {
        patterns: [
          /everflow\.js/i,
          /EF\.conversion/,
          /window\.EF/,
        ],
        name: 'Everflow',
      },
    };
  }

  /**
   * 检查脚本是否匹配追踪模式
   */
  matchesTrackingPattern(content, src = '') {
    const allContent = `${content} ${src}`;
    
    for (const [key, tracker] of Object.entries(this.trackingPatterns)) {
      for (const pattern of tracker.patterns) {
        if (pattern.test(allContent)) {
          return {
            matched: true,
            tracker: tracker.name,
            pattern: pattern.toString(),
          };
        }
      }
    }
    
    return { matched: false };
  }

  /**
   * 从HTML中删除追踪代码
   */
  async cleanHTML(html, removalList) {
    logger.info(`开始清理HTML，需要删除 ${removalList.length} 个脚本...`);
    
    this.removedScripts = [];
    this.modifiedElements = [];

    const $ = cheerio.load(html);
    let removedCount = 0;

    // 按脚本ID创建删除映射
    const removalMap = new Map();
    removalList.forEach(item => {
      removalMap.set(item.script.id, item);
    });

    // 第一步：基于规则删除明确的追踪代码（如 GTM）
    logger.info('第一步：基于规则删除追踪代码...');
    $('script').each((index, element) => {
      const $script = $(element);
      const src = $script.attr('src') || '';
      const content = $script.html() || '';

      // 检查是否匹配追踪模式
      const matchResult = this.matchesTrackingPattern(content, src);
      
      if (matchResult.matched) {
        this.removedScripts.push({
          scriptId: `rule_based_${index}`,
          tag: 'script',
          src: src.substring(0, 100),
          content: content.substring(0, 100),
          reason: 'rule_based_tracking',
          tracker: matchResult.tracker,
          pattern: matchResult.pattern,
        });
        $script.remove();
        removedCount++;
        logger.debug(`删除追踪代码 (规则匹配): ${matchResult.tracker}`);
      }
    });

    // 第二步：处理 AI 识别的脚本
    logger.info('第二步：删除 AI 识别的追踪代码...');
    $('script').each((index, element) => {
      const $script = $(element);
      const src = $script.attr('src');
      const content = $script.html();

      let matched = false;
      let matchedScriptId = null;
      let matchedRemovalItem = null;

      // 查找匹配的删除项
      for (const [scriptId, removalItem] of removalMap.entries()) {
        const script = removalItem.script;
        
        // 匹配外部脚本
        if (script.type === 'external' && src && script.originalSrc === src) {
          matched = true;
          matchedScriptId = scriptId;
          matchedRemovalItem = removalItem;
          // 外部脚本也从 map 中移除，避免重复匹配
          removalMap.delete(scriptId);
          break;
        }
        
        // 匹配内联脚本 - 使用更宽松的匹配策略
        if (script.type === 'inline' && content) {
          const normalizedContent = content.trim().replace(/\s+/g, ' ');
          const normalizedScriptContent = script.content.trim().replace(/\s+/g, ' ');
          
          if (normalizedContent === normalizedScriptContent) {
            matched = true;
            matchedScriptId = scriptId;
            matchedRemovalItem = removalItem;
            // 找到匹配后，从 map 中移除，避免重复匹配
            removalMap.delete(scriptId);
            break;
          }
        }
      }

      // 如果找到匹配，删除该脚本
      if (matched) {
        this.removeElement($, $script, matchedScriptId, matchedRemovalItem);
        removedCount++;
      }
    });

    // 处理内联事件处理器
    const eventAttributes = [
      'onclick', 'onload', 'onerror', 'onmouseover', 'onmouseout',
      'onchange', 'onsubmit', 'onfocus', 'onblur', 'onkeydown', 'onkeyup'
    ];

    eventAttributes.forEach(attr => {
      $(`[${attr}]`).each((index, element) => {
        const $element = $(element);
        const content = $element.attr(attr);

        // 查找匹配的删除项
        for (const [scriptId, removalItem] of removalMap.entries()) {
          const script = removalItem.script;
          
          if (script.type === 'inline_event' && 
              script.location.attribute === attr && 
              content === script.content) {
            $element.removeAttr(attr);
            this.modifiedElements.push({
              scriptId,
              element: element.name,
              attribute: attr,
              originalValue: content,
              action: 'removed_attribute',
            });
            removedCount++;
            break;
          }
        }
      });
    });

    // 处理 javascript: 协议的链接
    $('a[href^="javascript:"]').each((index, element) => {
      const $element = $(element);
      const href = $element.attr('href');
      const content = href.replace(/^javascript:/i, '').trim();

      // 查找匹配的删除项
      for (const [scriptId, removalItem] of removalMap.entries()) {
        const script = removalItem.script;
        
        if (script.type === 'javascript_protocol' && content === script.content) {
          $element.attr('href', '#');
          this.modifiedElements.push({
            scriptId,
            element: 'a',
            attribute: 'href',
            originalValue: href,
            newValue: '#',
            action: 'modified_attribute',
          });
          removedCount++;
          break;
        }
      }
    });

    // 删除追踪相关的 iframe
    const trackingIframePatterns = [
      /googletagmanager\.com/i,
      /GTM-[A-Z0-9]+/,
      /everflow/i,
      /hotjar/i,
      /hjSafeContext/i,
      /cloudflare.*beacon/i,
      /facebook.*tr/i,
      /doubleclick/i,
      /google.*conversion/i,
      /clarity/i,
      /analytics/i,
      /tracking/i,
      /pixel/i,
      /beacon/i,
    ];

    $('iframe').each((index, element) => {
      const $iframe = $(element);
      const id = $iframe.attr('id') || '';
      const src = $iframe.attr('src') || '';
      const srcdoc = $iframe.attr('srcdoc') || '';
      const title = $iframe.attr('title') || '';
      
      // 检查是否匹配追踪模式
      const allContent = `${id} ${src} ${srcdoc} ${title}`.toLowerCase();
      
      for (const pattern of trackingIframePatterns) {
        if (pattern.test(allContent)) {
          this.removedScripts.push({
            scriptId: `iframe_${index}`,
            tag: 'iframe',
            id,
            src: src.substring(0, 100),
            srcdoc: srcdoc.substring(0, 100),
            title,
            reason: 'tracking_iframe',
            pattern: pattern.toString(),
          });
          $iframe.remove();
          removedCount++;
          logger.debug(`删除追踪 iframe: ${id || src.substring(0, 50)}`);
          break;
        }
      }
    });

    // 删除包含追踪 iframe 的 noscript 标签
    $('noscript').each((index, element) => {
      const $noscript = $(element);
      const content = $noscript.html() || '';
      
      // 检查 noscript 内容是否包含追踪代码
      for (const pattern of trackingIframePatterns) {
        if (pattern.test(content)) {
          this.removedScripts.push({
            scriptId: `noscript_${index}`,
            tag: 'noscript',
            content: content.substring(0, 100),
            reason: 'tracking_noscript',
            pattern: pattern.toString(),
          });
          $noscript.remove();
          removedCount++;
          logger.debug(`删除追踪 noscript 标签`);
          break;
        }
      }
    });

    const cleanedHtml = $.html();
    
    logger.success(`清理完成: 删除了 ${removedCount} 个追踪代码`);
    logger.info(`  - 删除的脚本标签: ${this.removedScripts.length}`);
    logger.info(`  - 修改的元素: ${this.modifiedElements.length}`);

    return {
      html: cleanedHtml,
      removedCount,
      removedScripts: this.removedScripts,
      modifiedElements: this.modifiedElements,
    };
  }

  /**
   * 删除元素并记录
   */
  removeElement($, $element, scriptId, removalItem) {
    const elementInfo = {
      scriptId,
      tag: $element.prop('tagName'),
      src: $element.attr('src'),
      type: $element.attr('type'),
      content: $element.html()?.substring(0, 100),
      reason: removalItem.reason,
      aiAnalysis: removalItem.aiAnalysis,
    };

    $element.remove();
    this.removedScripts.push(elementInfo);
  }

  /**
   * 保存清理后的HTML
   */
  async saveCleanedHTML(cleanedHtml, originalPageDir, outputDir) {
    // 创建输出目录
    const pageName = path.basename(originalPageDir);
    const cleanedPageDir = path.join(outputDir, pageName);
    await fs.ensureDir(cleanedPageDir);

    // 保存清理后的HTML
    const htmlPath = path.join(cleanedPageDir, 'index.html');
    await fs.writeFile(htmlPath, cleanedHtml, 'utf-8');

    // 复制资源文件
    const resourcesDir = path.join(originalPageDir, 'resources');
    if (await fs.pathExists(resourcesDir)) {
      const cleanedResourcesDir = path.join(cleanedPageDir, 'resources');
      await fs.copy(resourcesDir, cleanedResourcesDir);
      logger.info('资源文件已复制');
    }

    // 保存清理日志
    const logPath = path.join(cleanedPageDir, 'cleaning_log.json');
    await fs.writeJSON(logPath, {
      timestamp: new Date().toISOString(),
      removedCount: this.removedScripts.length + this.modifiedElements.length,
      removedScripts: this.removedScripts,
      modifiedElements: this.modifiedElements,
    }, { spaces: 2 });

    logger.success(`清理后的页面已保存: ${cleanedPageDir}`);

    return {
      cleanedPageDir,
      htmlPath,
      logPath,
    };
  }

  /**
   * 生成清理报告
   */
  generateCleaningReport() {
    return {
      timestamp: new Date().toISOString(),
      summary: {
        totalRemoved: this.removedScripts.length + this.modifiedElements.length,
        removedScripts: this.removedScripts.length,
        modifiedElements: this.modifiedElements.length,
      },
      removedScripts: this.removedScripts,
      modifiedElements: this.modifiedElements,
      byType: this.groupByType(),
      byVendor: this.groupByVendor(),
    };
  }

  /**
   * 按类型分组
   */
  groupByType() {
    const groups = {};
    
    this.removedScripts.forEach(script => {
      if (script.aiAnalysis && script.aiAnalysis.type) {
        const type = script.aiAnalysis.type;
        groups[type] = (groups[type] || 0) + 1;
      }
    });

    return groups;
  }

  /**
   * 按供应商分组
   */
  groupByVendor() {
    const groups = {};
    
    this.removedScripts.forEach(script => {
      if (script.aiAnalysis && script.aiAnalysis.vendor) {
        const vendor = script.aiAnalysis.vendor;
        groups[vendor] = (groups[vendor] || 0) + 1;
      }
    });

    return groups;
  }
}

export default HTMLCleaner;
