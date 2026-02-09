import fs from 'fs-extra';

const jsFile = 'output/raw/buyautotrend.com_afd800400447843fca445cd1a9b432d6/resources/753b86a3a2960356d322ddd933210f5d.js';
const content = await fs.readFile(jsFile, 'utf-8');

// 搜索 URL
const urlRegex = /https?:\/\/[^\s"'<>]+/g;
const urls = content.match(urlRegex);

if (urls) {
  console.log(`找到 ${urls.length} 个URL:\n`);
  const uniqueUrls = [...new Set(urls)];
  uniqueUrls.forEach(url => {
    console.log('-', url);
  });
} else {
  console.log('未找到URL');
}

// 搜索 orderNwbtn 相关代码
console.log('\n\n搜索 orderNwbtn 相关代码:');
const orderBtnMatches = content.match(/.{0,100}orderNwbtn.{0,100}/g);
if (orderBtnMatches) {
  orderBtnMatches.slice(0, 3).forEach((match, i) => {
    console.log(`\n匹配 ${i+1}:`, match);
  });
}
