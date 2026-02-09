import fs from 'fs';

const htmlPath = process.argv[2] || 'output/raw/buyautotrend.com_afd800400447843fca445cd1a9b432d6/index.html';
const html = fs.readFileSync(htmlPath, 'utf-8');

const externalLinks = [];
const hrefRegex = /(?:href|src)=["']([^"']+)["']/gi;
let match;

while ((match = hrefRegex.exec(html)) !== null) {
  const url = match[1];
  if (url.startsWith('http') || url.startsWith('//')) {
    externalLinks.push(url);
  }
}

console.log(`\n外部链接数量: ${externalLinks.length}\n`);

if (externalLinks.length > 0) {
  console.log('前20个外部链接:');
  externalLinks.slice(0, 20).forEach((link, i) => {
    console.log(`${i + 1}. ${link}`);
  });
  
  if (externalLinks.length > 20) {
    console.log(`\n... 还有 ${externalLinks.length - 20} 个外部链接`);
  }
} else {
  console.log('✅ 没有外部链接！所有资源都是本地链接。');
}
