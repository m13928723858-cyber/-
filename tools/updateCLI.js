import fs from 'fs';

let content = fs.readFileSync('src/index.js', 'utf8');

// 添加 --replace-order-link 选项
content = content.replace(
  ".option('--timeout <ms>', '超时时间（毫秒）', '30000')",
  ".option('--timeout <ms>', '超时时间（毫秒）', '30000')\n  .option('--replace-order-link <url>', '替换订单按钮链接为指定URL')"
);

// 修改 crawlOnly 调用
content = content.replace(
  'await workflow.crawlOnly(options.url);',
  'await workflow.crawlOnly(options.url, options.replaceOrderLink);'
);

// 添加订单链接替换结果输出
content = content.replace(
  "console.log(chalk.cyan('已保存资源:'), result.saveResult.savedResourceCount);",
  `console.log(chalk.cyan('已保存资源:'), result.saveResult.savedResourceCount);
      if (result.orderLinkResult) {
        console.log(chalk.cyan('订单链接替换:'), \`\${result.orderLinkResult.replacedCount} 个 -> \${result.orderLinkResult.targetUrl}\`);
      }`
);

fs.writeFileSync('src/index.js', content);
console.log('✅ CLI 已更新，添加了 --replace-order-link 参数');
