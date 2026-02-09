# 内容类型检测器 (ContentTypeDetector)

## 概述

`ContentTypeDetector` 是一个智能文件类型检测工具，能够根据文件的实际内容、HTTP 响应头（Content-Type）和 URL 扩展名来确定正确的文件扩展名。

## 问题背景

在网页爬取过程中，经常会遇到以下问题：

1. **URL 没有扩展名**：如 `https://privacy-policy.truste.com/privacy-seal/seal?rid=xxx`
2. **Content-Type 不准确**：服务器返回错误的 MIME 类型
3. **文件被错误保存**：SVG 文件被保存为 `.png`，导致浏览器无法正确渲染

## 解决方案

### 检测优先级

`ContentTypeDetector` 使用三层检测机制，按优先级排序：

1. **文件内容检测**（最高优先级）
   - 检查文件魔数（文件头字节）
   - 检查文本特征（如 SVG、HTML）
   
2. **Content-Type 检测**（中等优先级）
   - 解析 HTTP 响应头中的 `Content-Type`
   - 映射 MIME 类型到文件扩展名
   
3. **URL 扩展名**（最低优先级）
   - 从 URL 路径中提取扩展名
   - 作为最后的备选方案

### 支持的文件类型

#### 图片格式
- JPEG (`.jpg`)
- PNG (`.png`)
- GIF (`.gif`)
- WebP (`.webp`)
- SVG (`.svg`) ⭐ 特别支持
- BMP (`.bmp`)
- ICO (`.ico`)
- TIFF (`.tiff`)
- AVIF (`.avif`)

#### 视频格式
- MP4 (`.mp4`)
- WebM (`.webm`)
- OGG (`.ogg`)
- MOV (`.mov`)
- AVI (`.avi`)
- FLV (`.flv`)
- MKV (`.mkv`)

#### 字体格式
- WOFF (`.woff`)
- WOFF2 (`.woff2`)
- TTF (`.ttf`)
- OTF (`.otf`)
- EOT (`.eot`)

#### Web 资源
- HTML (`.html`)
- CSS (`.css`)
- JavaScript (`.js`)
- JSON (`.json`)
- XML (`.xml`)

#### 其他
- PDF (`.pdf`)
- ZIP (`.zip`)
- RAR (`.rar`)
- 7Z (`.7z`)
- TAR (`.tar`)
- GZIP (`.gz`)

## 使用方法

### 1. 基本用法

```javascript
import { ContentTypeDetector } from './src/utils/contentTypeDetector.js';
import fs from 'fs-extra';

// 读取文件内容
const buffer = await fs.readFile('path/to/file.png');

// 检测扩展名
const result = ContentTypeDetector.getExtFromContent(buffer);
console.log(result); // { ext: '.svg', mime: 'image/svg+xml' }
```

### 2. 从 Content-Type 检测

```javascript
const contentType = 'image/svg+xml';
const ext = ContentTypeDetector.getExtFromContentType(contentType);
console.log(ext); // '.svg'
```

### 3. 综合检测（推荐）

```javascript
const buffer = await fs.readFile('file.png');
const contentType = 'image/png'; // 错误的 Content-Type
const urlExt = '.png'; // 错误的 URL 扩展名

// 综合检测，优先使用内容检测
const correctExt = ContentTypeDetector.detectExtension(buffer, contentType, urlExt);
console.log(correctExt); // '.svg' (根据实际内容)
```

### 4. 验证并修正文件扩展名

```javascript
const filePath = 'resources/a2518e5341ae75e78ce23c5a4a14a17c.png';
const buffer = await fs.readFile(filePath);
const contentType = 'image/png';

const validation = ContentTypeDetector.validateAndCorrectExtension(
  filePath,
  buffer,
  contentType
);

if (validation.needsRename) {
  console.log(`需要重命名: ${filePath} → ${validation.correctPath}`);
  console.log(`检测到的扩展名: ${validation.detectedExt}`);
  
  // 重命名文件
  await fs.rename(filePath, validation.correctPath);
}
```

## 集成到爬虫系统

### DownloadManager

`DownloadManager` 在下载文件时自动检测并修正扩展名：

```javascript
// 下载小文件
async downloadSmallFile(url, localPath, timeout) {
  const response = await this.page.goto(url, { timeout });
  const content = await response.body();
  const contentType = response.headers()['content-type'];
  
  // 自动检测并修正扩展名
  const validation = ContentTypeDetector.validateAndCorrectExtension(
    localPath,
    content,
    contentType
  );
  
  // 使用正确的路径保存
  await fs.writeFile(validation.correctPath, content);
  
  return {
    success: true,
    finalPath: validation.correctPath,
    corrected: validation.needsRename,
    detectedExt: validation.detectedExt,
  };
}
```

