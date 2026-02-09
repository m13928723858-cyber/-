import { Logger } from '../utils/logger.js';

const logger = new Logger('CDN-HANDLER');

/**
 * CDN 资源处理器
 * 检测和替换 CDN 资源，使用国内镜像或本地缓存
 */
export class CDNHandler {
  constructor() {
    // CDN 镜像映射表
    this.mirrorMap = {
      // jsDelivr
      'cdn.jsdelivr.net': [
        'cdn.jsdelivr.net',           // 原始（保留）
        'fastly.jsdelivr.net',        // Fastly CDN
        'gcore.jsdelivr.net',         // G-Core CDN
      ],
      
      // Google Fonts
      'fonts.googleapis.com': [
        'fonts.googleapis.com',       // 原始
        'fonts.font.im',              // 国内镜像（可能不稳定）
      ],
      
      'fonts.gstatic.com': [
        'fonts.gstatic.com',          // 原始
        'gstatic.font.im',            // 国内镜像
      ],
      
      // Cloudflare
      'cdnjs.cloudflare.com': [
        'cdnjs.cloudflare.com',       // 原始
        'cdnjs.loli.net',             // 国内镜像
      ],
      
      // unpkg
      'unpkg.com': [
        'unpkg.com',                  // 原始
      ],
      
      // Bootstrap CDN
      'stackpath.bootstrapcdn.com': [
        'stackpath.bootstrapcdn.com', // 原始
        'cdn.jsdelivr.net',           // 替代方案
      ],
      
      // jQuery CDN
      'code.jquery.com': [
        'code.jquery.com',            // 原始
        'cdn.jsdelivr.net',           // 替代方案
      ],
    };
    
    // 常见库的本地替代方案
    this.localAlternatives = {
      // Bootstrap
      'bootstrap@5.3.1/dist/css/bootstrap.min.css': {
        cdn: 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.1/dist/css/bootstrap.min.css',
        local: 'resources/bootstrap-5.3.1.min.css',
        size: '~200KB',
      },
      'bootstrap@5.3.1/dist/js/bootstrap.bundle.min.js': {
        cdn: 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.1/dist/js/bootstrap.bundle.min.js',
        local: 'resources/bootstrap-5.3.1.bundle.min.js',
        size: '~80KB',
      },
      
      // jQuery
      'jquery@3.7.1/dist/jquery.min.js': {
        cdn: 'https://code.jquery.com/jquery-3.7.1.min.js',
        local: 'resources/jquery-3.7.1.min.js',
        size: '~90KB',
      },
      
      // Swiper
      'swiper@12/swiper-bundle.min.js': {
        cdn: 'https://cdn.jsdelivr.net/npm/swiper@12/swiper-bundle.min.js',
        local: 'resources/swiper-12.bundle.min.js',
        size: '~150KB',
      },
      'swiper@12/swiper-bundle.min.css': {
        cdn: 'https://cdn.jsdelivr.net/npm/swiper@12/swiper-bundle.min.css',
        local: 'resources/swiper-12.bundle.min.css',
        size: '~20KB',
      },
    };
  }

  /**
   * 检测 URL 是否为 CDN 资源
   */
  isCDNResource(url) {
    const cdnDomains = Object.keys(this.mirrorMap);
    return cdnDomains.some(domain => url.includes(domain));
  }

  /**
   * 获取 CDN 资源的镜像列表
   */
  getMirrors(url) {
    for (const [domain, mirrors] of Object.entries(this.mirrorMap)) {
      if (url.includes(domain)) {
        return mirrors.map(mirror => url.replace(domain, mirror));
      }
    }
    return [url];
  }

  /**
   * 尝试从多个镜像下载资源
   */
  async downloadWithMirrors(url, downloadFunc) {
    const mirrors = this.getMirrors(url);
    
    logger.info(`尝试从 ${mirrors.length} 个镜像下载: ${this.extractLibraryName(url)}`);
    
    for (let i = 0; i < mirrors.length; i++) {
      const mirrorUrl = mirrors[i];
      const mirrorName = this.extractDomain(mirrorUrl);
      
      try {
        logger.debug(`  [${i + 1}/${mirrors.length}] 尝试: ${mirrorName}`);
        
        const result = await downloadFunc(mirrorUrl);
        
        if (result.success) {
          if (i > 0) {
            logger.success(`  ✅ 成功使用镜像: ${mirrorName}`);
          }
          return { ...result, usedMirror: mirrorUrl, mirrorIndex: i };
        }
        
        logger.warn(`  ❌ 失败: ${mirrorName} - ${result.error}`);
        
      } catch (error) {
        logger.warn(`  ❌ 异常: ${mirrorName} - ${error.message}`);
      }
    }
    
    logger.error(`  ❌ 所有镜像都失败`);
    return { success: false, error: 'All mirrors failed', triedMirrors: mirrors };
  }

  /**
   * 检查是否有本地替代方案
   */
  getLocalAlternative(url) {
    for (const [key, info] of Object.entries(this.localAlternatives)) {
      if (url.includes(key) || url === info.cdn) {
        return info;
      }
    }
    return null;
  }

  /**
   * 分析 HTML 中的 CDN 资源
   */
  analyzeCDNResources(html) {
    const cdnResources = [];
    
    // 匹配 href 和 src 属性
    const regex = /(?:href|src)=["']([^"']+)["']/gi;
    let match;
    
    while ((match = regex.exec(html)) !== null) {
      const url = match[1];
      
      if (this.isCDNResource(url)) {
        const alternative = this.getLocalAlternative(url);
        
        cdnResources.push({
          url,
          domain: this.extractDomain(url),
          library: this.extractLibraryName(url),
          hasLocalAlternative: !!alternative,
          localAlternative: alternative,
          mirrors: this.getMirrors(url),
        });
      }
    }
    
    return cdnResources;
  }

