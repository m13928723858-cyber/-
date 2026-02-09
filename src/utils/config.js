import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

export const config = {
  // AI Configuration (支持 OpenAI、Gemini、Dolphin AI 等兼容 OpenAI 的 API)
  openai: {
    apiKey: process.env.OPENAI_API_KEY || '',
    model: process.env.OPENAI_MODEL || 'gemini-3-flash-preview',
    baseURL: process.env.OPENAI_BASE_URL || 'https://dolphin-chat.ihippogame.com/api/v1',
  },
  
  // Output Configuration
  output: {
    baseDir: process.env.OUTPUT_DIR || './output',
    rawDir: process.env.RAW_DIR || './output/raw',
    cleanedDir: process.env.CLEANED_DIR || './output/cleaned',
  },
  
  // Crawler Configuration
  crawler: {
    headless: process.env.HEADLESS === 'true',
    timeout: parseInt(process.env.TIMEOUT || '60000'), // 增加到60秒
    maxConcurrent: parseInt(process.env.MAX_CONCURRENT || '3'),
  },
  
  // AI Analysis Configuration
  ai: {
    provider: process.env.AI_PROVIDER || 'openai',
    enableCache: process.env.ENABLE_CACHE === 'true',
  },
  
  // Paths
  paths: {
    root: path.resolve(__dirname, '../..'),
    config: path.resolve(__dirname, '../../config'),
    rules: path.resolve(__dirname, '../../config/rules.json'),
  }
};