### ResourceCrawler

`ResourceCrawler` 在保存资源时自动检测并修正扩展名：

```javascript
// 保存资源文件
for (const [resourceUrl, content] of this.resourceContents.entries()) {
  const resource = this.resources.get(resourceUrl);
  const contentType = resource.headers['content-type'];
  
  // 生成临时路径
  const tempPath = path.join(resourcesDir, `${hash}${urlExt}`);
  
  // 检测并修正扩展名
  const validation = ContentTypeDetector.validateAndCorrectExtension(
    tempPath,
    content,
    contentType
  );
  
  // 使用正确的路径保存
  await fs.writeFile(validation.correctPath, content);
  
  if (validation.needsRename) {
    logger.debug(`已修正扩展名: ${validation.originalExt} → ${validation.detectedExt}`);
  }
}
```

### ResourceSupplementer

`ResourceSupplementer` 在补充下载资源时自动检测并修正扩展名：

```javascript
const result = await this.downloadResource(fullUrl, localPath);

if (result.success) {
  // 使用实际保存的路径（可能已被修正扩展名）
  const actualPath = result.finalPath || localPath;
  const relativePath = path.relative(pageDir, actualPath).replace(/\\/g, '/');
  urlMap.set(resourceUrl, relativePath);
  
  if (result.corrected) {
    logger.success(`✅ 成功（已修正扩展名 ${result.detectedExt}）`);
  }
}
```

## 实际案例

### 案例 1: TRUSTe 隐私徽章

**问题**：
- URL: `https://privacy-policy.truste.com/privacy-seal/seal?rid=xxx`
- 实际内容: SVG
- 被错误保存为: `a2518e5341ae75e78ce23c5a4a14a17c.png`
- 结果: 浏览器无法显示

**解决**：
```javascript
// 自动检测
const buffer = await fs.readFile('a2518e5341ae75e78ce23c5a4a14a17c.png');
const result = ContentTypeDetector.getExtFromContent(buffer);
// result: { ext: '.svg', mime: 'image/svg+xml' }

// 自动重命名为 .svg
// 浏览器正常显示 ✅
```

### 案例 2: 响应式图片

**问题**：
- 多个 `<source>` 标签引用不同尺寸的图片
- 部分图片未下载，但被错误标记为 `.png`

**解决**：
```javascript
// 下载时自动检测实际格式
// 如果是 WebP，自动保存为 .webp
// HTML 引用自动更新为正确的扩展名
```

## 技术细节

### 文件魔数（Magic Numbers）

文件魔数是文件开头的特定字节序列，用于识别文件类型：

```javascript
// PNG: 89 50 4E 47 0D 0A 1A 0A
{ bytes: [0x89, 0x50, 0x4E, 0x47], ext: '.png' }

// JPEG: FF D8 FF
{ bytes: [0xFF, 0xD8, 0xFF], ext: '.jpg' }

// SVG: <?xml 或 <svg
{ text: '<svg', ext: '.svg' }
```

### MIME 类型映射

```javascript
MIME_TO_EXT = {
  'image/svg+xml': '.svg',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'font/woff2': '.woff2',
  // ... 更多映射
}
```

## 性能考虑

1. **只检查文件头**：只读取前 100 字节进行魔数检测
2. **文本检测限制**：只检查前 500 字节的文本特征
3. **缓存结果**：检测结果可以缓存，避免重复检测

## 日志输出

```
[CONTENT-TYPE] 📝 扩展名不匹配: .png → .svg
[DOWNLOAD-MGR] ✅ 成功（已修正扩展名 .svg）: a2518e5341ae75e78ce23c5a4a14a17c.svg (12222 bytes)
[RESOURCE-补充] ✅ 成功（已修正扩展名 .svg）: a2518e5341ae75e78ce23c5a4a14a17c.svg (12222 bytes)
```

## 未来改进

1. **支持更多文件类型**：添加更多魔数和 MIME 类型映射
2. **深度内容分析**：对于复杂格式，进行更深入的内容分析
3. **机器学习**：使用 ML 模型识别未知文件类型
4. **性能优化**：并行检测多个文件

## 总结

`ContentTypeDetector` 通过三层检测机制，确保文件被保存为正确的扩展名，解决了网页爬取中常见的文件类型识别问题。它已经集成到 `DownloadManager`、`ResourceCrawler` 和 `ResourceSupplementer` 中，自动工作，无需手动干预。

**关键优势**：
- ✅ 自动检测文件实际类型
- ✅ 优先使用内容检测，最准确
- ✅ 支持 50+ 种文件格式
- ✅ 无缝集成到现有爬虫系统
- ✅ 详细的日志输出
- ✅ 零配置，开箱即用
