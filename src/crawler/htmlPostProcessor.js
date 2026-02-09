/**
 * HTML后处理器
 * 修复爬取后的HTML中的常见问题
 */

import { fixUIComponents } from '../analyzer/uiComponentFixer.js';
import { Logger } from '../utils/logger.js';

const logger = new Logger('HTML-POST');

/**
 * 修复Bootstrap手风琴
 * 添加缺失的data-bs-toggle和data-bs-target属性
 */
export function fixBootstrapAccordion(html) {
  // 修复手风琴按钮
  let fixedHtml = html.replace(
    /<button\s+class="accordion-button([^"]*)"([^>]*?)aria-controls="([^"]+)"([^>]*)>/g,
    (match, classes, beforeAttrs, targetId, afterAttrs) => {
      // 检查是否已有data-bs-toggle和data-bs-target
      if (match.includes('data-bs-toggle') && match.includes('data-bs-target')) {
        return match;
      }
      
      // 添加缺失的属性
      return `<button class="accordion-button${classes}"${beforeAttrs}data-bs-toggle="collapse" data-bs-target="#${targetId}" aria-controls="${targetId}"${afterAttrs}>`;
    }
  );
  
  return fixedHtml;
}

/**
 * 修复Bootstrap模态框
 * 添加缺失的data-bs-toggle和data-bs-target属性
 */
export function fixBootstrapModal(html) {
  // 修复模态框触发按钮
  let fixedHtml = html.replace(
    /<button([^>]*?)data-target="#([^"]+)"([^>]*)>/g,
    (match, beforeAttrs, targetId, afterAttrs) => {
      if (match.includes('data-bs-toggle') && match.includes('data-bs-target')) {
        return match;
      }
      
      // 将旧的data-target转换为data-bs-target
      return `<button${beforeAttrs}data-bs-toggle="modal" data-bs-target="#${targetId}"${afterAttrs}>`;
    }
  );
  
  return fixedHtml;
}

/**
 * 修复Bootstrap下拉菜单
 */
export function fixBootstrapDropdown(html) {
  let fixedHtml = html.replace(
    /<button([^>]*?)class="([^"]*dropdown-toggle[^"]*)"([^>]*)>/g,
    (match, beforeAttrs, classes, afterAttrs) => {
      if (match.includes('data-bs-toggle')) {
        return match;
      }
      
      return `<button${beforeAttrs}class="${classes}" data-bs-toggle="dropdown"${afterAttrs}>`;
    }
  );
  
  return fixedHtml;
}

/**
 * 修复Bootstrap标签页
 */
export function fixBootstrapTabs(html) {
  let fixedHtml = html.replace(
    /<button([^>]*?)data-bs-target="#([^"]+)"([^>]*?)role="tab"([^>]*)>/g,
    (match, beforeAttrs, targetId, middleAttrs, afterAttrs) => {
      if (match.includes('data-bs-toggle')) {
        return match;
      }
      
      return `<button${beforeAttrs}data-bs-toggle="tab" data-bs-target="#${targetId}"${middleAttrs}role="tab"${afterAttrs}>`;
    }
  );
  
  return fixedHtml;
}

/**
 * 应用所有HTML修复
 */
export async function postProcessHTML(html) {
  try {
    logger.info('开始HTML后处理...');
    
    let processedHtml = html;
    
    // 应用Bootstrap组件修复
    processedHtml = fixBootstrapAccordion(processedHtml);
    processedHtml = fixBootstrapModal(processedHtml);
    processedHtml = fixBootstrapDropdown(processedHtml);
    processedHtml = fixBootstrapTabs(processedHtml);
    
    // 应用UI组件修复（手风琴交互、图片尺寸等）
    processedHtml = await fixUIComponents(processedHtml);
    
    logger.success('✓ HTML后处理完成');
    
    return processedHtml;
  } catch (error) {
    logger.error('HTML后处理出错:', error);
    return html;
  }
}