  /**
   * 替换 HTML 中的 CDN 链接为本地路径
   */
  replaceCDNLinks(html, urlMap) {
    let modifiedHtml = html;
    let replacedCount = 0;
    
    // 按 URL 长度降序排序
    const sortedUrls = Array.from(urlMap.entries())
      .sort((a, b) => b[0].length - a[0].length);
    
    for (const [cdnUrl, localPath] of sortedUrls) {
      const escapedUrl = cdnUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`((?:href|src)=["'])${escapedUrl}(["'])`, 'gi');
      
      const before = modifiedHtml;
      modifiedHtml = modifiedHtml.replace(regex, `$1${localPath}$2`);
      
      if (before !== modifiedHtml) {
        replacedCount++;
        logger.debug(`  替换 CDN: ${this.extractLibraryName(cdnUrl)} -> ${localPath}`);
      }
    }
    
    return { html: modifiedHtml, replacedCount };
  }

  /**
   * 提取域名
   */
  extractDomain(url) {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname;
    } catch (error) {
      return 'unknown';
    }
  }

  /**
   * 提取库名称
   */
  extractLibraryName(url) {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      
      // 提取库名（如 bootstrap, jquery 等）
      const match = pathname.match(/\/([\w-]+)@?([\d.]+)?/);
      if (match) {
        return match[2] ? `${match[1]}@${match[2]}` : match[1];
      }
      
      // 提取文件名
      const filename = pathname.split('/').pop();
      return filename || 'unknown';
    } catch (error) {
      return 'unknown';
    }
  }

  /**
   * 生成 CDN 资源报告
   */
  generateReport(cdnResources, downloadResults) {
    const report = {
      timestamp: new Date().toISOString(),
      summary: {
        total: cdnResources.length,
        downloaded: 0,
        failed: 0,
        usedMirrors: 0,
        hasLocalAlternative: 0,
      },
      byDomain: {},
      resources: [],
    };
    
    cdnResources.forEach((resource, i) => {
      const result = downloadResults[i];
      const domain = resource.domain;
      
      // 统计
      if (result?.success) {
        report.summary.downloaded++;
        if (result.mirrorIndex > 0) {
          report.summary.usedMirrors++;
        }
      } else {
        report.summary.failed++;
      }
      
      if (resource.hasLocalAlternative) {
        report.summary.hasLocalAlternative++;
      }
      
      // 按域名分组
      if (!report.byDomain[domain]) {
        report.byDomain[domain] = {
          total: 0,
          downloaded: 0,
          failed: 0,
        };
      }
      report.byDomain[domain].total++;
      if (result?.success) {
        report.byDomain[domain].downloaded++;
      } else {
        report.byDomain[domain].failed++;
      }
      
      // 详细信息
      report.resources.push({
        url: resource.url,
        library: resource.library,
        domain: resource.domain,
        success: result?.success || false,
        usedMirror: result?.usedMirror,
        error: result?.error,
        hasLocalAlternative: resource.hasLocalAlternative,
      });
    });
    
    return report;
  }

  /**
   * 打印 CDN 资源报告
   */
  printReport(report) {
    logger.info('\n=== CDN 资源报告 ===');
    logger.info(`总计: ${report.summary.total}`);
    logger.info(`成功: ${report.summary.downloaded}`);
    logger.info(`失败: ${report.summary.failed}`);
    logger.info(`使用镜像: ${report.summary.usedMirrors}`);
    logger.info(`有本地替代: ${report.summary.hasLocalAlternative}`);
    
    if (Object.keys(report.byDomain).length > 0) {
      logger.info('\n按域名统计:');
      Object.entries(report.byDomain).forEach(([domain, stats]) => {
        logger.info(`  ${domain}: ${stats.downloaded}/${stats.total} 成功`);
      });
    }
    
    if (report.summary.failed > 0) {
      logger.warn('\n失败的 CDN 资源:');
      report.resources
        .filter(r => !r.success)
        .slice(0, 5)
        .forEach((r, i) => {
          logger.warn(`  ${i + 1}. ${r.library} (${r.domain})`);
          logger.warn(`     ${r.error}`);
        });
    }
  }

  /**
   * 生成 CDN 资源建议
   */
  generateSuggestions(cdnResources) {
    const suggestions = [];
    
    // 检查是否有常见库可以使用本地版本
    const commonLibraries = cdnResources.filter(r => r.hasLocalAlternative);
    if (commonLibraries.length > 0) {
      suggestions.push({
        type: 'local_alternative',
        message: `发现 ${commonLibraries.length} 个常见库可以使用本地版本`,
        libraries: commonLibraries.map(r => r.library),
      });
    }
    
    // 检查是否有大量来自同一 CDN 的资源
    const domainCounts = {};
    cdnResources.forEach(r => {
      domainCounts[r.domain] = (domainCounts[r.domain] || 0) + 1;
    });
    
    Object.entries(domainCounts).forEach(([domain, count]) => {
      if (count >= 5) {
        suggestions.push({
          type: 'cdn_consolidation',
          message: `${domain} 有 ${count} 个资源，建议合并或使用本地版本`,
          domain,
          count,
        });
      }
    });
    
    return suggestions;
  }
}
