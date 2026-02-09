import OpenAI from 'openai';
import { config } from '../utils/config.js';
import { Logger } from '../utils/logger.js';
import fs from 'fs-extra';
import crypto from 'crypto';
import path from 'path';

const logger = new Logger('AI-ANALYZER');

export class AIAnalyzer {
  constructor() {
    this.openai = null;
    this.cache = new Map();
    this.cacheDir = path.join(config.output.baseDir, '.cache');
    this.initOpenAI();
  }

  /**
   * 初始化 AI 客户端（支持 OpenAI 和 Gemini）
   */
  initOpenAI() {
    if (!config.openai.apiKey) {
      logger.warn('未配置 API Key，AI 分析功能将不可用');
      logger.info('请在 .env 文件中配置 OPENAI_API_KEY');
      return;
    }

    const clientConfig = {
      apiKey: config.openai.apiKey,
    };

    // 如果配置了自定义 baseURL，则使用（用于 Gemini 等兼容 OpenAI 的 API）
    if (config.openai.baseURL) {
      clientConfig.baseURL = config.openai.baseURL;
    }

    this.openai = new OpenAI(clientConfig);
    logger.success(`AI 客户端初始化完成 (模型: ${config.openai.model})`);
  }

  /**
   * 分析单个 JavaScript 代码块
   */
  async analyzeScript(script) {
    if (!this.openai) {
      throw new Error('OpenAI 客户端未初始化');
    }

    const code = script.content;
    if (!code || code.trim().length === 0) {
      return {
        isTracking: false,
        type: 'empty',
        confidence: 1.0,
        reason: '代码为空',
      };
    }

    // 检查缓存
    const cacheKey = this.getCacheKey(code);
    if (config.ai.enableCache) {
      const cached = await this.getFromCache(cacheKey);
      if (cached) {
        logger.debug(`使用缓存结果: ${script.id}`);
        return cached;
      }
    }

    logger.info(`分析脚本: ${script.id} (${code.length} 字符)`);

    try {
      const prompt = this.buildAnalysisPrompt(code, script);
      
      const requestConfig = {
        model: config.openai.model,
        messages: [
          {
            role: 'system',
            content: '你是一个专业的JavaScript代码分析专家，擅长识别网页追踪代码。请仔细分析提供的代码，判断是否为追踪代码，并返回JSON格式的结果。',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.3,
      };

      // Gemini 模型不支持 response_format，需要在 prompt 中明确要求 JSON
      if (!config.openai.model.includes('gemini')) {
        requestConfig.response_format = { type: 'json_object' };
      }

      const response = await this.openai.chat.completions.create(requestConfig);

      // 处理 Gemini 返回的 markdown 格式 JSON
      let content = response.choices[0].message.content.trim();
      
      // 移除 markdown 代码块标记
      if (content.startsWith('```json')) {
        content = content.replace(/^```json\s*\n?/, '').replace(/\n?```\s*$/, '');
      } else if (content.startsWith('```')) {
        content = content.replace(/^```\s*\n?/, '').replace(/\n?```\s*$/, '');
      }
      
      const result = JSON.parse(content);
      
      // 保存到缓存
      if (config.ai.enableCache) {
        await this.saveToCache(cacheKey, result);
      }

      logger.success(`分析完成: ${script.id} - ${result.isTracking ? '追踪代码' : '正常代码'}`);
      return result;
    } catch (error) {
      logger.error(`分析失败: ${script.id} - ${error.message}`);
      return {
        isTracking: false,
        type: 'error',
        confidence: 0,
        reason: `分析失败: ${error.message}`,
        error: error.message,
      };
    }
  }

  /**
   * 批量分析多个脚本
   */
  async analyzeScripts(scripts, options = {}) {
    const { batchSize = 5, delay = 1000 } = options;
    logger.info(`开始批量分析 ${scripts.length} 个脚本...`);

    const results = [];
    const scriptsWithContent = scripts.filter(s => s.content && s.content.trim());

    for (let i = 0; i < scriptsWithContent.length; i += batchSize) {
      const batch = scriptsWithContent.slice(i, i + batchSize);
      logger.info(`处理批次 ${Math.floor(i / batchSize) + 1}/${Math.ceil(scriptsWithContent.length / batchSize)}`);

      const batchResults = await Promise.all(
        batch.map(script => this.analyzeScript(script))
      );

      results.push(...batchResults.map((result, index) => ({
        script: batch[index],
        analysis: result,
      })));

      // 延迟以避免API限流
      if (i + batchSize < scriptsWithContent.length) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    // 统计结果
    const trackingCount = results.filter(r => r.analysis.isTracking).length;
    logger.success(`批量分析完成: ${trackingCount}/${results.length} 个追踪代码`);

    return results;
  }

  /**
   * 构建分析提示词
   */
  buildAnalysisPrompt(code, script) {
    return `请分析以下 JavaScript 代码，判断是否为追踪代码（如 Google Analytics、Facebook Pixel、百度统计等）。

代码信息：
- 类型: ${script.type}
- 来源: ${script.src || '内联代码'}
- 位置: ${JSON.stringify(script.location)}

代码内容：
\`\`\`javascript
${code.substring(0, 5000)} ${code.length > 5000 ? '...(已截断)' : ''}
\`\`\`

请返回 JSON 格式的分析结果，包含以下字段：
{
  "isTracking": true/false,  // 是否为追踪代码
  "type": "string",          // 追踪类型，如: "google_analytics", "facebook_pixel", "baidu_tongji", "tencent_analytics", "cnzz", "user_behavior", "cookie_tracking", "fingerprint", "heatmap", "ab_testing", "other", "not_tracking"
  "confidence": 0.0-1.0,     // 置信度 (0-1)
  "reason": "string",        // 判断理由
  "trackingFeatures": [],    // 追踪特征列表（如果是追踪代码）
  "vendor": "string"         // 供应商名称（如果能识别）
}

识别要点：
1. 查找常见追踪服务的域名和API调用
2. 检查是否收集用户数据（如页面访问、点击、滚动等）
3. 检查是否设置或读取 Cookie、localStorage
4. 检查是否发送数据到第三方服务器
5. 识别常见的追踪SDK和库
6. 区分功能性代码和追踪代码`;
  }

  /**
   * 获取缓存键
   */
  getCacheKey(code) {
    return crypto.createHash('md5').update(code).digest('hex');
  }

  /**
   * 从缓存读取
   */
  async getFromCache(key) {
    if (this.cache.has(key)) {
      return this.cache.get(key);
    }

    try {
      await fs.ensureDir(this.cacheDir);
      const cachePath = path.join(this.cacheDir, `${key}.json`);
      if (await fs.pathExists(cachePath)) {
        const data = await fs.readJSON(cachePath);
        this.cache.set(key, data);
        return data;
      }
    } catch (error) {
      logger.debug(`缓存读取失败: ${error.message}`);
    }

    return null;
  }

  /**
   * 保存到缓存
   */
  async saveToCache(key, data) {
    this.cache.set(key, data);

    try {
      await fs.ensureDir(this.cacheDir);
      const cachePath = path.join(this.cacheDir, `${key}.json`);
      await fs.writeJSON(cachePath, data);
    } catch (error) {
      logger.debug(`缓存保存失败: ${error.message}`);
    }
  }

  /**
   * 清除缓存
   */
  async clearCache() {
    this.cache.clear();
    try {
      await fs.remove(this.cacheDir);
      logger.success('缓存已清除');
    } catch (error) {
      logger.error(`清除缓存失败: ${error.message}`);
    }
  }
}
