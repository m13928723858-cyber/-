import { Logger } from '../utils/logger.js';

const logger = new Logger('PICTURE-FIXER');

/**
 * 修复 <picture> 标签中的响应式图片问题
 * 将所有 <source> 的 srcset 指向同一个已下载的图片
 */
export class PictureSourceFixer {
  /**
   * 修复 HTML 中的 <picture> 标签
   * @param {string} html - HTML 内容
   * @returns {Object} - { html: 修复后的HTML, fixedCount: 修复数量 }
   */
  static fixPictureSources(html) {
    logger.info('开始修复 <picture> 标签中的响应式图片...');
    
    let fixedCount = 0;
    
    // 正则匹配 <picture> 标签块
    const pictureRegex = /<picture[^>]*>([\s\S]*?)<\/picture>/g;
    
    const fixedHtml = html.replace(pictureRegex, (pictureBlock) => {
      // 提取 <img> 的 src
      const imgMatch = pictureBlock.match(/<img[^>]+src=["']([^"']+)["']/);
      if (!imgMatch) return pictureBlock;
      
      const imgSrc = imgMatch[1];
      
      // 策略1: 如果 <img> 已经是本地资源，用它来修复所有 <source>
      if (imgSrc.startsWith('resources/')) {
        let blockFixedCount = 0;
        
        // 替换所有 <source> 的 srcset
        const fixedBlock = pictureBlock.replace(
          /<source([^>]+)srcset=["']([^"']+)["']/g,
          (match, attrs, srcset) => {
            // 如果 srcset 不是本地路径，则替换
            if (!srcset.startsWith('resources/')) {
              logger.debug(`  ✓ 替换 <source>: ${srcset} -> ${imgSrc}`);
              blockFixedCount++;
              fixedCount++;
              return `<source${attrs}srcset="${imgSrc}"`;
            }
            return match;
          }
        );
        
        if (blockFixedCount > 0) {
          logger.debug(`  修复了 ${blockFixedCount} 个 <source> 标签`);
        }
        
        return fixedBlock;
      }
      
      // 策略2: 如果 <img> 不是本地资源，查找 <picture> 中是否有已下载的 <source>
      // 提取所有 <source> 的 srcset
      const sourceMatches = [...pictureBlock.matchAll(/<source[^>]+srcset=["']([^"']+)["']/g)];
      
      // 查找第一个本地资源
      let localResource = null;
      for (const match of sourceMatches) {
        const srcset = match[1];
        if (srcset.startsWith('resources/')) {
          localResource = srcset;
          break;
        }
      }
      
      // 如果找到了本地资源，用它来修复所有未下载的资源
      if (localResource) {
        logger.debug(`  找到本地资源: ${localResource}`);
        let blockFixedCount = 0;
        
        let fixedBlock = pictureBlock;
        
        // 替换所有未下载的 <source>
        fixedBlock = fixedBlock.replace(
          /<source([^>]+)srcset=["']([^"']+)["']/g,
          (match, attrs, srcset) => {
            if (!srcset.startsWith('resources/')) {
              logger.debug(`  ✓ 替换 <source>: ${srcset} -> ${localResource}`);
              blockFixedCount++;
              fixedCount++;
              return `<source${attrs}srcset="${localResource}"`;
            }
            return match;
          }
        );
        
        // 替换 <img> 的 src
        if (!imgSrc.startsWith('resources/')) {
          fixedBlock = fixedBlock.replace(
            /<img([^>]+)src=["']([^"']+)["']/,
            (match, attrs, src) => {
              logger.debug(`  ✓ 替换 <img>: ${src} -> ${localResource}`);
              blockFixedCount++;
              fixedCount++;
              return `<img${attrs}src="${localResource}"`;
            }
          );
        }
        
        if (blockFixedCount > 0) {
          logger.debug(`  修复了 ${blockFixedCount} 个标签`);
        }
        
        return fixedBlock;
      }
      
      // 如果没有找到任何本地资源，保持原样
      return pictureBlock;
    });
    
    if (fixedCount > 0) {
      logger.success(`✅ 已修复 ${fixedCount} 个标签`);
    } else {
      logger.info('ℹ️  没有需要修复的 <picture> 标签');
    }
    
    return {
      html: fixedHtml,
      fixedCount,
    };
  }
}
