import fs from 'fs-extra';

const jsFile = 'output/raw/buyautotrend.com_afd800400447843fca445cd1a9b432d6/resources/753b86a3a2960356d322ddd933210f5d.js';
const content = await fs.readFile(jsFile, 'utf-8');

// 搜索包含 window.location.href 的完整上下文
console.log('搜索 window.location.href 的上下文:\n');
const locationRegex = /.{0,500}window\.location\.href\s*=\s*[^,;]{0,200}/g;
const matches = content.match(locationRegex);

if (matches) {
  matches.forEach((match, i) => {
    console.log(`\n匹配 ${i + 1}:`);
    console.log(match);
    console.log('\n---');
  });
}

// 搜索 M= 的定义
console.log('\n\n搜索 M 函数的定义 (包含 window.location):');
const mDefRegex = /[,;{]\s*M\s*=\s*[^,;]{0,800}window\.location[^,;]{0,200}/g;
const mDefs = content.match(mDefRegex);

if (mDefs) {
  mDefs.forEach((def, i) => {
    console.log(`\n定义 ${i + 1}:`);
    console.log(def);
  });
}

// 搜索可能的 URL 字符串
console.log('\n\n搜索可能包含 URL 的字符串:');
const stringRegex = /["'][^"']{30,}["']/g;
const strings = content.match(stringRegex);

if (strings) {
  const urlLike = strings.filter(s => s.includes('http') || s.includes('.com') || s.includes('://'));
  console.log(`找到 ${urlLike.length} 个类似 URL 的字符串:`);
  urlLike.slice(0, 10).forEach(s => console.log(s));
}
