import { ResourceCrawler } from '../crawler/resourceCrawler.js';
import { ResourceSupplementer } from '../crawler/resourceSupplementer.js';
import { JavaScriptExtractor } from '../analyzer/extractor.js';
import { AIAnalyzer } from '../analyzer/aiAnalyzer.js';
import { AILinkAnalyzer } from '../analyzer/aiLinkAnalyzer.js';
import { AIDynamicLinkAnalyzer } from '../analyzer/aiDynamicLinkAnalyzer.js';
import { InternalNavFixer } from '../analyzer/internalNavFixer.js';
import { DynamicHrefFixer } from '../analyzer/dynamicHrefFixer.js';
import { PictureSourceFixer } from '../analyzer/pictureSourceFixer.js';
import { ImagePathFixer } from '../analyzer/imagePathFixer.js';
import { RuleMatcher } from '../cleaner/ruleMatcher.js';
import { HTMLCleaner } from '../cleaner/htmlCleaner.js';
import { Logger } from '../utils/logger.js';
import { config } from '../utils/config.js';
import { postProcessHTML } from '../crawler/htmlPostProcessor.js';
import { processDirectory as replaceOrderLinks } from '../../tools/replaceOrderLinks.js';
import fs from 'fs-extra';
import path from 'path';

const logger = new Logger('WORKFLOW');

/**
 * 写入文件（带重试机制，处理 Windows 文件锁定问题）
 */
async function writeFileWithRetry(filePath, content, maxRetries = 10, delayMs = 2000) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      await fs.writeFile(filePath, content, 'utf-8');
      // 写入成功后等待一小段时间，确保文件系统完成操作
      await new Promise(resolve => setTimeout(resolve, 500));
      return;
    } catch (error) {
      if ((error.code === 'EBUSY' || error.code === 'EPERM') && i < maxRetries - 1) {
        logger.warn(`文件被锁定 (${error.code})，等待 ${delayMs}ms 后重试写入 (${i + 1}/${maxRetries})...`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
      } else {
        throw error;
      }
    }
  }
}

/**
 * 读取文件（带重试机制，处理 Windows 文件锁定问题）
 */
async function readFileWithRetry(filePath, maxRetries = 10, delayMs = 2000) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fs.readFile(filePath, 'utf-8');
    } catch (error) {
      if ((error.code === 'EBUSY' || error.code === 'EPERM') && i < maxRetries - 1) {
        logger.warn(`文件被锁定 (${error.code})，等待 ${delayMs}ms 后重试读取 (${i + 1}/${maxRetries})...`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
      } else {
        throw error;
      }
    }
  }
}

export class CrawlerWorkflow {
  constructor(options = {}) {
    this.options = options;
    this.crawler = new ResourceCrawler(options);
    this.supplementer = new ResourceSupplementer();
    this.extractor = new JavaScriptExtractor();
    this.analyzer = new AIAnalyzer();
    this.linkAnalyzer = new AILinkAnalyzer();
    this.dynamicLinkAnalyzer = new AIDynamicLinkAnalyzer();
    this.internalNavFixer = new InternalNavFixer();
    this.dynamicHrefFixer = new DynamicHrefFixer();
    this.matcher = new RuleMatcher();
    this.cleaner = new HTMLCleaner();
  }

