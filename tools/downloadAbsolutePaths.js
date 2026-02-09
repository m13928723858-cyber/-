/**
 * 下载绝对路径资源的命令行工具
 * 用于下载 HTML 中引用的绝对路径资源（如 /drivebright/_next/static/...）
 */

import { AbsolutePathDownloader } from '../src/crawler/absolutePathDownloader.js';
import path from 'path';
import fs from 'fs-extra';

// 获取命令行参数
const args = process.argv.slice(2);

if (args.length < 2) {
  console.log('用法: node tools/downloadAbsolutePaths.js <HTML文件路径> <原始URL>');
  console.log('');
  console.log('示例:');
  console.log('  node tools/downloadAbsolutePaths.js output/raw/example.com_xxx/index.html https://example.com/page');
  process.exit(1);
}

const htmlPath = path.resolve(args[0]);
const baseUrl = args[1];

// 检查文件是否存在
if (!fs.existsSync(htmlPath)) {
  console.error(`❌ 文件不存在: ${htmlPath}`);
  process.exit(1);
}

// 检查 resources 目录
const pageDir = path.dirname(htmlPath);
const resourcesDir = path.join(pageDir, 'resources');

if (!fs.existsSync(resourcesDir)) {
  console.error(`❌ resources 目录不存在: ${resourcesDir}`);
  process.exit(1);
}

console.log('🚀 开始下载绝对路径资源...\n');
console.log(`📄 HTML 文件: ${htmlPath}`);
console.log(`🌐 基础 URL: ${baseUrl}`);
console.log(`📁 资源目录: ${resourcesDir}\n`);

// 执行下载
const downloader = new AbsolutePathDownloader(baseUrl);

downloader.downloadAbsolutePathResources(htmlPath, resourcesDir)
  .then(result => {
    console.log('\n✅ 下载完成！\n');
    console.log('📊 统计信息:');
    console.log(`  - 找到资源: ${result.totalResources}`);
    console.log(`  - 下载成功: ${result.downloadedCount}`);
    console.log(`  - 下载失败: ${result.failedCount}`);
    console.log(`  - 路径替换: ${result.replacedCount}`);
    console.log('');
    
    if (result.failedCount > 0) {
      console.log('⚠️  部分资源下载失败，请检查日志');
      process.exit(1);
    } else {
      console.log('🎉 所有资源下载成功！');
      process.exit(0);
    }
  })
  .catch(error => {
    console.error('\n❌ 下载失败:', error.message);
    console.error(error.stack);
    process.exit(1);
  });
