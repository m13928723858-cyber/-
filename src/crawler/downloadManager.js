import { Logger } from '../utils/logger.js';
import fs from 'fs-extra';
import path from 'path';
import { VideoDownloader } from './videoDownloader.js';
import { ContentTypeDetector } from '../utils/contentTypeDetector.js';

const logger = new Logger('DOWNLOAD-MGR');

/**
 * 智能下载管理器
 * 处理不同类型资源的下载，支持大文件、重试、超时控制
 */
export class DownloadManager {
  constructor(page, options = {}) {
    this.page = page;
    this.options = {
      smallFileTimeout: 30000,      // 小文件超时（30秒）
      largeFileTimeout: 180000,     // 大文件超时（3分钟）
      videoTimeout: 1800000,        // 视频超时（30分钟）- 从15分钟增加到30分钟
      maxRetries: 3,                // 最大重试次数
      retryDelay: 2000,             // 重试延迟（毫秒）
      largeFileThreshold: 5 * 1024 * 1024,  // 大文件阈值（5MB）
      skipLargeFiles: false,        // 是否跳过大文件
      useChunkedDownload: true,     // 视频使用分块下载
      ...options,
    };
    
    this.downloadStats = {
      total: 0,
      success: 0,
      failed: 0,
      skipped: 0,
      retried: 0,
    };
    
    this.failedResources = [];
    
    // 初始化视频下载器
    this.videoDownloader = new VideoDownloader(page, {
      chunkSize: 5 * 1024 * 1024,
      maxRetries: 5,
      timeout: this.options.videoTimeout,
      showProgress: true,
      skipIfTooLarge: this.options.skipLargeFiles,
      maxFileSize: 500 * 1024 * 1024,
    });
  }

  /**
   * 下载单个资源（带重试和超时控制）
   */
  async downloadResource(url, localPath, resourceType = 'unknown') {
    this.downloadStats.total++;
    
    // 判断资源类型和大小
    const category = this.categorizeResource(url, resourceType);
    const timeout = this.getTimeout(category);
    
    logger.debug(`下载 [${category}]: ${url}`);
    
    // 检查是否跳过大文件
    if (this.options.skipLargeFiles && category === 'large') {
      logger.warn(`⏭️  跳过大文件: ${url}`);
      this.downloadStats.skipped++;
      this.failedResources.push({
        url,
        reason: 'skipped_large_file',
        category,
      });
      return { success: false, skipped: true };
    }
    
    // 重试逻辑
    let lastError;
    for (let attempt = 1; attempt <= this.options.maxRetries; attempt++) {
      try {
        if (attempt > 1) {
          this.downloadStats.retried++;
          logger.info(`🔄 重试 ${attempt}/${this.options.maxRetries}: ${url}`);
          await this.delay(this.options.retryDelay * attempt);
        }
        
        // 根据类别选择下载方法
        let result;
        if (category === 'video') {
          // 使用专门的视频下载器
          if (this.options.useChunkedDownload) {
            result = await this.videoDownloader.downloadVideo(url, localPath);
          } else {
            result = await this.downloadLargeFile(url, localPath, timeout);
          }
        } else if (category === 'large') {
          result = await this.downloadLargeFile(url, localPath, timeout);
        } else {
          result = await this.downloadSmallFile(url, localPath, timeout);
        }
        
        if (result.success) {
          this.downloadStats.success++;
          logger.success(`✅ 成功 [${category}]: ${path.basename(localPath)} (${this.formatSize(result.size)})`);
          return result;
        }
        
        lastError = result.error;
        
      } catch (error) {
        lastError = error.message;
        logger.warn(`❌ 尝试 ${attempt} 失败: ${error.message}`);
      }
    }
    
    // 所有重试都失败
    this.downloadStats.failed++;
    this.failedResources.push({
      url,
      localPath,
      category,
      error: lastError,
      attempts: this.options.maxRetries,
    });
    
    logger.error(`❌ 下载失败 [${category}]: ${url} - ${lastError}`);
    return { success: false, error: lastError };
  }

