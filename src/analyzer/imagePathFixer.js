import { Logger } from '../utils/logger.js';
import fs from 'fs-extra';
import path from 'path';

const logger = new Logger('IMAGE-PATH-FIXER');

/**
 * 修复 HTML 中错误的图片路径
 * 根据 metadata.json 中已下载的图片，修正 HTML 中的错误路径
 */
export class ImagePathFixer {
  /**
   * 修复 HTML 中的图片路径
   * @param {string} html - HTML 内容
   * @param {string} outputDir - 输出目录（包含 metadata.json）
   * @returns {Object} - { html: 修复后的HTML, fixedCount: 修复数量 }
   */
  static async fixImagePaths(html, outputDir) {
    logger.info('开始修复错误的图片路径...');
    
    const metadataPath = path.join(outputDir, 'metadata.json');
    
    // 检查 metadata.json 是否存在
    if (!await fs.pathExists(metadataPath)) {
      logger.warn('未找到 metadata.json，跳过图片路径修复');
      return { html, fixedCount: 0 };
    }
    
    // 读取 metadata
    const metadata = await fs.readJson(metadataPath);
    
    // 构建映射：原始路径 -> 本地路径
    const imageMap = new Map();
    
    for (const resource of metadata.resources) {
      if (resource.type === 'image' && resource.url.includes('/images/')) {
        // 提取相对路径
        const match = resource.url.match(/\/images\/([^?]+)/);
        if (match) {
          const relativePath = `images/${match[1]}`;
          const localPath = resource.localPath.replace(/\\/g, '/');
          imageMap.set(relativePath, localPath);
        }
      }
    }
    
    logger.info(`找到 ${imageMap.size} 个已下载的图片映射`);
    
    // 查找 HTML 中所有 images/ 开头的路径
    const imageRegex = /(?:src|srcset)=["'](images\/[^"']+)["']/g;
    const toFix = [];
    let match;
    
    while ((match = imageRegex.exec(html)) !== null) {
      const imagePath = match[1];
      
      // 如果已经有映射，跳过
      if (imageMap.has(imagePath)) {
        continue;
      }
      
      // 尝试修正路径
      const correctedPath = this.correctImagePath(imagePath);
      
      if (correctedPath !== imagePath && imageMap.has(correctedPath)) {
        toFix.push({ 
          original: imagePath, 
          corrected: correctedPath,
          localPath: imageMap.get(correctedPath)
        });
      }
    }
    
    if (toFix.length === 0) {
      logger.info('没有需要修复的图片路径');
      return { html, fixedCount: 0 };
    }
    
    logger.info(`发现 ${toFix.length} 个错误的图片路径`);
    
    let fixedCount = 0;
    
    for (const { original, corrected, localPath } of toFix) {
      // 替换所有出现的地方
      const escapedOriginal = original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex1 = new RegExp(`src=["']${escapedOriginal}["']`, 'g');
      const regex2 = new RegExp(`srcset=["']${escapedOriginal}["']`, 'g');
      
      const before = html;
      html = html.replace(regex1, `src="${localPath}"`);
      html = html.replace(regex2, `srcset="${localPath}"`);
      
      if (html !== before) {
        logger.debug(`  ✓ 修正: ${original} -> ${localPath}`);
        fixedCount++;
      }
    }
    
    if (fixedCount > 0) {
      logger.success(`✅ 已修复 ${fixedCount} 个错误的图片路径`);
    }
    
    return {
      html,
      fixedCount,
    };
  }
  
  /**
   * 尝试修正错误的图片路径
   * @param {string} imagePath - 原始图片路径
   * @returns {string} - 修正后的路径
   */
  static correctImagePath(imagePath) {
    let corrected = imagePath;
    
    // 修正1: 去掉重复的扩展名 (.png.png -> .png)
    corrected = corrected.replace(/(\.\w+)\1$/, '$1');
    
    // 修正2: 去掉多余的扩展名 (.jpg.webp -> .jpg 或 .webp)
    // 这里保留第一个扩展名
    corrected = corrected.replace(/(\.\w+)\.(\w+)$/, '$1');
    
    return corrected;
  }
}
