/**
 * 修复内部导航链接
 * 为目标区域添加 id，并更新链接的 href
 */

import fs from 'fs-extra';
import { parse } from 'node-html-parser';

const htmlPath = process.argv[2];

if (!htmlPath) {
  console.log('用法: node tools/fixInternalNavigation.js <HTML文件路径>');
  process.exit(1);
}

console.log(`读取文件: ${htmlPath}`);
let html = fs.readFileSync(htmlPath, 'utf-8');
const root = parse(html);

// 定义导航链接和目标区域的映射
const navigationMap = [
  {
    linkId: 'why-secure-view',
    linkText: 'Why Drive Bright',
    targetSelector: 'section.secureAr',  // "The Ultimate Experience" 区域
    targetId: 'why-drive-bright'
  },
  {
    linkId: 'reviews',
    linkText: 'Reviews',
    targetSelector: 'section.sec4',  // 评论区域
    targetId: 'reviews-section'
  }
];

let modificationsCount = 0;

// 处理每个导航映射
for (const mapping of navigationMap) {
  // 1. 找到导航链接
  const link = root.querySelector(`a#${mapping.linkId}`);
  if (link) {
    // 更新 href 为目标 id
    link.setAttribute('href', `#${mapping.targetId}`);
    console.log(`✓ 更新链接: #${mapping.linkId} -> #${mapping.targetId}`);
    modificationsCount++;
  } else {
    console.log(`⚠️  未找到链接: #${mapping.linkId}`);
  }
  
  // 2. 找到目标区域并添加 id
  const targetSection = root.querySelector(mapping.targetSelector);
  if (targetSection) {
    targetSection.setAttribute('id', mapping.targetId);
    console.log(`✓ 添加 id: ${mapping.targetSelector} -> #${mapping.targetId}`);
    modificationsCount++;
  } else {
    console.log(`⚠️  未找到目标区域: ${mapping.targetSelector}`);
  }
}

// 保存修改后的 HTML
if (modificationsCount > 0) {
  fs.writeFileSync(htmlPath, root.toString(), 'utf-8');
  console.log(`\n✅ 已完成 ${modificationsCount} 处修改`);
  console.log(`文件已更新: ${htmlPath}`);
} else {
  console.log('\n⚠️  没有进行任何修改');
}
