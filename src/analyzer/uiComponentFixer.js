/**
 * UI组件修复器
 * 自动修复常见的UI组件问题，包括手风琴、图片显示等
 */

import * as cheerio from 'cheerio';
import { Logger } from '../utils/logger.js';

const logger = new Logger('UI-FIXER');

/**
 * 修复手风琴功能
 * 为手风琴添加必要的JavaScript交互代码
 */
export function fixAccordionInteraction($) {
  let fixed = false;
  
  // 查找所有手风琴容器（支持多种类名模式）
  const accordions = $('.accordion, [class*="accordion"], .js-accordion').filter((i, el) => {
    const $el = $(el);
    // 确保是真正的手风琴容器（包含多个item）
    const items = $el.find('.accordion-item, [class*="accordion-item"], [class*="accordion__item"]');
    return items.length > 0;
  });
  
  if (accordions.length === 0) {
    return { fixed: false, count: 0 };
  }
  
  logger.info(`找到 ${accordions.length} 个手风琴组件`);
  
  // 为每个手风琴添加交互脚本
  accordions.each((i, accordion) => {
    const $accordion = $(accordion);
    const accordionId = $accordion.attr('id') || `accordion-${i}`;
    
    // 确保手风琴有ID
    if (!$accordion.attr('id')) {
      $accordion.attr('id', accordionId);
    }
    
    // 查找所有手风琴项（支持多种类名）
    const items = $accordion.find('.accordion-item, [class*="accordion-item"], [class*="accordion__item"]');
    
    items.each((j, item) => {
      const $item = $(item);
      // 查找按钮（支持多种类名）
      const $button = $item.find('.accordion-button, [class*="accordion-button"], [class*="accordion__header"]').first();
      // 查找内容面板（支持多种类名）
      const $collapse = $item.find('.accordion-collapse, [class*="accordion-collapse"], [class*="accordion__panel"]').first();
      
      if ($button.length && $collapse.length) {
        // 确保collapse有ID
        let collapseId = $collapse.attr('id');
        if (!collapseId) {
          collapseId = `collapse-${accordionId}-${j}`;
          $collapse.attr('id', collapseId);
        }
        
        // 设置button的data属性
        $button.attr('data-accordion-toggle', 'true');
        $button.attr('data-accordion-target', `#${collapseId}`);
        // 默认设置为关闭状态
        $button.attr('aria-expanded', 'false');
        $button.attr('aria-controls', collapseId);
        // 添加collapsed类
        if (!$button.hasClass('collapsed')) {
          $button.addClass('collapsed');
        }
        
        // 设置collapse的data属性
        $collapse.attr('data-accordion-parent', `#${accordionId}`);
        // 不要设置内联样式，让CSS和JavaScript控制
        // 移除可能存在的内联display样式
        if ($collapse.attr('style')) {
          const style = $collapse.attr('style');
          const newStyle = style.replace(/display\s*:\s*[^;]+;?/gi, '').trim();
          if (newStyle) {
            $collapse.attr('style', newStyle);
          } else {
            $collapse.removeAttr('style');
          }
        }
        $collapse.removeClass('show');
        
        fixed = true;
      }
    });
  });
  
  // 添加手风琴交互脚本（如果还没有）
  if (fixed) {
    // 检查是否已经有手风琴脚本
    const currentHtml = $.html();
    if (currentHtml.includes('手风琴交互功能')) {
      logger.info('手风琴脚本已存在，跳过添加');
      return { fixed: true, count: accordions.length };
    }
    
    const accordionScript = `
<style>
/* 手风琴样式 */
.js-accordion__panel {
  overflow: hidden;
  transition: max-height 0.3s ease;
}
</style>
<script>
(function() {
  // 手风琴交互功能
  document.addEventListener('DOMContentLoaded', function() {
    console.log('初始化手风琴功能...');
    
    // 查找所有手风琴容器
    const accordions = document.querySelectorAll('.js-accordion');
    
    accordions.forEach(function(accordion) {
      // 查找所有手风琴项
      const items = accordion.querySelectorAll('.js-accordion__item');
      
      items.forEach(function(item) {
        const header = item.querySelector('.accordion__header');
        const panel = item.querySelector('.js-accordion__panel');
        
        if (!header || !panel) return;
        
        // 默认隐藏面板
        panel.style.display = 'none';
        panel.style.overflow = 'hidden';
        
        // 添加点击事件
        header.addEventListener('click', function(e) {
          e.preventDefault();
          
          // 切换当前项的展开/收起状态
          const isOpen = item.classList.contains('accordion__item--is-open');
          
          if (isOpen) {
            // 收起
            item.classList.remove('accordion__item--is-open');
            panel.style.display = 'none';
          } else {
            // 展开
            item.classList.add('accordion__item--is-open');
            panel.style.display = 'block';
          }
        });
      });
    });
    
    console.log('手风琴功能初始化完成');
  });
})();
</script>`;
    
    // 在body结束标签前插入脚本
    const bodyCloseTag = $('body').length ? '</body>' : '</html>';
    const html = $.html();
    const insertPos = html.lastIndexOf(bodyCloseTag);
    
    if (insertPos !== -1) {
      const newHtml = html.slice(0, insertPos) + accordionScript + html.slice(insertPos);
      return { fixed: true, count: accordions.length, html: newHtml };
    }
  }
  
  return { fixed, count: accordions.length };
}

