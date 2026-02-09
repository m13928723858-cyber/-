/**
 * 内部导航链接修复器
 * 自动识别并修复内部导航链接，使其能够正确跳转到页面内的目标区域
 */

import { parse } from 'node-html-parser';
import { Logger } from '../utils/logger.js';

const logger = new Logger('InternalNavFixer');

export class InternalNavFixer {
  constructor() {
    this.fixedCount = 0;
  }

  /**
   * 修复 HTML 中的内部导航链接
   * 1. 识别带有 id 的导航链接（href="#"）
   * 2. 根据链接文本或 id 推测目标区域
   * 3. 为目标区域添加 id
   * 4. 更新链接的 href 指向目标 id
   * 
   * @param {string} html - HTML 内容
   * @returns {Object} - { html: 修复后的HTML, stats: 统计信息 }
   */
  fixInternalNavLinks(html) {
    logger.info('修复内部导航链接...');
    this.fixedCount = 0;

    const root = parse(html);
    
    // 查找所有 href="#" 的链接
    const hashLinks = root.querySelectorAll('a[href="#"]');
    
    logger.info(`找到 ${hashLinks.length} 个 href="#" 的链接`);

    let fixedCount = 0;
    const navigationMappings = [];

    hashLinks.forEach((link) => {
      const linkId = link.getAttribute('id');
      const linkText = link.text.trim();
      const classes = link.getAttribute('class') || '';
      
      // 只处理有 id 的导航链接（通常是菜单项）
      if (!linkId) {
        logger.debug(`跳过无 id 的链接: "${linkText}"`);
        return;
      }

      logger.debug(`分析导航链接: id="${linkId}", text="${linkText}"`);

      // 根据链接 id 或文本推测目标区域
      const targetInfo = this.findTargetSection(root, linkId, linkText);
      
      if (targetInfo) {
        navigationMappings.push({
          linkId,
          linkText,
          targetSelector: targetInfo.selector,
          targetId: targetInfo.id,
          targetElement: targetInfo.element
        });
        
        logger.info(`✓ 找到目标: ${linkId} -> ${targetInfo.selector}`);
      } else {
        logger.warn(`✗ 未找到目标: ${linkId} (${linkText})`);
      }
    });

    // 应用修复
    for (const mapping of navigationMappings) {
      try {
        // 1. 更新链接的 href
        const link = root.querySelector(`a#${mapping.linkId}`);
        if (link) {
          link.setAttribute('href', `#${mapping.targetId}`);
          logger.debug(`  更新链接: #${mapping.linkId} -> #${mapping.targetId}`);
        }
        
        // 2. 为目标区域添加 id
        if (mapping.targetElement) {
          mapping.targetElement.setAttribute('id', mapping.targetId);
          logger.debug(`  添加 id: ${mapping.targetSelector} -> #${mapping.targetId}`);
        }
        
        fixedCount++;
      } catch (error) {
        logger.warn(`修复失败: ${mapping.linkId} - ${error.message}`);
      }
    }

    const stats = {
      totalHashLinks: hashLinks.length,
      fixedLinks: fixedCount,
      mappings: navigationMappings.map(m => ({
        linkId: m.linkId,
        linkText: m.linkText,
        targetId: m.targetId
      }))
    };

    logger.success(`修复完成: ${fixedCount}/${hashLinks.length} 个链接`);

    return {
      html: root.toString(),
      stats,
    };
  }

  /**
   * 根据链接 id 或文本查找目标区域
   * @param {HTMLElement} root - HTML 根元素
   * @param {string} linkId - 链接的 id
   * @param {string} linkText - 链接的文本
   * @returns {Object|null} - { selector, id, element } 或 null
   */
  findTargetSection(root, linkId, linkText) {
    // 定义常见的导航模式
    const patterns = [
      // 模式 1: 基于链接 id 的关键词匹配
      {
        linkIdPattern: /review/i,
        targetSelectors: ['section.sec4', 'section[class*="review"]', '#reviews', '.reviews-section'],
        generateId: () => 'reviews-section'
      },
      {
        linkIdPattern: /why|about|feature/i,
        targetSelectors: ['section.secureAr', 'section.sec3', 'section[class*="feature"]', '#features'],
        generateId: () => 'why-section'
      },
      {
        linkIdPattern: /contact/i,
        targetSelectors: ['section.contact', 'footer', '#contact'],
        generateId: () => 'contact-section'
      },
      {
        linkIdPattern: /faq|question/i,
        targetSelectors: ['section.sec9', 'section[class*="faq"]', '#faq'],
        generateId: () => 'faq-section'
      },
      {
        linkIdPattern: /price|pricing/i,
        targetSelectors: ['section[class*="price"]', '#pricing'],
        generateId: () => 'pricing-section'
      },
      
      // 模式 2: 基于链接文本的关键词匹配
      {
        linkTextPattern: /review/i,
        targetSelectors: ['section.sec4', 'section[class*="review"]'],
        generateId: () => 'reviews-section'
      },
      {
        linkTextPattern: /why|about|feature/i,
        targetSelectors: ['section.secureAr', 'section.sec3'],
        generateId: () => 'features-section'
      },
      {
        linkTextPattern: /contact/i,
        targetSelectors: ['footer', 'section.contact'],
        generateId: () => 'contact-section'
      },
      {
        linkTextPattern: /faq|question/i,
        targetSelectors: ['section.sec9', 'section[class*="faq"]'],
        generateId: () => 'faq-section'
      }
    ];

    // 尝试匹配模式
    for (const pattern of patterns) {
      // 检查链接 id 是否匹配
      if (pattern.linkIdPattern && pattern.linkIdPattern.test(linkId)) {
        for (const selector of pattern.targetSelectors) {
          const element = root.querySelector(selector);
          if (element) {
            return {
              selector,
              id: pattern.generateId(),
              element
            };
          }
        }
      }
      
      // 检查链接文本是否匹配
      if (pattern.linkTextPattern && pattern.linkTextPattern.test(linkText)) {
        for (const selector of pattern.targetSelectors) {
          const element = root.querySelector(selector);
          if (element) {
            return {
              selector,
              id: pattern.generateId(),
              element
            };
          }
        }
      }
    }

    // 如果没有匹配到模式，尝试通过文本内容查找
    return this.findByTextContent(root, linkText);
  }

  /**
   * 通过文本内容查找目标区域
   * @param {HTMLElement} root - HTML 根元素
   * @param {string} linkText - 链接文本
   * @returns {Object|null} - { selector, id, element } 或 null
   */
  findByTextContent(root, linkText) {
    // 查找所有 section 元素
    const sections = root.querySelectorAll('section');
    
    for (const section of sections) {
      const sectionText = section.text;
      const h2 = section.querySelector('h2');
      const h3 = section.querySelector('h3');
      
      // 检查标题是否包含链接文本的关键词
      const keywords = linkText.toLowerCase().split(/\s+/);
      
      for (const keyword of keywords) {
        if (keyword.length < 3) continue; // 跳过太短的词
        
        if (h2 && h2.text.toLowerCase().includes(keyword)) {
          const className = section.getAttribute('class') || 'section';
          return {
            selector: `section.${className.split(' ')[0]}`,
            id: `${keyword}-section`,
            element: section
          };
        }
        
        if (h3 && h3.text.toLowerCase().includes(keyword)) {
          const className = section.getAttribute('class') || 'section';
          return {
            selector: `section.${className.split(' ')[0]}`,
            id: `${keyword}-section`,
            element: section
          };
        }
      }
    }

    return null;
  }
}
