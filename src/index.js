import { Command } from 'commander';
import chalk from 'chalk';
import { CrawlerWorkflow } from './workflow/index.js';
import { config } from './utils/config.js';
import { Logger } from './utils/logger.js';
import { ensureDir } from './utils/helpers.js';
import fs from 'fs-extra';

const logger = new Logger('CLI');
const program = new Command();

program
  .name('web-crawler-cleaner')
  .description('网页爬虫与JS追踪代码清理系统')
  .version('1.0.0');

/**
 * 爬取命令
 */
program
  .command('crawl')
  .description('爬取网页并保存所有资源')
  .requiredOption('-u, --url <url>', '目标URL')
  .option('--headless', '使用无头模式', true)
  .option('--timeout <ms>', '超时时间（毫秒）', '30000')
  .option('--replace-order-link <url>', '替换订单按钮链接为指定URL')
  .action(async (options) => {
    try {
      printBanner();
      logger.info(`开始爬取: ${options.url}`);

      // 确保输出目录存在
      await ensureDir(config.output.rawDir);

      const workflow = new CrawlerWorkflow({
        headless: options.headless,
        timeout: parseInt(options.timeout),
      });

      const result = await workflow.crawlOnly(options.url, options.replaceOrderLink);

      console.log('\n' + chalk.green('✓ 爬取成功！'));
      console.log(chalk.cyan('保存位置:'), result.saveResult.pageDir);
      console.log(chalk.cyan('资源数量:'), result.pageData.resources.length);
      console.log(chalk.cyan('已保存资源:'), result.saveResult.savedResourceCount);
      if (result.orderLinkResult) {
        console.log(chalk.cyan('订单链接替换:'), `${result.orderLinkResult.replacedCount} 个 -> ${result.orderLinkResult.targetUrl}`);
      }
      if (result.linkReplaceResult) {
        console.log(chalk.cyan('外部链接替换:'), `${result.linkReplaceResult.replacedCount} 个 -> https://simplehonestreview.com/cf/click/1`);
      }
      if (result.dynamicLinkResult) {
        console.log(chalk.cyan('动态链接处理:'), `${result.dynamicLinkResult.addedCount} 个添加 href`);
      }
    } catch (error) {
      console.error('\n' + chalk.red('✗ 爬取失败:'), error.message);
      process.exit(1);
    }
  });

/**
 * 清理命令
 */
program
  .command('clean')
  .description('爬取网页并清理追踪代码')
  .requiredOption('-u, --url <url>', '目标URL')
  .option('--headless', '使用无头模式', true)
  .option('--timeout <ms>', '超时时间（毫秒）', '30000')
  .action(async (options) => {
    try {
      printBanner();
      logger.info(`开始清理: ${options.url}`);

      // 检查API密钥
      if (!config.openai.apiKey) {
        console.error(chalk.red('\n✗ 错误: 未配置 OPENAI_API_KEY'));
        console.log(chalk.yellow('请在 .env 文件中配置 OpenAI API 密钥'));
        process.exit(1);
      }

      // 确保输出目录存在
      await ensureDir(config.output.rawDir);
      await ensureDir(config.output.cleanedDir);

      const workflow = new CrawlerWorkflow({
        headless: options.headless,
        timeout: parseInt(options.timeout),
      });

      const result = await workflow.cleanWorkflow(options.url);

      console.log('\n' + chalk.green('✓ 清理成功！'));
      console.log(chalk.cyan('原始页面:'), result.paths.raw);
      console.log(chalk.cyan('清理后页面:'), result.paths.cleaned);
      console.log(chalk.cyan('总脚本数:'), result.finalReport.summary.totalScripts);
      console.log(chalk.cyan('追踪脚本:'), result.finalReport.summary.trackingScripts);
      console.log(chalk.cyan('已删除:'), result.finalReport.summary.removedScripts);
      if (result.linkReplaceResult) {
        console.log(chalk.cyan('外部链接替换:'), `${result.linkReplaceResult.replacedCount} 个`);
      }
      if (result.dynamicLinkResult) {
        console.log(chalk.cyan('动态链接处理:'), `${result.dynamicLinkResult.addedCount} 个添加 href`);
      }
      
      if (Object.keys(result.finalReport.tracking.byVendor).length > 0) {
        console.log(chalk.cyan('\n检测到的追踪服务:'));
        Object.entries(result.finalReport.tracking.byVendor).forEach(([vendor, count]) => {
          console.log(`  - ${vendor}: ${count}`);
        });
      }
    } catch (error) {
      console.error('\n' + chalk.red('✗ 清理失败:'), error.message);
      if (error.stack) {
        logger.debug(error.stack);
      }
      process.exit(1);
    }
  });