/**
 * 修复图片显示问题
 * 为缺少宽高属性的小图片添加合适的尺寸
 */
export function fixImageDimensions($) {
  let fixedCount = 0;
  
  // 查找所有img标签
  $('img').each((i, img) => {
    const $img = $(img);
    const width = $img.attr('width');
    const height = $img.attr('height');
    
    // 如果图片有1x1的尺寸，这通常是占位符或跟踪像素
    if (width === '1' && height === '1') {
      // 检查图片的class和alt来判断类型
      const alt = $img.attr('alt') || '';
      const className = $img.attr('class') || '';
      const src = $img.attr('src') || '';
      
      // DMCA徽章
      if (alt.toLowerCase().includes('dmca') || src.includes('dmca')) {
        $img.attr('width', '150');
        $img.attr('height', '30');
        $img.removeAttr('data-lazy-src');
        $img.removeAttr('data-srcset');
        $img.removeAttr('data-lazy-srcset');
        fixedCount++;
        logger.info(`修复DMCA徽章尺寸: ${src}`);
      }
      // 其他小图标/徽章
      else if (alt || className.includes('logo') || className.includes('badge') || className.includes('icon')) {
        // 根据上下文设置合适的尺寸
        if (className.includes('logo') || alt.toLowerCase().includes('logo')) {
          $img.attr('width', '150');
          $img.attr('height', '50');
        } else {
          $img.attr('width', '100');
          $img.attr('height', '100');
        }
        $img.removeAttr('data-lazy-src');
        $img.removeAttr('data-srcset');
        $img.removeAttr('data-lazy-srcset');
        fixedCount++;
        logger.info(`修复小图标尺寸: ${src}`);
      }
    }
    
    // 如果图片没有宽高属性，但有lazy-loading属性
    if (!width && !height) {
      const dataLazySrc = $img.attr('data-lazy-src') || $img.attr('data-src');
      if (dataLazySrc) {
        // 移除lazy-loading属性，使用实际src
        if (!$img.attr('src') || $img.attr('src').includes('placeholder')) {
          $img.attr('src', dataLazySrc);
        }
        $img.removeAttr('data-lazy-src');
        $img.removeAttr('data-src');
        $img.removeAttr('data-srcset');
        $img.removeAttr('data-lazy-srcset');
        fixedCount++;
        logger.info(`修复lazy-loading图片: ${dataLazySrc}`);
      }
    }
    
    // 移除可能导致问题的crossorigin属性（对于本地文件）
    if ($img.attr('crossorigin')) {
      $img.removeAttr('crossorigin');
    }
  });
  
  // 处理SVG图片的特殊情况
  $('img[src$=".svg"]').each((i, img) => {
    const $img = $(img);
    const alt = $img.attr('alt') || '';
    const className = $img.attr('class') || '';
    const src = $img.attr('src') || '';
    
    // 如果SVG图片没有尺寸，根据上下文添加
    if (!$img.attr('width') && !$img.attr('height')) {
      if (alt.toLowerCase().includes('ctrwow') || alt.toLowerCase().includes('built with') || src.includes('17d8d23a4751ea4e6d79dc1a5f447fb1')) {
        $img.attr('width', '166');
        $img.attr('height', '27');
        fixedCount++;
        logger.info(`修复CTRWow SVG尺寸: ${src}`);
      } else if (className.includes('logo')) {
        $img.attr('width', '150');
        $img.attr('height', '50');
        fixedCount++;
      }
    }
    
    // 移除crossorigin属性
    if ($img.attr('crossorigin')) {
      $img.removeAttr('crossorigin');
      logger.info(`移除crossorigin属性: ${src}`);
    }
  });
  
  return { fixed: fixedCount > 0, count: fixedCount };
}

