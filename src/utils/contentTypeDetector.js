import { Logger } from '../utils/logger.js';
import path from 'path';

const logger = new Logger('CONTENT-TYPE');

/**
 * 内容类型检测器
 * 根据 Content-Type 响应头和文件内容来确定正确的文件扩展名
 */
export class ContentTypeDetector {
  /**
   * MIME 类型到扩展名的映射
   */
  static MIME_TO_EXT = {
    // 图片
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/svg+xml': '.svg',
    'image/bmp': '.bmp',
    'image/x-icon': '.ico',
    'image/vnd.microsoft.icon': '.ico',
    'image/tiff': '.tiff',
    'image/avif': '.avif',
    
    // 视频
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/ogg': '.ogg',
    'video/quicktime': '.mov',
    'video/x-msvideo': '.avi',
    'video/x-flv': '.flv',
    'video/x-matroska': '.mkv',
    
    // 音频
    'audio/mpeg': '.mp3',
    'audio/ogg': '.ogg',
    'audio/wav': '.wav',
    'audio/webm': '.weba',
    'audio/aac': '.aac',
    'audio/flac': '.flac',
    
    // 字体
    'font/woff': '.woff',
    'font/woff2': '.woff2',
    'font/ttf': '.ttf',
    'font/otf': '.otf',
    'application/font-woff': '.woff',
    'application/font-woff2': '.woff2',
    'application/x-font-ttf': '.ttf',
    'application/x-font-otf': '.otf',
    'application/vnd.ms-fontobject': '.eot',
    
    // 文档
    'application/pdf': '.pdf',
    'application/zip': '.zip',
    'application/x-rar-compressed': '.rar',
    'application/x-7z-compressed': '.7z',
    'application/x-tar': '.tar',
    'application/gzip': '.gz',
    
    // Web
    'text/html': '.html',
    'text/css': '.css',
    'text/javascript': '.js',
    'application/javascript': '.js',
    'application/x-javascript': '.js',
    'application/json': '.json',
    'application/xml': '.xml',
    'text/xml': '.xml',
    
    // 其他
    'text/plain': '.txt',
    'application/octet-stream': '.bin',
  };

  /**
   * 文件魔数（文件头）到扩展名的映射
   */
  static MAGIC_NUMBERS = [
    // 图片
    { bytes: [0xFF, 0xD8, 0xFF], ext: '.jpg', mime: 'image/jpeg' },
    { bytes: [0x89, 0x50, 0x4E, 0x47], ext: '.png', mime: 'image/png' },
    { bytes: [0x47, 0x49, 0x46, 0x38], ext: '.gif', mime: 'image/gif' },
    { bytes: [0x52, 0x49, 0x46, 0x46], ext: '.webp', mime: 'image/webp' }, // RIFF (WebP)
    { bytes: [0x42, 0x4D], ext: '.bmp', mime: 'image/bmp' },
    { bytes: [0x00, 0x00, 0x01, 0x00], ext: '.ico', mime: 'image/x-icon' },
    
    // SVG (文本格式，检查开头)
    { text: '<?xml', contains: '<svg', ext: '.svg', mime: 'image/svg+xml' },
    { text: '<svg', ext: '.svg', mime: 'image/svg+xml' },
    
    // 视频
    { bytes: [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70], ext: '.mp4', mime: 'video/mp4' },
    { bytes: [0x1A, 0x45, 0xDF, 0xA3], ext: '.webm', mime: 'video/webm' },
    
    // 字体
    { bytes: [0x77, 0x4F, 0x46, 0x46], ext: '.woff', mime: 'font/woff' }, // wOFF
    { bytes: [0x77, 0x4F, 0x46, 0x32], ext: '.woff2', mime: 'font/woff2' }, // wOF2
    { bytes: [0x00, 0x01, 0x00, 0x00], ext: '.ttf', mime: 'font/ttf' },
    { bytes: [0x4F, 0x54, 0x54, 0x4F], ext: '.otf', mime: 'font/otf' }, // OTTO
    
    // 压缩文件
    { bytes: [0x50, 0x4B, 0x03, 0x04], ext: '.zip', mime: 'application/zip' },
    { bytes: [0x52, 0x61, 0x72, 0x21], ext: '.rar', mime: 'application/x-rar-compressed' },
    { bytes: [0x1F, 0x8B], ext: '.gz', mime: 'application/gzip' },
    
    // PDF
    { bytes: [0x25, 0x50, 0x44, 0x46], ext: '.pdf', mime: 'application/pdf' }, // %PDF
    
    // HTML
    { text: '<!DOCTYPE html', ext: '.html', mime: 'text/html' },
    { text: '<html', ext: '.html', mime: 'text/html' },
  ];

