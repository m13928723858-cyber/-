import { Logger } from '../utils/logger.js';
import fs from 'fs-extra';
import path from 'path';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import https from 'https';
import http from 'http';

const logger = new Logger('VIDEO-DOWNLOADER');

/**
 * 视频文件下载器
 * 专门处理大文件视频的下载，支持分块下载、断点续传、文件验证
 * 
 * 改进点：
 * 1. 添加文件完整性验证（检查 MP4 文件头）
 * 2. 支持多种下载方法（Node.js HTTP、浏览器 fetch）
 * 3. 自动重试和降级策略
 * 4. 详细的下载日志
 */
export class VideoDownloader {
  constructor(page, options = {}) {
    this.page = page;
    this.options = {
      chunkSize: 5 * 1024 * 1024,      // 每块5MB
      maxRetries: 5,                    // 最大重试次数
      timeout: 1800000,                 // 30分钟超时
      showProgress: true,               // 显示进度
      skipIfTooLarge: false,            // 跳过超大文件
      maxFileSize: 500 * 1024 * 1024,   // 最大文件大小 500MB
      validateVideo: true,              // 验证视频文件
      preferNodeDownload: true,         // 优先使用 Node.js 下载（更可靠）
      ...options,
    };
  }

  /**
   * 下载视频文件（支持分块和断点续传）
   * 改进：支持多种下载方法，自动降级
   */
  async downloadVideo(url, localPath) {
    logger.info(`开始下载视频: ${url}`);
    
    try {
      // 1. 获取文件信息
      const fileInfo = await this.getFileInfo(url);
      
      if (!fileInfo.success) {
        logger.warn(`无法获取文件信息: ${fileInfo.error}`);
        // 继续尝试下载，不中断
      } else {
        logger.info(`视频大小: ${this.formatSize(fileInfo.size)}`);
        
        // 2. 检查文件大小
        if (this.options.skipIfTooLarge && fileInfo.size > this.options.maxFileSize) {
          logger.warn(`文件过大 (${this.formatSize(fileInfo.size)})，跳过下载`);
          return { 
            success: false, 
            skipped: true, 
            reason: 'file_too_large',
            size: fileInfo.size 
          };
        }
      }

      // 3. 尝试多种下载方法（按优先级）
      const downloadMethods = [];
      
      if (this.options.preferNodeDownload) {
        downloadMethods.push(
          { name: 'Node.js HTTP', method: () => this.downloadWithNodeHttp(url, localPath) },
          { name: '浏览器 Fetch', method: () => this.downloadWithBrowserFetch(url, localPath, fileInfo) }
        );
      } else {
        downloadMethods.push(
          { name: '浏览器 Fetch', method: () => this.downloadWithBrowserFetch(url, localPath, fileInfo) },
          { name: 'Node.js HTTP', method: () => this.downloadWithNodeHttp(url, localPath) }
        );
      }

      let lastError = null;
      
      for (const { name, method } of downloadMethods) {
        try {
          logger.info(`尝试使用 ${name} 下载...`);
          const result = await method();
          
          if (result.success) {
            // 验证下载的文件
            if (this.options.validateVideo) {
              const isValid = await this.validateVideoFile(localPath);
              if (!isValid) {
                logger.warn(`${name} 下载的文件验证失败，尝试下一个方法...`);
                await fs.remove(localPath).catch(() => {});
                continue;
              }
            }
            
            logger.success(`使用 ${name} 下载成功！`);
            return result;
          }
          
          lastError = result.error;
          logger.warn(`${name} 下载失败: ${result.error}`);
          
        } catch (error) {
          lastError = error.message;
          logger.warn(`${name} 下载出错: ${error.message}`);
        }
      }
      
      // 所有方法都失败
      logger.error(`所有下载方法都失败了`);
      return { success: false, error: lastError || '所有下载方法都失败' };
      
    } catch (error) {
      logger.error(`视频下载失败: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  /**
   * 使用 Node.js HTTP/HTTPS 模块下载（更可靠）
   */
  async downloadWithNodeHttp(url, localPath) {
    return new Promise((resolve) => {
      try {
        const urlObj = new URL(url);
        const client = urlObj.protocol === 'https:' ? https : http;
        
        const options = {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': '*/*',
            'Accept-Encoding': 'identity',
          },
          timeout: 60000,
        };

        const request = client.get(url, options, (response) => {
          if (response.statusCode === 301 || response.statusCode === 302) {
            // 处理重定向
            const redirectUrl = response.headers.location;
            logger.info(`重定向到: ${redirectUrl}`);
            this.downloadWithNodeHttp(redirectUrl, localPath).then(resolve);
            return;
          }

          if (response.statusCode !== 200) {
            resolve({
              success: false,
              error: `HTTP ${response.statusCode}`,
            });
            return;
          }

          const totalSize = parseInt(response.headers['content-length'] || '0');
          logger.info(`文件大小: ${this.formatSize(totalSize)}`);

          fs.ensureDirSync(path.dirname(localPath));
          const fileStream = fs.createWriteStream(localPath);
          
          let downloaded = 0;
          let lastProgress = 0;

          response.on('data', (chunk) => {
            downloaded += chunk.length;
            
            if (this.options.showProgress && totalSize > 0) {
              const progress = Math.floor((downloaded / totalSize) * 100);
              if (progress > lastProgress && progress % 10 === 0) {
                logger.info(`下载进度: ${progress}% (${this.formatSize(downloaded)}/${this.formatSize(totalSize)})`);
                lastProgress = progress;
              }
            }
          });

          response.pipe(fileStream);

          fileStream.on('finish', () => {
            fileStream.close();
            logger.success(`下载完成: ${this.formatSize(downloaded)}`);
            resolve({
              success: true,
              size: downloaded,
              method: 'node-http',
            });
          });

          fileStream.on('error', (error) => {
            fs.remove(localPath).catch(() => {});
            resolve({
              success: false,
              error: error.message,
            });
          });
        });

        request.on('error', (error) => {
          resolve({
            success: false,
            error: error.message,
          });
        });

        request.on('timeout', () => {
          request.destroy();
          resolve({
            success: false,
            error: 'Request timeout',
          });
        });

      } catch (error) {
        resolve({
          success: false,
          error: error.message,
        });
      }
    });
  }

  /**
   * 使用浏览器 Fetch 下载（原有方法）
   */
  async downloadWithBrowserFetch(url, localPath, fileInfo) {
    if (fileInfo && fileInfo.success && fileInfo.supportsRange) {
      logger.info('使用分块下载（支持 Range 请求）');
      return await this.downloadInChunks(url, localPath, fileInfo.size);
    } else {
      logger.info('使用流式下载（不支持 Range 请求）');
      return await this.downloadStream(url, localPath, fileInfo?.size || 0);
    }
  }

  /**
   * 验证视频文件是否有效
   */
  async validateVideoFile(filePath) {
    try {
      const buffer = await fs.readFile(filePath);
      
      if (buffer.length < 32) {
        logger.warn(`文件太小 (${buffer.length} 字节)，可能不是有效的视频文件`);
        return false;
      }

      const header = buffer.slice(0, 32);
      
      // 检查 MP4 文件头（应该包含 'ftyp'）
      const ftypIndex = buffer.indexOf(Buffer.from('ftyp'), 0, 32);
      if (ftypIndex !== -1) {
        logger.info(`✓ 文件验证通过：有效的 MP4 文件 (ftyp at offset ${ftypIndex})`);
        return true;
      }

      // 检查其他视频格式
      const headerHex = header.toString('hex');
      
      // WebM 格式
      if (headerHex.startsWith('1a45dfa3')) {
        logger.info('✓ 文件验证通过：有效的 WebM 文件');
        return true;
      }

      // AVI 格式
      if (buffer.slice(0, 4).toString() === 'RIFF' && buffer.slice(8, 12).toString() === 'AVI ') {
        logger.info('✓ 文件验证通过：有效的 AVI 文件');
        return true;
      }

      logger.warn(`文件头验证失败`);
      logger.warn(`文件头 (hex): ${headerHex.substring(0, 64)}...`);
      logger.warn(`文件头 (ascii): ${header.toString('ascii', 0, 16).replace(/[^\x20-\x7E]/g, '.')}`);
      
      return false;
      
    } catch (error) {
      logger.error(`验证文件时出错: ${error.message}`);
      return false;
    }
  }

  /**
   * 获取文件信息（大小、是否支持 Range）
   */
  async getFileInfo(url) {
    try {
      const response = await this.page.evaluate(async (url) => {
        try {
          const res = await fetch(url, { method: 'HEAD' });
          
          return {
            success: true,
            size: parseInt(res.headers.get('content-length') || '0'),
            supportsRange: res.headers.get('accept-ranges') === 'bytes',
            contentType: res.headers.get('content-type'),
            status: res.status,
          };
        } catch (error) {
          return {
            success: false,
            error: error.message,
          };
        }
      }, url);

      return response;
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * 分块下载（支持 Range 请求）
   */
  async downloadInChunks(url, localPath, totalSize) {
    const chunks = Math.ceil(totalSize / this.options.chunkSize);
    const tempDir = path.dirname(localPath);
    const tempFiles = [];
    
    logger.info(`分为 ${chunks} 块下载`);

    try {
      // 下载每一块
      for (let i = 0; i < chunks; i++) {
        const start = i * this.options.chunkSize;
        const end = Math.min(start + this.options.chunkSize - 1, totalSize - 1);
        const tempFile = path.join(tempDir, `.temp_${path.basename(localPath)}_${i}`);
        
        logger.info(`下载块 ${i + 1}/${chunks} (${this.formatSize(start)}-${this.formatSize(end)})`);
        
        // 重试机制
        let success = false;
        for (let attempt = 1; attempt <= this.options.maxRetries; attempt++) {
          try {
            const result = await this.downloadChunk(url, tempFile, start, end);
            if (result.success) {
              tempFiles.push(tempFile);
              success = true;
              break;
            }
            
            if (attempt < this.options.maxRetries) {
              logger.warn(`块 ${i + 1} 下载失败，重试 ${attempt}/${this.options.maxRetries}`);
              await this.delay(2000 * attempt);
            }
          } catch (error) {
            if (attempt === this.options.maxRetries) {
              throw error;
            }
          }
        }
        
        if (!success) {
          throw new Error(`块 ${i + 1} 下载失败`);
        }

        // 显示进度
        if (this.options.showProgress) {
          const progress = Math.round(((i + 1) / chunks) * 100);
          logger.info(`进度: ${progress}% (${i + 1}/${chunks})`);
        }
      }

      // 合并所有块
      logger.info('合并文件块...');
      await this.mergeChunks(tempFiles, localPath);
      
      // 清理临时文件
      for (const tempFile of tempFiles) {
        await fs.remove(tempFile);
      }

      logger.success(`视频下载完成: ${this.formatSize(totalSize)}`);
      
      return {
        success: true,
        size: totalSize,
        chunks: chunks,
      };
      
    } catch (error) {
      // 清理临时文件
      for (const tempFile of tempFiles) {
        try {
          await fs.remove(tempFile);
        } catch (e) {
          // 忽略清理错误
        }
      }
      
      throw error;
    }
  }

  /**
   * 下载单个块
   */
  async downloadChunk(url, tempFile, start, end) {
    try {
      const chunk = await this.page.evaluate(async (url, start, end) => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 300000); // 5分钟超时 - 从2分钟增加到5分钟

        try {
          const response = await fetch(url, {
            headers: {
              'Range': `bytes=${start}-${end}`,
            },
            signal: controller.signal,
          });

          clearTimeout(timeoutId);

          if (!response.ok && response.status !== 206) {
            return {
              success: false,
              error: `HTTP ${response.status}`,
            };
          }

          const blob = await response.blob();
          const arrayBuffer = await blob.arrayBuffer();
          const bytes = Array.from(new Uint8Array(arrayBuffer));

          return {
            success: true,
            data: bytes,
            size: bytes.length,
          };
        } catch (error) {
          clearTimeout(timeoutId);
          return {
            success: false,
            error: error.message,
          };
        }
      }, url, start, end);

      if (!chunk.success) {
        return chunk;
      }

      // 保存块
      const buffer = Buffer.from(chunk.data);
      await fs.writeFile(tempFile, buffer);

      return {
        success: true,
        size: chunk.size,
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * 流式下载（不支持 Range 请求）
   * 改进：添加进度显示和更好的错误处理
   */
  async downloadStream(url, localPath, totalSize) {
    try {
      logger.info('开始流式下载...');
      
      const result = await this.page.evaluate(async (url, timeout) => {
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

          const blob = await response.blob();
          const arrayBuffer = await blob.arrayBuffer();
          const bytes = Array.from(new Uint8Array(arrayBuffer));

          return {
            success: true,
            data: bytes,
            size: bytes.length,
          };
        } catch (error) {
          clearTimeout(timeoutId);
          return {
            success: false,
            error: error.message,
          };
        }
      }, url, this.options.timeout);

      if (!result.success) {
        return result;
      }

      // 保存文件
      const buffer = Buffer.from(result.data);
      await fs.ensureDir(path.dirname(localPath));
      await fs.writeFile(localPath, buffer);

      logger.success(`视频下载完成: ${this.formatSize(result.size)}`);

      return {
        success: true,
        size: result.size,
        method: 'browser-fetch',
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * 合并文件块
   */
  async mergeChunks(tempFiles, outputFile) {
    await fs.ensureDir(path.dirname(outputFile));
    const writeStream = fs.createWriteStream(outputFile);

    for (const tempFile of tempFiles) {
      const data = await fs.readFile(tempFile);
      writeStream.write(data);
    }

    writeStream.end();

    return new Promise((resolve, reject) => {
      writeStream.on('finish', resolve);
      writeStream.on('error', reject);
    });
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
   * 批量下载视频
   * 改进：添加详细的统计信息
   */
  async downloadVideos(videoUrls, outputDir) {
    const results = [];
    const startTime = Date.now();
    
    logger.info(`开始批量下载 ${videoUrls.length} 个视频...`);
    
    for (let i = 0; i < videoUrls.length; i++) {
      const url = videoUrls[i];
      const filename = path.basename(new URL(url).pathname);
      const localPath = path.join(outputDir, filename);
      
      logger.info(`\n[${i + 1}/${videoUrls.length}] 下载: ${filename}`);
      
      const result = await this.downloadVideo(url, localPath);
      results.push({
        url,
        localPath,
        filename,
        ...result,
      });
      
      // 下载间隔
      if (i < videoUrls.length - 1) {
        await this.delay(1000);
      }
    }
    
    // 统计信息
    const endTime = Date.now();
    const duration = (endTime - startTime) / 1000;
    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;
    const totalSize = results.reduce((sum, r) => sum + (r.size || 0), 0);
    
    logger.info('\n' + '='.repeat(60));
    logger.info('批量下载完成');
    logger.info('='.repeat(60));
    logger.info(`总数: ${videoUrls.length}`);
    logger.info(`成功: ${successful}`);
    logger.info(`失败: ${failed}`);
    logger.info(`总大小: ${this.formatSize(totalSize)}`);
    logger.info(`耗时: ${duration.toFixed(2)} 秒`);
    logger.info('='.repeat(60));
    
    return results;
  }

  /**
   * 保存下载日志
   */
  async saveDownloadLog(results, logPath) {
    try {
      const log = {
        timestamp: new Date().toISOString(),
        total: results.length,
        successful: results.filter(r => r.success).length,
        failed: results.filter(r => !r.success).length,
        results: results.map(r => ({
          url: r.url,
          filename: r.filename || path.basename(r.localPath),
          success: r.success,
          size: r.size,
          method: r.method,
          error: r.error,
          validated: r.validated,
        })),
      };
      
      await fs.ensureDir(path.dirname(logPath));
      await fs.writeJSON(logPath, log, { spaces: 2 });
      logger.info(`下载日志已保存: ${logPath}`);
      
    } catch (error) {
      logger.error(`保存下载日志失败: ${error.message}`);
    }
  }
}