/**
 * 批量处理命令
 */
program
  .command('batch')
  .description('批量处理多个URL')
  .requiredOption('-f, --file <file>', 'URL列表文件（每行一个URL）')
  .option('--mode <mode>', '处理模式: crawl 或 clean', 'clean')
  .option('--headless', '使用无头模式', true)
  .option('--timeout <ms>', '超时时间（毫秒）', '30000')
  .option('--delay <ms>', '每个URL之间的延迟（毫秒）', '2000')
  .action(async (options) => {
    try {
      printBanner();
      logger.info(`批量处理模式: ${options.mode}`);

      // 读取URL列表
      const content = await fs.readFile(options.file, 'utf-8');
      const urls = content
        .split('\n')
        .map(line => line.trim())
        .filter(line => line && !line.startsWith('#'));

      if (urls.length === 0) {
        console.error(chalk.red('✗ 错误: URL列表为空'));
        process.exit(1);
      }

      logger.info(`找到 ${urls.length} 个URL`);

      // 确保输出目录存在
      await ensureDir(config.output.rawDir);
      if (options.mode === 'clean') {
        await ensureDir(config.output.cleanedDir);
      }

      const results = [];
      const delay = parseInt(options.delay);

      for (let i = 0; i < urls.length; i++) {
        const url = urls[i];
        console.log(chalk.blue(`\n[${i + 1}/${urls.length}] 处理: ${url}`));

        try {
          const workflow = new CrawlerWorkflow({
            headless: options.headless,
            timeout: parseInt(options.timeout),
          });

          let result;
          if (options.mode === 'clean') {
            result = await workflow.cleanWorkflow(url);
          } else {
            result = await workflow.crawlOnly(url);
          }

          results.push({
            url,
            success: true,
            result,
          });

          console.log(chalk.green('✓ 成功'));
        } catch (error) {
          console.error(chalk.red('✗ 失败:'), error.message);
          results.push({
            url,
            success: false,
            error: error.message,
          });
        }

        // 延迟
        if (i < urls.length - 1) {
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }

      // 生成批量处理报告
      const successCount = results.filter(r => r.success).length;
      const failCount = results.filter(r => !r.success).length;

      console.log(chalk.green(`\n\n=== 批量处理完成 ===`));
      console.log(chalk.cyan('总数:'), urls.length);
      console.log(chalk.green('成功:'), successCount);
      console.log(chalk.red('失败:'), failCount);

      // 保存批量处理报告
      const reportPath = `${config.output.baseDir}/batch_report_${Date.now()}.json`;
      await fs.writeJSON(reportPath, {
        timestamp: new Date().toISOString(),
        mode: options.mode,
        total: urls.length,
        success: successCount,
        failed: failCount,
        results,
      }, { spaces: 2 });

      console.log(chalk.cyan('\n报告已保存:'), reportPath);
    } catch (error) {
      console.error('\n' + chalk.red('✗ 批量处理失败:'), error.message);
      process.exit(1);
    }
  });

/**
 * 打印横幅
 */
function printBanner() {
  console.log(chalk.cyan(`
╔═══════════════════════════════════════════════════════╗
║   网页爬虫与JS追踪代码清理系统                        ║
║   Web Crawler & Tracker Remover v1.0.0                ║
╚═══════════════════════════════════════════════════════╝
  `));
}

// 解析命令行参数
program.parse();