  /**
   * 执行完整的爬取工作流
   */
  async crawlOnly(url, replaceUrl = null) {
    logger.info('=== 开始爬取工作流 ===');
    logger.info(`目标URL: ${url}`);

    try {
      // 步骤1: 爬取页面和资源
      logger.info('\n[步骤 1/6] 爬取页面和资源...');
      const pageData = await this.crawler.crawlWithResources(url);
      
      // 后处理HTML，修复Bootstrap组件、手风琴、图片等问题
      pageData.html = await postProcessHTML(pageData.html);
      logger.info('✓ HTML后处理完成（修复UI组件、手风琴、图片显示等）');

      // 步骤2: 保存页面和资源
      logger.info('\n[步骤 2/7] 保存页面和资源...');
      const saveResult = await this.crawler.savePageWithResources(
        pageData,
        config.output.rawDir
      );

      // 步骤3: AI 分析并替换外部跳转链接（在资源下载之前）
      logger.info('\n[步骤 3/7] AI 分析并替换外部跳转链接...');
      let linkReplaceResult = null;
      const defaultReplacementUrl = 'https://simplehonestreview.com/cf/click/1';
      const htmlPath = path.join(saveResult.pageDir, 'index.html');
      
      // 读取 HTML（带重试机制）
      let currentHtml = await readFileWithRetry(htmlPath);
      
      linkReplaceResult = await this.linkAnalyzer.analyzeAndReplaceLinks(
        currentHtml,
        url,
        defaultReplacementUrl,
        {
          batchSize: 5,
          delay: 1000,
        }
      );

      // 保存替换后的 HTML
      await writeFileWithRetry(htmlPath, linkReplaceResult.html);
      
      // 保存链接分析报告
      const linkReportPath = path.join(saveResult.pageDir, 'link_analysis_report.json');
      await fs.writeJSON(linkReportPath, linkReplaceResult.report, { spaces: 2 });
      
      logger.success(`✅ 外部链接替换完成: ${linkReplaceResult.replacedCount} 个链接`);
      logger.info(`链接分析报告已保存: ${linkReportPath}`);

      // 等待文件系统释放文件句柄（Windows需要更长时间）
      logger.info('等待文件系统释放资源...');
      await new Promise(resolve => setTimeout(resolve, 5000));

      // 步骤4: 补充下载缺失的资源（在链接替换之后）
      logger.info('\n[步骤 4/7] 补充下载缺失的资源...');
      const supplementResult = await this.supplementer.supplementResources(htmlPath, url);
      
      logger.info(`绝对路径资源: ${supplementResult.absolutePathDownloaded} 个`);
      logger.info(`其他资源下载: ${supplementResult.downloaded} 个`);
      logger.info(`资源引用替换: ${supplementResult.replaced} 个`);
      if (supplementResult.absolutePathReplaced > 0) {
        logger.info(`绝对路径替换: ${supplementResult.absolutePathReplaced} 个`);
      }
      if (supplementResult.nextJsReplaced > 0) {
        logger.info(`Next.js脚本替换: ${supplementResult.nextJsReplaced} 个`);
      }

      // 步骤4.5: 替换订单链接（包括 .bin 文件链接）
      let orderLinkResult = null;
      const finalReplacementUrl = replaceUrl || defaultReplacementUrl;
      logger.info('\n[步骤 4.5/7] 替换订单链接（包括 .bin 文件）...');
      const replacedCount = await replaceOrderLinks(saveResult.pageDir, finalReplacementUrl);
      orderLinkResult = { replacedCount, targetUrl: finalReplacementUrl };
      logger.info(`订单链接替换: ${replacedCount} 个 -> ${finalReplacementUrl}`);

      // 步骤5: 验证资源本地化
      logger.info('\n[步骤 5/7] 验证资源本地化...');
      const verifyResult = await this.supplementer.verifyLocalResources(htmlPath);
      
      if (verifyResult.isFullyLocal) {
        logger.success('✅ 所有资源已完全本地化！');
      } else {
        logger.warn(`⚠️  仍有 ${verifyResult.count} 个外部链接未本地化`);
        verifyResult.externalLinks.slice(0, 5).forEach(link => {
          logger.warn(`  - ${link}`);
        });
      }

      // 步骤6: AI 分析并处理动态跳转链接
      logger.info('\n[步骤 6/7] AI 分析并处理动态跳转链接...');
      let dynamicLinkResult = null;
      
      // 读取最新的 HTML（带重试机制）
      currentHtml = await readFileWithRetry(htmlPath);
      
      dynamicLinkResult = await this.dynamicLinkAnalyzer.analyzeAndFixDynamicLinks(
        currentHtml,
        url,
        defaultReplacementUrl,
        {
          batchSize: 5,
          delay: 1000,
        }
      );

      // 保存处理后的 HTML
      await writeFileWithRetry(htmlPath, dynamicLinkResult.html);
      
      // 保存动态链接分析报告
      const dynamicLinkReportPath = path.join(saveResult.pageDir, 'dynamic_link_analysis_report.json');
      await fs.writeJSON(dynamicLinkReportPath, dynamicLinkResult.report, { spaces: 2 });
      
      logger.success(`✅ 动态链接处理完成: ${dynamicLinkResult.addedCount} 个链接添加 href`);
      logger.info(`动态链接分析报告已保存: ${dynamicLinkReportPath}`);

      // 步骤7: 修复内部导航链接（防止页面闪动）
      logger.info('\n[步骤 7/8] 修复内部导航链接...');
      
      // 读取最新的 HTML（带重试机制）
      currentHtml = await readFileWithRetry(htmlPath);
      
      const navFixResult = this.internalNavFixer.fixInternalNavLinks(currentHtml);
      
      // 保存修复后的 HTML
      await writeFileWithRetry(htmlPath, navFixResult.html);
      
      logger.success(`✅ 内部导航修复完成: ${navFixResult.stats.fixedLinks}/${navFixResult.stats.totalHashLinks} 个链接`);

      // 步骤8: 修复错误的图片路径（如双重后缀）
      logger.info('\n[步骤 8/9] 修复错误的图片路径...');
      
      // 读取最新的 HTML（带重试机制）
      currentHtml = await readFileWithRetry(htmlPath);
      
      const imagePathFixResult = await ImagePathFixer.fixImagePaths(currentHtml, saveResult.pageDir);
      
      // 保存修复后的 HTML
      await writeFileWithRetry(htmlPath, imagePathFixResult.html);
      
      logger.success(`✅ 图片路径修复完成: ${imagePathFixResult.fixedCount} 个路径`);

      // 步骤9: 修复 <picture> 标签中的响应式图片
      logger.info('\n[步骤 9/9] 修复 <picture> 标签中的响应式图片...');
      
      // 读取最新的 HTML（带重试机制）
      currentHtml = await readFileWithRetry(htmlPath);
      
      const pictureFixResult = PictureSourceFixer.fixPictureSources(currentHtml);
      
      // 保存修复后的 HTML
      await writeFileWithRetry(htmlPath, pictureFixResult.html);
      
      logger.success(`✅ <picture> 标签修复完成: ${pictureFixResult.fixedCount} 个 <source>`);

      logger.success('\n=== 爬取工作流完成 ===');
      logger.info(`保存位置: ${saveResult.pageDir}`);
      if (orderLinkResult) {
        logger.info(`订单链接已替换为: ${orderLinkResult.targetUrl}`);
      }
      logger.info(`外部链接已替换为: ${defaultReplacementUrl}`);
      logger.info(`动态链接已添加 href: ${dynamicLinkResult.addedCount} 个`);
      logger.info(`内部导航链接已修复: ${navFixResult.stats.fixedLinks} 个`);
      logger.info(`图片路径已修复: ${imagePathFixResult.fixedCount} 个`);
      logger.info(`响应式图片已修复: ${pictureFixResult.fixedCount} 个`);

      return {
        success: true,
        pageData,
        saveResult,
        supplementResult,
        orderLinkResult,
        verifyResult,
        linkReplaceResult,
        dynamicLinkResult,
        navFixResult,
        imagePathFixResult,
        pictureFixResult,
      };
    } catch (error) {
      logger.error(`\n=== 爬取工作流失败 ===`);
      logger.error(error.message);
      throw error;
    } finally {
      await this.crawler.close();
      await this.supplementer.close();
    }
  }

