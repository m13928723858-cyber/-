import fs from 'fs-extra';
import path from 'path';
import crypto from 'crypto';

/**
 * 确保目录存在
 */
export async function ensureDir(dirPath) {
  await fs.ensureDir(dirPath);
}

/**
 * 生成URL的哈希值作为文件名
 */
export function urlToHash(url) {
  return crypto.createHash('md5').update(url).digest('hex');
}

/**
 * 从URL提取域名
 */
export function extractDomain(url) {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname;
  } catch (error) {
    return 'unknown';
  }
}

/**
 * 生成安全的文件名
 */
export function sanitizeFilename(filename) {
  return filename.replace(/[^a-z0-9]/gi, '_').toLowerCase();
}

/**
 * 保存JSON文件
 */
export async function saveJSON(filePath, data) {
  await fs.writeJSON(filePath, data, { spaces: 2 });
}

/**
 * 读取JSON文件
 */
export async function readJSON(filePath) {
  return await fs.readJSON(filePath);
}

/**
 * 获取文件扩展名
 */
export function getExtension(url) {
  const pathname = new URL(url).pathname;
  const ext = path.extname(pathname);
  return ext || '.html';
}

/**
 * 格式化文件大小
 */
export function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

/**
 * 延迟函数
 */
export function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
