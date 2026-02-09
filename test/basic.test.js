import { CrawlerWorkflow } from '../src/workflow/index.js';
import { config } from '../src/utils/config.js';
import { Logger } from '../src/utils/logger.js';

const logger = new Logger('TEST');

/**
 * 测试基础爬取功能
 */
async function testCrawl() {
  logger.info('=== 测试基础爬取功能 ===');
  
  const workflow = new CrawlerWorkflow({ headless: true });
  
  try {
    const result = await workflow.crawlOnly('https://example.com');
    
    if (result.success) {
      logger.success('✓ 爬取测试通过');
      logger.info(`  - 页面标题: ${result.pageData.title}`);
      logger.info(`  - 资源数量: ${result.pageData.resources.length}`);
      return true;
    } else {
      logger.error('✗ 爬取测试失败');
      return false;
    }
  } catch (error) {
    logger.error(`✗ 爬取测试异常: ${error.message}`);
    return false;
  }
}

/**
 * 测试完整清理流程
 */
async function testClean() {
  logger.info('\n=== 测试完整清理流程 ===');
  
  // 检查API密钥
  if (!config.openai.apiKey || config.openai.apiKey === 'your_openai_api_key_here') {
    logger.warn('⚠ 跳过清理测试: 未配置 OpenAI API 密钥');
    return true;
  }
  
  const workflow = new CrawlerWorkflow({ headless: true });
  
  try {
    const result = await workflow.cleanWorkflow('https://example.com');
    
    if (result.success) {
      logger.success('✓ 清理测试通过');
      logger.info(`  - 总脚本: ${result.finalReport.summary.totalScripts}`);
      logger.info(`  - 追踪脚本: ${result.finalReport.summary.trackingScripts}`);
      logger.info(`  - 已删除: ${result.finalReport.summary.removedScripts}`);
      return true;
    } else {
      logger.error('✗ 清理测试失败');
      return false;
    }
  } catch (error) {
    logger.error(`✗ 清理测试异常: ${error.message}`);
    return false;
  }
}

/**
 * 运行所有测试
 */
async function runTests() {
  logger.info('开始运行测试...\n');
  
  const results = [];
  
  // 测试1: 基础爬取
  results.push(await testCrawl());
  
  // 测试2: 完整清理
  results.push(await testClean());
  
  // 汇总结果
  const passed = results.filter(r => r).length;
  const total = results.length;
  
  logger.info('\n=== 测试结果汇总 ===');
  logger.info(`通过: ${passed}/${total}`);
  
  if (passed === total) {
    logger.success('✓ 所有测试通过');
    process.exit(0);
  } else {
    logger.error('✗ 部分测试失败');
    process.exit(1);
  }
}

// 运行测试
runTests().catch(error => {
  logger.error('测试运行失败:', error);
  process.exit(1);
});