  /**
   * 执行完整的清理工作流
   */
  async cleanWorkflow(url, replaceUrl = null) {
    logger.info('=== 开始完整清理工作流 ===');
    logger.info(`目标URL: ${url}`);

    try {
      // 步骤1: 爬取页面和资源
      logger.info('\n[步骤 1/11] 爬取页面和资源...');
      const pageData = await this.crawler.crawlWithResources(url);
      
      // 后处理HTML，修复Bootstrap组件、手风琴、图片等问题
      pageData.html = await postProcessHTML(pageData.html);
      logger.info('✓ HTML后处理完成（修复UI组件、手风琴、图片显示等）');

      // 步骤2: 保存原始页面
      logger.info('\n[步骤 2/13] 保存原始页面...');
      const saveResult = await this.crawler.savePageWithResources(
        pageData,
        config.output.rawDir
      );

      // 步骤3: AI 分析并替换外部跳转链接（在资源下载之前）
      logger.info('\n[步骤 3/13] AI 分析并替换外部跳转链接...');
      let linkReplaceResult = null;
      const defaultReplacementUrl = 'https://simplehonestreview.com/cf/click/1';
      const htmlPath = path.join(saveResult.pageDir, 'index.html');
      
      // 读取 HTML（带重试机制）
      let currentHtml = await readFileWithRetry(htmlPath);
      
      linkReplaceResult = await this.linkAnalyzer.analyzeAndReplaceLinks(
        currentHtml,
        url,
        defaultReplacementUrl,
        {
          batchSize: 5,
          delay: 1000,
        }
      );

      // 保存替换后的 HTML
      await writeFileWithRetry(htmlPath, linkReplaceResult.html);
      
      // 保存链接分析报告
      const linkReportPath = path.join(saveResult.pageDir, 'link_analysis_report.json');
      await fs.writeJSON(linkReportPath, linkReplaceResult.report, { spaces: 2 });
      
      logger.success(`✅ 外部链接替换完成: ${linkReplaceResult.replacedCount} 个链接`);
      logger.info(`链接分析报告已保存: ${linkReportPath}`);

      // 等待文件系统释放文件句柄（Windows需要更长时间）
      logger.info('等待文件系统释放资源...');
      await new Promise(resolve => setTimeout(resolve, 5000));

      // 步骤4: 补充下载缺失的资源（在链接替换之后）
      logger.info('\n[步骤 4/13] 补充下载缺失的资源...');
      const supplementResult = await this.supplementer.supplementResources(htmlPath, url);
      
      logger.info(`绝对路径资源: ${supplementResult.absolutePathDownloaded} 个`);
      logger.info(`其他资源下载: ${supplementResult.downloaded} 个`);
      logger.info(`资源引用替换: ${supplementResult.replaced} 个`);
      if (supplementResult.absolutePathReplaced > 0) {
        logger.info(`绝对路径替换: ${supplementResult.absolutePathReplaced} 个`);
      }
      if (supplementResult.nextJsReplaced > 0) {
        logger.info(`Next.js脚本替换: ${supplementResult.nextJsReplaced} 个`);
      }

      // 步骤4.5: 替换订单链接（包括 .bin 文件链接）
      let orderLinkResult = null;
      const finalReplacementUrl = replaceUrl || defaultReplacementUrl;
      logger.info('\n[步骤 4.5/13] 替换订单链接（包括 .bin 文件）...');
      const replacedCount = await replaceOrderLinks(saveResult.pageDir, finalReplacementUrl);
      orderLinkResult = { replacedCount, targetUrl: finalReplacementUrl };
      logger.info(`订单链接替换: ${replacedCount} 个 -> ${finalReplacementUrl}`);

      // 等待文件系统释放资源
      logger.info('等待文件系统释放资源...');
      await new Promise(resolve => setTimeout(resolve, 3000));

      // 步骤5: 验证资源本地化
      logger.info('\n[步骤 5/13] 验证资源本地化...');
      const verifyResult = await this.supplementer.verifyLocalResources(htmlPath);
      
      if (verifyResult.isFullyLocal) {
        logger.success('✅ 所有资源已完全本地化！');
      } else {
        logger.warn(`⚠️  仍有 ${verifyResult.count} 个外部链接未本地化`);
      }

      // 重新读取更新后的HTML（带重试机制）
      pageData.html = await readFileWithRetry(htmlPath);

      // 等待文件系统释放资源
      await new Promise(resolve => setTimeout(resolve, 2000));

      // 步骤5: 提取JavaScript代码
      logger.info('\n[步骤 6/13] 提取JavaScript代码...');
      const scripts = await this.extractor.extractFromHTML(pageData.html, url);
      
      // 尝试加载外部脚本内容
      const resourcesDir = path.join(saveResult.pageDir, 'resources');
      if (await fs.pathExists(resourcesDir)) {
        await this.extractor.loadExternalScripts(scripts, resourcesDir);
      }

      // 保存提取结果
      const extractPath = path.join(saveResult.pageDir, 'extracted_scripts.json');
      await this.extractor.saveExtractedScripts(extractPath);

      // 步骤6: AI分析追踪代码
      logger.info('\n[步骤 7/13] AI分析追踪代码...');
      const scriptsWithContent = this.extractor.getScriptsWithContent();
      const aiResults = await this.analyzer.analyzeScripts(scriptsWithContent, {
        batchSize: 5,
        delay: 1000,
      });

      // 保存AI分析结果
      const aiResultPath = path.join(saveResult.pageDir, 'ai_analysis.json');
      await fs.writeJSON(aiResultPath, {
        timestamp: new Date().toISOString(),
        totalAnalyzed: aiResults.length,
        results: aiResults,
      }, { spaces: 2 });

      // 步骤7: 加载规则并匹配
      logger.info('\n[步骤 8/13] 规则匹配...');
      await this.matcher.loadRules();
      const matchResults = this.matcher.matchScripts(scripts, aiResults);

      // 保存匹配结果
      const matchReport = this.matcher.generateReport(matchResults);
      const matchReportPath = path.join(saveResult.pageDir, 'match_report.json');
      await fs.writeJSON(matchReportPath, matchReport, { spaces: 2 });

      // 步骤8: 清理追踪代码
      logger.info('\n[步骤 9/13] 清理追踪代码...');
      const removalList = this.matcher.getRemovalList(matchResults);
      const cleanResult = await this.cleaner.cleanHTML(pageData.html, removalList);

      // 步骤9: AI 分析并处理动态跳转链接
      logger.info('\n[步骤 10/13] AI 分析并处理动态跳转链接...');
      let dynamicLinkResult = null;
      
      dynamicLinkResult = await this.dynamicLinkAnalyzer.analyzeAndFixDynamicLinks(
        cleanResult.html,
        url,
        defaultReplacementUrl,
        {
          batchSize: 5,
          delay: 1000,
        }
      );

      // 更新清理后的 HTML
      cleanResult.html = dynamicLinkResult.html;
      
      // 保存动态链接分析报告到原始目录
      const dynamicLinkReportPath = path.join(saveResult.pageDir, 'dynamic_link_analysis_report.json');
      await fs.writeJSON(dynamicLinkReportPath, dynamicLinkResult.report, { spaces: 2 });
      
      logger.success(`✅ 动态链接处理完成: ${dynamicLinkResult.addedCount} 个链接添加 href`);
      logger.info(`动态链接分析报告已保存: ${dynamicLinkReportPath}`);

      // 等待文件系统释放资源
      await new Promise(resolve => setTimeout(resolve, 2000));

      // 步骤10: 修复内部导航链接（防止页面闪动）
      logger.info('\n[步骤 11/14] 修复内部导航链接...');
      
      const navFixResult = this.internalNavFixer.fixInternalNavLinks(cleanResult.html);
      
      // 更新清理后的 HTML
      cleanResult.html = navFixResult.html;
      
      logger.success(`✅ 内部导航修复完成: ${navFixResult.stats.fixedLinks}/${navFixResult.stats.totalHashLinks} 个链接`);

      // 步骤10.5: 修复动态 href 覆盖问题
      logger.info('\n[步骤 12/14] 修复动态 href 覆盖问题...');
      
      const hrefFixResult = this.dynamicHrefFixer.fixDynamicHrefOverride(
        cleanResult.html,
        defaultReplacementUrl
      );
      
      // 更新清理后的 HTML
      cleanResult.html = hrefFixResult.html;
      
      logger.success(`✅ 动态 href 修复完成: ${hrefFixResult.fixedCount} 处`);

      // 步骤10.6: 修复错误的图片路径（如双重后缀）
      logger.info('\n[步骤 12.5/15] 修复错误的图片路径...');
      
      const imagePathFixResult = await ImagePathFixer.fixImagePaths(cleanResult.html, saveResult.pageDir);
      
      // 更新清理后的 HTML
      cleanResult.html = imagePathFixResult.html;
      
      logger.success(`✅ 图片路径修复完成: ${imagePathFixResult.fixedCount} 个路径`);

      // 步骤10.7: 修复 <picture> 标签中的响应式图片
      logger.info('\n[步骤 12.6/15] 修复 <picture> 标签中的响应式图片...');
      
      const pictureFixResult = PictureSourceFixer.fixPictureSources(cleanResult.html);
      
      // 更新清理后的 HTML
      cleanResult.html = pictureFixResult.html;
      
      logger.success(`✅ <picture> 标签修复完成: ${pictureFixResult.fixedCount} 个 <source>`);

      // 步骤11: 保存清理后的页面
      logger.info('\n[步骤 13/15] 保存清理后的页面...');
      const cleanedSaveResult = await this.cleaner.saveCleanedHTML(
        cleanResult.html,
        saveResult.pageDir,
        config.output.cleanedDir
      );

      // 步骤12: 生成最终报告
      logger.info('\n[步骤 14/15] 生成最终报告...');
      const finalReport = this.generateFinalReport({
        url,
        pageData,
        saveResult,
        supplementResult,
        orderLinkResult,
        verifyResult,
        scripts,
        aiResults,
        matchResults,
        cleanResult,
        cleanedSaveResult,
        linkReplaceResult,
        dynamicLinkResult,
        navFixResult,
        hrefFixResult,
        imagePathFixResult,
        pictureFixResult,
      });

      const reportPath = path.join(cleanedSaveResult.cleanedPageDir, 'final_report.json');
      await fs.writeJSON(reportPath, finalReport, { spaces: 2 });

      logger.success('\n=== 清理工作流完成 ===');
      logger.info(`原始页面: ${saveResult.pageDir}`);
      logger.info(`清理后页面: ${cleanedSaveResult.cleanedPageDir}`);
      logger.info(`删除的追踪代码: ${cleanResult.removedCount}`);
      logger.info(`替换的外部链接: ${linkReplaceResult.replacedCount}`);
      logger.info(`处理的动态链接: ${dynamicLinkResult.addedCount}`);
      logger.info(`修复的内部导航: ${navFixResult.stats.fixedLinks}`);
      logger.info(`修复的动态 href: ${hrefFixResult.fixedCount}`);
      logger.info(`修复的图片路径: ${imagePathFixResult.fixedCount}`);
      logger.info(`修复的响应式图片: ${pictureFixResult.fixedCount}`);
      logger.info(`资源本地化: ${verifyResult.isFullyLocal ? '完全' : '部分'}`);
      if (orderLinkResult) {
        logger.info(`订单链接已替换: ${orderLinkResult.replacedCount} 个`);
      }

      return {
        success: true,
        finalReport,
        linkReplaceResult,
        dynamicLinkResult,
        navFixResult,
        hrefFixResult,
        imagePathFixResult,
        pictureFixResult,
        paths: {
          raw: saveResult.pageDir,
          cleaned: cleanedSaveResult.cleanedPageDir,
        },
      };
    } catch (error) {
      logger.error(`\n=== 清理工作流失败 ===`);
      logger.error(error.message);
      throw error;
    } finally {
      await this.crawler.close();
      await this.supplementer.close();
    }
  }

