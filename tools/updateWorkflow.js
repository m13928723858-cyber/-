import fs from 'fs-extra';

const filePath = 'src/workflow/index.js';
let content = await fs.readFile(filePath, 'utf-8');

// 查找并替换（考虑 \r\n 换行符）
const pattern1 = /logger\.info\(`补充下载: \$\{supplementResult\.downloaded\} 个资源`\);[\r\n]+\s+logger\.info\(`替换引用: \$\{supplementResult\.replaced\} 个`\);/g;

const replacement = `logger.info(\`补充下载: \${supplementResult.downloaded} 个资源\`);
      logger.info(\`替换引用: \${supplementResult.replaced} 个\`);
      if (supplementResult.nextJsReplaced > 0) {
        logger.info(\`Next.js脚本替换: \${supplementResult.nextJsReplaced} 个\`);
      }`;

// 替换所有出现的地方
const updatedContent = content.replace(pattern1, replacement);

const count = (content.match(pattern1) || []).length;

if (updatedContent !== content) {
  await fs.writeFile(filePath, updatedContent, 'utf-8');
  console.log(`✅ 已更新工作流，添加 Next.js 脚本替换日志 (${count} 处)`);
} else {
  console.log('⚠️  未找到需要更新的内容或已经更新过');
}