/**
 * 修复picture标签中的source
 */
export function fixPictureSources($) {
  let fixedCount = 0;
  
  $('picture').each((i, picture) => {
    const $picture = $(picture);
    const $sources = $picture.find('source');
    const $img = $picture.find('img');
    
    $sources.each((j, source) => {
      const $source = $(source);
      
      // 修复data-srcset
      const dataSrcset = $source.attr('data-srcset') || $source.attr('data-lazy-srcset');
      if (dataSrcset && !$source.attr('srcset')) {
        $source.attr('srcset', dataSrcset);
        $source.removeAttr('data-srcset');
        $source.removeAttr('data-lazy-srcset');
        fixedCount++;
      }
    });
    
    // 确保img有src
    if ($img.length) {
      const dataSrc = $img.attr('data-src') || $img.attr('data-lazy-src');
      if (dataSrc && (!$img.attr('src') || $img.attr('src').includes('placeholder'))) {
        $img.attr('src', dataSrc);
        $img.removeAttr('data-src');
        $img.removeAttr('data-lazy-src');
        fixedCount++;
      }
    }
  });
  
  return { fixed: fixedCount > 0, count: fixedCount };
}

/**
 * 应用所有UI组件修复
 */
export async function fixUIComponents(html) {
  try {
    const $ = cheerio.load(html, {
      decodeEntities: false,
      xmlMode: false
    });
    
    logger.info('开始修复UI组件...');
    
    // 修复图片尺寸（先修复图片，因为这个不会改变HTML结构）
    const imageResult = fixImageDimensions($);
    if (imageResult.fixed) {
      logger.success(`✓ 修复了 ${imageResult.count} 个图片显示问题`);
    }
    
    // 修复picture标签
    const pictureResult = fixPictureSources($);
    if (pictureResult.fixed) {
      logger.success(`✓ 修复了 ${pictureResult.count} 个picture标签`);
    }
    
    // 修复手风琴（最后修复，因为需要插入脚本）
    const accordionResult = fixAccordionInteraction($);
    if (accordionResult.fixed) {
      logger.success(`✓ 修复了 ${accordionResult.count} 个手风琴组件`);
      if (accordionResult.html) {
        // 如果手风琴修复返回了新的HTML，使用它
        return accordionResult.html;
      }
    }
    
    return $.html();
  } catch (error) {
    logger.error('修复UI组件时出错:', error);
    return html;
  }
}

export default {
  fixUIComponents,
  fixAccordionInteraction,
  fixImageDimensions,
  fixPictureSources
};