  /**
   * 生成最终报告
   */
  generateFinalReport(data) {
    const trackingScripts = data.aiResults.filter(r => r.analysis.isTracking);
    
    const report = {
      timestamp: new Date().toISOString(),
      url: data.url,
      title: data.pageData.title,
      summary: {
        totalScripts: data.scripts.length,
        analyzedScripts: data.aiResults.length,
        trackingScripts: trackingScripts.length,
        removedScripts: data.cleanResult.removedCount,
        totalResources: data.pageData.resources.length,
        savedResources: data.saveResult.savedResourceCount,
        supplementedResources: data.supplementResult.downloaded,
        fullyLocalResources: data.verifyResult.isFullyLocal,
        externalLinksRemaining: data.verifyResult.count,
      },
      tracking: {
        byType: this.groupByType(trackingScripts),
        byVendor: this.groupByVendor(trackingScripts),
      },
      paths: {
        raw: data.saveResult.pageDir,
        cleaned: data.cleanedSaveResult.cleanedPageDir,
      },
    };

    // 添加订单链接替换信息
    if (data.orderLinkResult) {
      report.summary.orderLinksReplaced = data.orderLinkResult.replacedCount;
      report.orderLinkReplacement = {
        targetUrl: data.orderLinkResult.targetUrl,
        replacedCount: data.orderLinkResult.replacedCount,
      };
    }

    // 添加外部链接替换信息
    if (data.linkReplaceResult) {
      report.summary.externalLinksReplaced = data.linkReplaceResult.replacedCount;
      report.externalLinkReplacement = {
        targetUrl: 'https://simplehonestreview.com/cf/click/1',
        replacedCount: data.linkReplaceResult.replacedCount,
        totalLinksAnalyzed: data.linkReplaceResult.report.summary.totalLinks,
        externalLinksFound: data.linkReplaceResult.report.summary.externalLinks,
        byPurpose: data.linkReplaceResult.report.externalLinksByPurpose,
      };
    }

    // 添加动态链接处理信息
    if (data.dynamicLinkResult) {
      report.summary.dynamicLinksProcessed = data.dynamicLinkResult.addedCount;
      report.dynamicLinkProcessing = {
        targetUrl: 'https://simplehonestreview.com/cf/click/1',
        hrefAdded: data.dynamicLinkResult.addedCount,
        totalDynamicElements: data.dynamicLinkResult.report.summary.totalDynamicElements,
        dynamicJumpLinks: data.dynamicLinkResult.report.summary.dynamicJumpLinks,
        jsBindingsFound: data.dynamicLinkResult.report.summary.jsBindingsFound,
        byJumpType: data.dynamicLinkResult.report.dynamicJumpsByType,
        byBindingMethod: data.dynamicLinkResult.report.dynamicJumpsByBindingMethod,
      };
    }

    // 添加动态 href 修复信息
    if (data.hrefFixResult) {
      report.summary.dynamicHrefFixed = data.hrefFixResult.fixedCount;
      report.dynamicHrefFix = {
        fixedCount: data.hrefFixResult.fixedCount,
        description: '修复了会覆盖按钮 href 的动态 JavaScript 代码',
      };
    }

    // 添加响应式图片修复信息
    if (data.pictureFixResult) {
      report.summary.pictureSourcesFixed = data.pictureFixResult.fixedCount;
      report.pictureSourceFix = {
        fixedCount: data.pictureFixResult.fixedCount,
        description: '修复了 <picture> 标签中未下载的响应式图片，统一指向已下载的本地资源',
      };
    }

    // 添加图片路径修复信息
    if (data.imagePathFixResult) {
      report.summary.imagePathsFixed = data.imagePathFixResult.fixedCount;
      report.imagePathFix = {
        fixedCount: data.imagePathFixResult.fixedCount,
        description: '修复了错误的图片路径（如双重后缀 .png.png）',
      };
    }

    return report;
  }

  groupByType(results) {
    const groups = {};
    results.forEach(r => {
      const type = r.analysis.type;
      groups[type] = (groups[type] || 0) + 1;
    });
    return groups;
  }

  groupByVendor(results) {
    const groups = {};
    results.forEach(r => {
      if (r.analysis.vendor) {
        const vendor = r.analysis.vendor;
        groups[vendor] = (groups[vendor] || 0) + 1;
      }
    });
    return groups;
  }
}