  /**
   * 下载小文件（使用 page.goto）
   */
  async downloadSmallFile(url, localPath, timeout) {
    try {
      const response = await this.page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: timeout,
      });

      if (!response) {
        return { success: false, error: 'No response' };
      }

      if (!response.ok()) {
        return { success: false, error: `HTTP ${response.status()}` };
      }

      const content = await response.body();
      
      // 获取 Content-Type
      const contentType = response.headers()['content-type'];
      
      // 检测并修正文件扩展名
      const validation = ContentTypeDetector.validateAndCorrectExtension(
        localPath,
        content,
        contentType
      );
      
      // 使用正确的路径保存
      const finalPath = validation.correctPath;
      await fs.ensureDir(path.dirname(finalPath));
      await fs.writeFile(finalPath, content);

      return {
        success: true,
        size: content.length,
        status: response.status(),
        finalPath: finalPath,
        corrected: validation.needsRename,
        detectedExt: validation.detectedExt,
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * 下载大文件（使用流式下载）
   */
  async downloadLargeFile(url, localPath, timeout) {
    try {
      // 使用 fetch API 进行流式下载
      const response = await this.page.evaluate(async (url, timeout) => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        try {
          const response = await fetch(url, {
            signal: controller.signal,
          });

          clearTimeout(timeoutId);

          if (!response.ok) {
            return {
              success: false,
              error: `HTTP ${response.status}`,
            };
          }

          // 获取 Content-Type
          const contentType = response.headers.get('content-type');

          // 读取响应体
          const blob = await response.blob();
          const arrayBuffer = await blob.arrayBuffer();
          const bytes = Array.from(new Uint8Array(arrayBuffer));

          return {
            success: true,
            data: bytes,
            size: bytes.length,
            status: response.status,
            contentType: contentType,
          };
        } catch (error) {
          clearTimeout(timeoutId);
          return {
            success: false,
            error: error.message,
          };
        }
      }, url, timeout);

      if (!response.success) {
        return response;
      }

      // 保存文件
      const buffer = Buffer.from(response.data);
      
      // 检测并修正文件扩展名
      const validation = ContentTypeDetector.validateAndCorrectExtension(
        localPath,
        buffer,
        response.contentType
      );
      
      // 使用正确的路径保存
      const finalPath = validation.correctPath;
      await fs.ensureDir(path.dirname(finalPath));
      await fs.writeFile(finalPath, buffer);

      return {
        success: true,
        size: response.size,
        status: response.status,
        finalPath: finalPath,
        corrected: validation.needsRename,
        detectedExt: validation.detectedExt,
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * 分类资源
   */
  categorizeResource(url, resourceType) {
    const urlLower = url.toLowerCase();
    
    // 视频文件
    if (resourceType === 'media' || 
        urlLower.match(/\.(mp4|webm|ogg|avi|mov|flv|wmv)(\?|$)/)) {
      return 'video';
    }
    
    // CDN 资源
    if (this.isCDNResource(url)) {
      return 'cdn';
    }
    
    // 大文件（根据扩展名判断）
    if (urlLower.match(/\.(zip|rar|tar|gz|7z|exe|dmg|pkg|iso)(\?|$)/)) {
      return 'large';
    }
    
    // 字体文件
    if (resourceType === 'font' || 
        urlLower.match(/\.(woff2?|ttf|otf|eot)(\?|$)/)) {
      return 'font';
    }
    
    // 图片
    if (resourceType === 'image' || 
        urlLower.match(/\.(jpg|jpeg|png|gif|webp|svg|ico)(\?|$)/)) {
      return 'image';
    }
    
    // 脚本和样式
    if (resourceType === 'script' || urlLower.endsWith('.js')) {
      return 'script';
    }
    if (resourceType === 'stylesheet' || urlLower.endsWith('.css')) {
      return 'stylesheet';
    }
    
    return 'other';
  }

  /**
   * 判断是否为 CDN 资源
   */
  isCDNResource(url) {
    const cdnDomains = [
      'cdn.jsdelivr.net',
      'cdnjs.cloudflare.com',
      'unpkg.com',
      'fonts.googleapis.com',
      'fonts.gstatic.com',
      'ajax.googleapis.com',
      'code.jquery.com',
      'maxcdn.bootstrapcdn.com',
      'stackpath.bootstrapcdn.com',
    ];
    
    return cdnDomains.some(domain => url.includes(domain));
  }

  /**
   * 获取超时时间
   */
  getTimeout(category) {
    switch (category) {
      case 'video':
        return this.options.videoTimeout;
      case 'large':
        return this.options.largeFileTimeout;
      case 'cdn':
        return this.options.largeFileTimeout; // CDN 可能较慢
      default:
        return this.options.smallFileTimeout;
    }
  }

  /**
   * 格式化文件大小
   */
  formatSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  }

  /**
   * 延迟函数
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 获取下载统计
   */
  getStats() {
    return {
      ...this.downloadStats,
      successRate: this.downloadStats.total > 0 
        ? Math.round((this.downloadStats.success / this.downloadStats.total) * 100) 
        : 0,
    };
  }

  /**
   * 获取失败资源列表
   */
  getFailedResources() {
    return this.failedResources;
  }

  /**
   * 打印统计信息
   */
  printStats() {
    const stats = this.getStats();
    
    logger.info('\n=== 下载统计 ===');
    logger.info(`总计: ${stats.total}`);
    logger.info(`成功: ${stats.success} (${stats.successRate}%)`);
    logger.info(`失败: ${stats.failed}`);
    logger.info(`跳过: ${stats.skipped}`);
    logger.info(`重试: ${stats.retried}`);
    
    if (this.failedResources.length > 0) {
      logger.warn(`\n失败资源 (${this.failedResources.length}):`);
      this.failedResources.slice(0, 10).forEach((resource, i) => {
        logger.warn(`  ${i + 1}. [${resource.category}] ${resource.url}`);
        logger.warn(`     原因: ${resource.error || resource.reason}`);
      });
      
      if (this.failedResources.length > 10) {
        logger.warn(`  ... 还有 ${this.failedResources.length - 10} 个`);
      }
    }
  }

  /**
   * 保存失败资源列表到文件
   */
  async saveFailedResourcesList(outputPath) {
    if (this.failedResources.length === 0) {
      return;
    }

    const report = {
      timestamp: new Date().toISOString(),
      total: this.failedResources.length,
      resources: this.failedResources.map(r => ({
        url: r.url,
        category: r.category,
        error: r.error || r.reason,
        localPath: r.localPath,
      })),
    };

    await fs.writeJSON(outputPath, report, { spaces: 2 });
    logger.info(`失败资源列表已保存: ${outputPath}`);
  }

  /**
   * 生成下载脚本（用于手动下载失败的资源）
   */
  async generateDownloadScript(outputPath) {
    if (this.failedResources.length === 0) {
      return;
    }

    const script = [
      '#!/bin/bash',
      '# 下载失败资源的脚本',
      '# 使用方法: bash download_failed.sh',
      '',
      'echo "开始下载失败的资源..."',
      '',
    ];

    this.failedResources.forEach((resource, i) => {
      if (resource.localPath) {
        script.push(`echo "下载 ${i + 1}/${this.failedResources.length}: ${path.basename(resource.localPath)}"`);
        script.push(`curl -L "${resource.url}" -o "${resource.localPath}" --max-time 300 --retry 3`);
        script.push('');
      }
    });

    script.push('echo "下载完成！"');

    await fs.writeFile(outputPath, script.join('\n'), 'utf-8');
    await fs.chmod(outputPath, '755');
    logger.info(`下载脚本已生成: ${outputPath}`);
  }
}
