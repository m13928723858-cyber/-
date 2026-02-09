import { analyzeButtons, processDirectory, replaceOrderLinks } from './replaceOrderLinks.js';
import { 
  getPatternsForDomain, 
  generateTextPattern, 
  generateClassPattern,
  getAllTextKeywords,
  BUTTON_CLASS_KEYWORDS 
} from './buttonPatterns.config.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * 使用示例和测试脚本
 */

// 配置
const OUTPUT_DIR = path.join(__dirname, '..', 'output', 'raw');
const TARGET_URL = 'https://simplehonestreview.com/cf/click/1/';

/**
 * 示例1: 分析网页中的所有按钮
 */
async function example1_analyzeButtons() {
  console.log('='.repeat(60));
  console.log('示例1: 分析网页中的所有可能的购买按钮');
  console.log('='.repeat(60));
  
  const htmlPath = path.join(OUTPUT_DIR, 'buyautotrend.com_afd800400447843fca445cd1a9b432d6', 'index.html');
  
  await analyzeButtons(htmlPath);
}

/**
 * 示例2: 使用默认模式替换链接
 */
async function example2_defaultPatterns() {
  console.log('='.repeat(60));
  console.log('示例2: 使用默认模式替换链接');
  console.log('='.repeat(60));
  
  const dirPath = path.join(OUTPUT_DIR, 'buyautotrend.com_afd800400447843fca445cd1a9b432d6');
  
  await processDirectory(dirPath, TARGET_URL);
}

/**
 * 示例4: 批量处理多个网站
 */
async function example4_batchProcess() {
  console.log('='.repeat(60));
  console.log('示例4: 批量处理多个网站');
  console.log('='.repeat(60));
  
  const fs = await import('fs-extra');
  const dirs = await fs.readdir(OUTPUT_DIR);
  
  for (const dir of dirs) {
    const dirPath = path.join(OUTPUT_DIR, dir);
    const stat = await fs.stat(dirPath);
    
    if (stat.isDirectory()) {
      console.log(`\n处理网站: ${dir}`);
      await processDirectory(dirPath, TARGET_URL);
    }
  }
}

/**
 * 示例5: 添加新的网站配置
 */
function example5_addNewSiteConfig() {
  console.log('='.repeat(60));
  console.log('示例5: 如何为新网站添加配置');
  console.log('='.repeat(60));
  
  console.log(`
如果遇到新网站的按钮无法识别，可以按以下步骤操作：

1. 运行分析工具查看按钮信息：
   node tools/usageExamples.js analyze <网站目录>

2. 根据分析结果，在 buttonPatterns.config.js 中添加配置：

   export const SITE_SPECIFIC_PATTERNS = {
     'newsite.com': {
       patterns: [
         {
           name: '描述性名称',
           pattern: /正则表达式/gi,
           replace: (match, ...groups, targetUrl) => '替换结果'
         }
       ]
     }
   };

3. 常见的配置模式：

   a) 基于特定 class 名称：
   {
     name: 'Custom Button Class',
     pattern: /(<a\\s+[^>]*class="[^"]*custom-buy-btn[^"]*"[^>]*?)href="[^"]*"([^>]*>)/gi,
     replace: (match, before, after, targetUrl) => \`\${before}href="\${targetUrl}"\${after}\`
   }

   b) 基于按钮文本：
   {
     name: 'Custom Button Text',
     pattern: /(<a\\s+[^>]*?)href="[^"]*"([^>]*>)\\s*(立即抢购|Buy\\s+It\\s+Now)/gi,
     replace: (match, before, after, text, targetUrl) => \`\${before}href="\${targetUrl}"\${after}\${text}\`
   }

   c) 基于 data 属性：
   {
     name: 'Data Attribute',
     pattern: /(<[^>]*data-action="purchase"[^>]*?)href="[^"]*"([^>]*>)/gi,
     replace: (match, before, after, targetUrl) => \`\${before}href="\${targetUrl}"\${after}\`
   }

4. 测试配置是否生效：
   node tools/usageExamples.js test <网站目录>
  `);
}

/**
 * 主函数 - 根据命令行参数执行不同示例
 */
async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'help';
  
  try {
    switch (command) {
      case 'analyze':
        // 分析指定网站的按钮
        if (args[1]) {
          const htmlPath = path.join(OUTPUT_DIR, args[1], 'index.html');
          await analyzeButtons(htmlPath);
        } else {
          await example1_analyzeButtons();
        }
        break;
        
      case 'default':
        // 使用默认模式
        await example2_defaultPatterns();
        break;
        
      case 'custom':
        // 使用自定义模式（已简化，现在和 default 一样）
        await example2_defaultPatterns();
        break;
        
      case 'batch':
        // 批量处理
        await example4_batchProcess();
        break;
        
      case 'config':
        // 显示配置说明
        example5_addNewSiteConfig();
        break;
        
      case 'test':
        // 测试特定网站
        if (args[1]) {
          const dirPath = path.join(OUTPUT_DIR, args[1]);
          
          console.log(`\n测试网站: ${args[1]}`);
          
          await processDirectory(dirPath, TARGET_URL);
        } else {
          console.log('请指定网站目录名，例如: node tools/usageExamples.js test buyautotrend.com_xxx');
        }
        break;
        
      case 'help':
      default:
        console.log(`
🔧 链接替换工具 - 使用说明

命令格式: node tools/usageExamples.js <命令> [参数]

可用命令:

  analyze [网站目录]    分析网页中的所有按钮（用于调试）
                       例: node tools/usageExamples.js analyze buyautotrend.com_xxx

  default              使用默认模式替换链接（适用于大多数网站）

  custom               使用自定义模式替换链接（包含更多匹配规则）

  batch                批量处理所有网站

  test <网站目录>       测试特定网站的配置
                       例: node tools/usageExamples.js test buyautotrend.com_xxx

  config               显示如何为新网站添加配置

  help                 显示此帮助信息

💡 推荐工作流程:

  1. 首先分析网页按钮: node tools/usageExamples.js analyze <网站目录>
  2. 如果默认模式不够用，在 buttonPatterns.config.js 中添加配置
  3. 测试配置: node tools/usageExamples.js test <网站目录>
  4. 批量处理所有网站: node tools/usageExamples.js batch
        `);
        break;
    }
  } catch (error) {
    console.error('❌ 执行出错:', error.message);
    console.error(error.stack);
  }
}

// 如果直接运行此文件，执行主函数
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export { 
  example1_analyzeButtons,
  example2_defaultPatterns,
  example4_batchProcess
};