  /**
   * 从 Content-Type 响应头获取扩展名
   */
  static getExtFromContentType(contentType) {
    if (!contentType) return null;
    
    // 移除参数（如 charset）
    const mimeType = contentType.split(';')[0].trim().toLowerCase();
    
    return this.MIME_TO_EXT[mimeType] || null;
  }

  /**
   * 从文件内容检测扩展名
   */
  static getExtFromContent(buffer) {
    if (!buffer || buffer.length === 0) return null;
    
    // 转换为字节数组
    const bytes = Array.from(buffer.slice(0, 100)); // 只检查前100字节
    
    // 检查二进制魔数
    for (const magic of this.MAGIC_NUMBERS) {
      if (magic.bytes) {
        if (this.matchBytes(bytes, magic.bytes)) {
          logger.debug(`检测到文件类型（魔数）: ${magic.ext} (${magic.mime})`);
          return { ext: magic.ext, mime: magic.mime };
        }
      }
    }
    
    // 检查文本特征（对于 SVG、HTML 等）
    try {
      const text = buffer.slice(0, 500).toString('utf-8').toLowerCase();
      
      for (const magic of this.MAGIC_NUMBERS) {
        if (magic.text) {
          const startsWithText = text.trim().startsWith(magic.text.toLowerCase());
          const containsText = magic.contains ? text.includes(magic.contains.toLowerCase()) : true;
          
          if (startsWithText && containsText) {
            logger.debug(`检测到文件类型（文本）: ${magic.ext} (${magic.mime})`);
            return { ext: magic.ext, mime: magic.mime };
          }
        }
      }
    } catch (error) {
      // 不是文本文件，忽略
    }
    
    return null;
  }

  /**
   * 匹配字节序列
   */
  static matchBytes(bytes, pattern) {
    if (bytes.length < pattern.length) return false;
    
    for (let i = 0; i < pattern.length; i++) {
      if (bytes[i] !== pattern[i]) return false;
    }
    
    return true;
  }

  /**
   * 综合检测：优先使用内容检测，其次使用 Content-Type
   */
  static detectExtension(buffer, contentType, urlExt = null) {
    // 1. 优先：从文件内容检测
    const contentResult = this.getExtFromContent(buffer);
    if (contentResult) {
      logger.debug(`✓ 内容检测: ${contentResult.ext}`);
      return contentResult.ext;
    }
    
    // 2. 其次：从 Content-Type 检测
    const ctExt = this.getExtFromContentType(contentType);
    if (ctExt) {
      logger.debug(`✓ Content-Type 检测: ${ctExt}`);
      return ctExt;
    }
    
    // 3. 最后：使用 URL 中的扩展名
    if (urlExt) {
      logger.debug(`✓ URL 扩展名: ${urlExt}`);
      return urlExt;
    }
    
    // 4. 默认
    logger.warn(`⚠️  无法检测文件类型，使用默认 .bin`);
    return '.bin';
  }

  /**
   * 从 URL 提取扩展名
   */
  static getExtFromUrl(url) {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      const ext = path.extname(pathname);
      
      if (ext && ext.length > 1 && ext.length <= 10) {
        return ext.toLowerCase();
      }
    } catch (error) {
      // 忽略
    }
    
    return null;
  }

  /**
   * 验证并修正文件扩展名
   * @param {string} filePath - 文件路径
   * @param {Buffer} buffer - 文件内容
   * @param {string} contentType - Content-Type 响应头
   * @returns {Object} { needsRename: boolean, correctPath: string, detectedExt: string }
   */
  static validateAndCorrectExtension(filePath, buffer, contentType) {
    const currentExt = path.extname(filePath).toLowerCase();
    const urlExt = this.getExtFromUrl(filePath);
    
    // 检测正确的扩展名
    const correctExt = this.detectExtension(buffer, contentType, urlExt);
    
    // 如果扩展名不匹配，需要重命名
    if (currentExt !== correctExt) {
      const dir = path.dirname(filePath);
      const basename = path.basename(filePath, currentExt);
      const correctPath = path.join(dir, basename + correctExt);
      
      logger.info(`📝 扩展名不匹配: ${currentExt} → ${correctExt}`);
      
      return {
        needsRename: true,
        correctPath,
        detectedExt: correctExt,
        originalExt: currentExt,
      };
    }
    
    return {
      needsRename: false,
      correctPath: filePath,
      detectedExt: correctExt,
      originalExt: currentExt,
    };
  }
}
