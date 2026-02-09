/**
 * UI组件修复工具
 * 用于修复已下载页面中的手风琴、图片显示等问题
 */

import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { fixUIComponents } from '../src/analyzer/uiComponentFixer.js';
import { Logger } from '../src/utils/logger.js';

const logger = new Logger('UI-FIX-TOOL');

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * 修复单个HTML文件
 */
async function fixHTMLFile(htmlPath) {
  try {
    logger.info(`正在处理: ${htmlPath}`);
    
    // 读取HTML
    const html = await fs.readFile(htmlPath, 'utf-8');
    
    // 应用修复
    const fixedHtml = await fixUIComponents(html);
    
    // 保存修复后的HTML
    await fs.writeFile(htmlPath, fixedHtml, 'utf-8');
    
    logger.success(`✓ 修复完成: ${htmlPath}`);
    return true;
  } catch (error) {
    logger.error(`✗ 修复失败: ${htmlPath}`, error);
    return false;
  }
}

/**
 * 修复目录中的所有HTML文件
 */
async function fixDirectory(dirPath) {
  try {
    const stats = await fs.stat(dirPath);
    
    if (stats.isFile() && path.basename(dirPath) === 'index.html') {
      // 如果是单个HTML文件
      return await fixHTMLFile(dirPath);
    }
    
    if (!stats.isDirectory()) {
      logger.error(`路径不是目录: ${dirPath}`);
      return false;
    }
    
    // 查找所有index.html文件
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    let fixedCount = 0;
    let totalCount = 0;
    
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      
      if (entry.isDirectory()) {
        // 递归处理子目录
        const indexPath = path.join(fullPath, 'index.html');
        if (await fs.pathExists(indexPath)) {
          totalCount++;
          const success = await fixHTMLFile(indexPath);
          if (success) fixedCount++;
        }
      } else if (entry.name === 'index.html') {
        totalCount++;
        const success = await fixHTMLFile(fullPath);
        if (success) fixedCount++;
      }
    }
    
    logger.info(`\n总计: ${fixedCount}/${totalCount} 个文件修复成功`);
    return true;
  } catch (error) {
    logger.error('处理目录时出错:', error);
    return false;
  }
}

/**
 * 主函数
 */
async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.log(`
使用方法:
  node tools/fixUIComponents.js <路径>

参数:
  <路径>  要处理的HTML文件或目录路径

示例:
  # 修复单个文件
  node tools/fixUIComponents.js output/cleaned/example.com_xxx/index.html
  
  # 修复整个目录
  node tools/fixUIComponents.js output/cleaned
  
  # 修复当前页面
  node tools/fixUIComponents.js output/cleaned/www.mystarshower.com_a88d7874e26f993a9fb8e29e23e2e03a

功能:
  - 自动修复手风琴交互功能
  - 修复1x1像素的图片尺寸
  - 修复SVG图片显示问题
  - 移除导致问题的crossorigin属性
  - 修复lazy-loading图片
  - 修复picture标签中的source
    `);
    process.exit(0);
  }
  
  const targetPath = path.resolve(args[0]);
  
  if (!await fs.pathExists(targetPath)) {
    logger.error(`路径不存在: ${targetPath}`);
    process.exit(1);
  }
  
  logger.info('=== UI组件修复工具 ===\n');
  logger.info(`目标路径: ${targetPath}\n`);
  
  const success = await fixDirectory(targetPath);
  
  if (success) {
    logger.success('\n=== 修复完成 ===');
    process.exit(0);
  } else {
    logger.error('\n=== 修复失败 ===');
    process.exit(1);
  }
}

// 运行主函数
main().catch(error => {
  logger.error('程序执行出错:', error);
  process.exit(1);
});
