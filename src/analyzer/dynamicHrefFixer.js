import * as cheerio from 'cheerio';
import { Logger } from '../utils/logger.js';

const logger = new Logger('DYNAMIC-HREF-FIXER');

/**
 * 修复动态 href 覆盖问题
 * 某些网站使用 JavaScript 动态设置链接，会覆盖我们替换的 href
 */
export class DynamicHrefFixer {
  constructor() {
    this.fixedCount = 0;
  }

  /**
   * 修复 HTML 中的动态 href 覆盖代码
   */
  fixDynamicHrefOverride(html, targetUrl = 'https://simplehonestreview.com/cf/click/1') {
    logger.info('开始修复动态 href 覆盖问题...');
    
    const $ = cheerio.load(html);
    this.fixedCount = 0;

    // 查找所有内联脚本
    $('script:not([src])').each((index, element) => {
      const $script = $(element);
      let content = $script.html();

      if (!content) return;

      // 检查是否包含覆盖 href 的代码
      const hasHrefOverride = this.detectHrefOverride(content);

      if (hasHrefOverride) {
        logger.debug(`发现动态 href 覆盖代码 (脚本 ${index + 1})`);
        
        const fixedContent = this.fixScriptContent(content, targetUrl);
        
        if (fixedContent !== content) {
          $script.html(fixedContent);
          this.fixedCount++;
          logger.success(`✓ 已修复脚本 ${index + 1}`);
        }
      }
    });

    const fixedHtml = $.html();
    
    if (this.fixedCount > 0) {
      logger.success(`修复完成: 共修复 ${this.fixedCount} 处动态 href 覆盖代码`);
    } else {
      logger.info('未发现需要修复的动态 href 覆盖代码');
    }

    return {
      html: fixedHtml,
      fixedCount: this.fixedCount,
    };
  }

  /**
   * 检测是否包含 href 覆盖代码
   */
  detectHrefOverride(content) {
    const patterns = [
      /campaign\.getSuccessUrl/,
      /\.href\s*=\s*campaign\.getSuccessUrl/,
      /a\.href\s*=\s*campaign\.getSuccessUrl/,
      /window\.location\.href\s*=.*successURL/,
      /location\.href\s*=.*successURL/,
    ];

    return patterns.some(pattern => pattern.test(content));
  }

  /**
   * 修复脚本内容
   */
  fixScriptContent(content, targetUrl) {
    let fixedContent = content;

    // 1. 注释掉 successURL 赋值
    fixedContent = fixedContent.replace(
      /(\s*)(successURL\s*=\s*["']\/[^"']+["'];)/g,
      '$1// $2 // 已禁用，使用固定跳转链接'
    );

    // 2. 注释掉简单的 forEach 设置 href 的代码（单行）
    fixedContent = fixedContent.replace(
      /(\s*)(document\.querySelectorAll\([^)]+\)\.forEach\([^{]+\{[^}]*a\.href\s*=\s*campaign\.getSuccessUrl[^}]+\}\);)/g,
      '$1// $2 // 已禁用，使用固定跳转链接'
    );

    // 3. 处理多行的 forEach 代码
    fixedContent = fixedContent.replace(
      /(\s*)(document\.querySelectorAll\([^)]+\)\.forEach\(\([^)]+\)\s*=>\s*\{[\s\S]*?a\.href\s*=\s*campaign\.getSuccessUrl\([^)]+\);[\s\S]*?\}\);)/g,
      (match, indent, code) => {
        // 将每一行都注释掉
        const commented = code.split('\n').map(line => '// ' + line).join('\n');
        return indent + commented + ' // 已禁用，使用固定跳转链接';
      }
    );

    // 4. 添加固定跳转链接代码（如果还没有）
    if (fixedContent !== content && !fixedContent.includes('确保所有按钮使用固定的跳转链接')) {
      // 在注释掉的代码后添加新的固定链接代码
      fixedContent = fixedContent.replace(
        /(\/\/[^\n]*已禁用，使用固定跳转链接)/,
        `$1
      
      // 确保所有按钮使用固定的跳转链接
      document.querySelectorAll(".new-common-buttton, a[href*='select'], a.order-button, a.checkout-button").forEach((a) => {
        if (a.href && !a.href.includes('#')) {
          a.href = "${targetUrl}";
        }
      });`
      );
    }

    return fixedContent;
  }

  /**
   * 生成修复报告
   */
  generateReport() {
    return {
      timestamp: new Date().toISOString(),
      fixedCount: this.fixedCount,
    };
  }
}

export default DynamicHrefFixer;
