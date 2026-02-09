import OpenAI from 'openai';
import { config } from '../utils/config.js';
import { Logger } from '../utils/logger.js';
import fs from 'fs-extra';
import crypto from 'crypto';
import path from 'path';
import { parse } from 'node-html-parser';

const logger = new Logger('AI-DYNAMIC-LINK-ANALYZER');

/**
 * AI 动态链接分析器
 * 专门处理通过 JavaScript 动态绑定的跳转链接
 */
export class AIDynamicLinkAnalyzer {
  constructor() {
    this.openai = null;
    this.cache = new Map();
    this.cacheDir = path.join(config.output.baseDir, '.cache', 'dynamic-links');
    this.initOpenAI();
  }

  /**
   * 初始化 AI 客户端
   */
  initOpenAI() {
    if (!config.openai.apiKey) {
      logger.warn('未配置 API Key，AI 动态链接分析功能将不可用');
      return;
    }

    const clientConfig = {
      apiKey: config.openai.apiKey,
    };

    if (config.openai.baseURL) {
      clientConfig.baseURL = config.openai.baseURL;
    }

    this.openai = new OpenAI(clientConfig);
    logger.success(`AI 动态链接分析器初始化完成 (模型: ${config.openai.model})`);
  }

  /**
   * 从 HTML 中提取动态链接元素
   */
  extractDynamicLinks(html, baseUrl) {
    const root = parse(html);
    const dynamicLinks = [];
    const baseUrlObj = new URL(baseUrl);
    const baseDomain = baseUrlObj.hostname;

    // 1. 提取没有 href 但有 class/id 的 <a> 标签（可能通过 JS 绑定）
    const aTags = root.querySelectorAll('a');
    aTags.forEach((tag, index) => {
      const href = tag.getAttribute('href');
      const classes = tag.getAttribute('class') || '';
      const id = tag.getAttribute('id') || '';
      const text = tag.text.trim();
      const style = tag.getAttribute('style') || '';

      // 没有 href 或 href 为 # 的链接，可能是动态绑定
      if ((!href || href === '#' || href === 'javascript:void(0)') && (classes || id)) {
        dynamicLinks.push({
          id: `dynamic_a_${index}`,
          type: 'a_dynamic',
          classes,
          elementId: id,
          text: text.substring(0, 100),
          style,
          element: tag,
          selector: id ? `a#${id}` : classes ? `a.${classes.split(' ')[0]}` : null,
        });
      }
    });

    // 2. 提取有 cursor:pointer 样式的元素（可能是可点击的）
    const clickableElements = root.querySelectorAll('[style*="cursor"]');
    clickableElements.forEach((tag, index) => {
      const style = tag.getAttribute('style') || '';
      if (style.includes('cursor: pointer') || style.includes('cursor:pointer')) {
        const classes = tag.getAttribute('class') || '';
        const id = tag.getAttribute('id') || '';
        const text = tag.text.trim();
        const tagName = tag.rawTagName;

        if (tagName !== 'a') { // 排除已经处理过的 <a> 标签
          dynamicLinks.push({
            id: `dynamic_${tagName}_${index}`,
            type: `${tagName}_clickable`,
            classes,
            elementId: id,
            text: text.substring(0, 100),
            style,
            element: tag,
            selector: id ? `${tagName}#${id}` : classes ? `${tagName}.${classes.split(' ')[0]}` : null,
          });
        }
      }
    });

    // 3. 提取常见的订单/购买按钮类名
    const orderButtonPatterns = [
      'order', 'buy', 'checkout', 'purchase', 'cart',
      'cta', 'btn-primary', 'add-to-cart', 'shop-now',
      'orderNwbtn', 'floatingbtn', 'orderBtn', 'buyBtn'
    ];

    orderButtonPatterns.forEach(pattern => {
      const elements = root.querySelectorAll(`[class*="${pattern}"]`);
      elements.forEach((tag, index) => {
        const classes = tag.getAttribute('class') || '';
        const id = tag.getAttribute('id') || '';
        const text = tag.text.trim();
        const tagName = tag.rawTagName;
        const href = tag.getAttribute('href');

        // 只添加没有 href 或 href 为 # 的元素
        if (!href || href === '#' || href === 'javascript:void(0)') {
          const elementId = `dynamic_${pattern}_${index}`;
          
          // 避免重复添加
          if (!dynamicLinks.find(link => link.selector === (id ? `${tagName}#${id}` : `${tagName}.${classes.split(' ')[0]}`))) {
            dynamicLinks.push({
              id: elementId,
              type: `${tagName}_order_button`,
              classes,
              elementId: id,
              text: text.substring(0, 100),
              pattern,
              element: tag,
              selector: id ? `${tagName}#${id}` : classes ? `${tagName}.${classes.split(' ')[0]}` : null,
            });
          }
        }
      });
    });

    logger.info(`提取到 ${dynamicLinks.length} 个动态链接元素`);
    return { dynamicLinks, root, baseDomain };
  }

  /**
   * 提取 JavaScript 代码中的事件绑定
   */
  extractJavaScriptBindings(html) {
    const scriptMatches = [];
    
    // 提取所有 <script> 标签内容
    const scriptRegex = /<script[^>]*>([\s\S]*?)<\/script>/gi;
    let match;
    
    while ((match = scriptRegex.exec(html)) !== null) {
      const scriptContent = match[1];
      
      // 查找事件绑定模式
      const patterns = [
        // querySelector/querySelectorAll + addEventListener
        /querySelector(?:All)?\(['"]([^'"]+)['"]\)\.addEventListener\(['"]click['"],\s*(?:function\s*\(|.*?=>)/gi,
        // jQuery 风格: $('.class').click() 或 $('#id').click()
        /\$\(['"]([^'"]+)['"]\)\.(?:on\(['"]click['"]|click\()/gi,
        // document.getElementsByClassName/getElementById
        /getElementsBy(?:ClassName|Id)\(['"]([^'"]+)['"]\)[^\n]*addEventListener\(['"]click['"]/gi,
        // 直接赋值: element.onclick = 
        /\.onclick\s*=\s*function/gi,
      ];

      patterns.forEach(pattern => {
        let bindingMatch;
        while ((bindingMatch = pattern.exec(scriptContent)) !== null) {
          scriptMatches.push({
            selector: bindingMatch[1] || 'unknown',
            context: scriptContent.substring(Math.max(0, bindingMatch.index - 100), Math.min(scriptContent.length, bindingMatch.index + 200)),
          });
        }
      });
    }

    logger.info(`找到 ${scriptMatches.length} 个 JavaScript 事件绑定`);
    return scriptMatches;
  }

  /**
   * 使用 AI 分析动态链接的跳转目标
   */
  async analyzeDynamicLink(link, jsBindings, baseDomain) {
    if (!this.openai) {
      throw new Error('OpenAI 客户端未初始化');
    }

    // 构建分析内容
    const linkInfo = `元素类型: ${link.type}
选择器: ${link.selector || '无'}
类名: ${link.classes}
ID: ${link.elementId}
文本: ${link.text}
样式: ${link.style || '无'}`;

    // 查找相关的 JS 绑定
    const relatedBindings = jsBindings.filter(binding => {
      if (link.elementId && binding.selector.includes(link.elementId)) return true;
      if (link.classes && binding.selector.includes(link.classes.split(' ')[0])) return true;
      return false;
    });

    const bindingsInfo = relatedBindings.length > 0
      ? `\n相关 JavaScript 绑定:\n${relatedBindings.map(b => `- 选择器: ${b.selector}\n  代码片段: ${b.context}`).join('\n')}`
      : '\n未找到相关 JavaScript 绑定';

    // 检查缓存
    const cacheKey = this.getCacheKey(linkInfo + bindingsInfo);
    if (config.ai.enableCache) {
      const cached = await this.getFromCache(cacheKey);
      if (cached) {
        logger.debug(`使用缓存结果: ${link.id}`);
        return cached;
      }
    }

    logger.info(`分析动态链接: ${link.id}`);

    try {
      const prompt = this.buildAnalysisPrompt(linkInfo, bindingsInfo, baseDomain);
      
      const requestConfig = {
        model: config.openai.model,
        messages: [
          {
            role: 'system',
            content: '你是一个专业的网页分析专家，擅长识别通过 JavaScript 动态绑定的跳转链接。请仔细分析提供的元素信息和 JavaScript 代码，判断这个元素是否会跳转到外部网站，并返回JSON格式的结果。',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.3,
      };

      // Gemini 模型不支持 response_format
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

      logger.success(`分析完成: ${link.id} - ${result.isDynamicJump ? '动态跳转' : '非跳转元素'}`);
      return result;
    } catch (error) {
      logger.error(`分析失败: ${link.id} - ${error.message}`);
      return {
        isDynamicJump: false,
        confidence: 0,
        reason: `分析失败: ${error.message}`,
        error: error.message,
      };
    }
  }

  /**
   * 批量分析动态链接
   */
  async analyzeDynamicLinks(dynamicLinks, jsBindings, baseDomain, options = {}) {
    const { batchSize = 5, delay = 1000 } = options;
    logger.info(`开始批量分析 ${dynamicLinks.length} 个动态链接...`);

    const results = [];

    for (let i = 0; i < dynamicLinks.length; i += batchSize) {
      const batch = dynamicLinks.slice(i, i + batchSize);
      logger.info(`处理批次 ${Math.floor(i / batchSize) + 1}/${Math.ceil(dynamicLinks.length / batchSize)}`);

      const batchResults = await Promise.all(
        batch.map(link => this.analyzeDynamicLink(link, jsBindings, baseDomain))
      );

      results.push(...batchResults.map((result, index) => ({
        link: batch[index],
        analysis: result,
      })));

      // 延迟以避免API限流
      if (i + batchSize < dynamicLinks.length) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    // 统计结果
    const dynamicJumpCount = results.filter(r => r.analysis.isDynamicJump).length;
    logger.success(`批量分析完成: ${dynamicJumpCount}/${results.length} 个动态跳转链接`);

    return results;
  }

  /**
   * 构建分析提示词
   */
  buildAnalysisPrompt(linkInfo, bindingsInfo, baseDomain) {
    return `请分析以下网页元素，判断它是否通过 JavaScript 动态绑定实现跳转到外部网站。

当前网站域名: ${baseDomain}

元素信息：
${linkInfo}

${bindingsInfo}

请返回 JSON 格式的分析结果，包含以下字段：
{
  "isDynamicJump": true/false,  // 是否为动态跳转到外部网站
  "confidence": 0.0-1.0,         // 置信度 (0-1)
  "reason": "string",            // 判断理由
  "jumpType": "string",          // 跳转类型: "checkout"(结账), "external_site"(外部网站), "popup"(弹窗), "sdk_tracking"(SDK追踪), "none"(不跳转)
  "targetUrl": "string",         // 目标URL（如果能从代码中识别）
  "bindingMethod": "string"      // 绑定方式: "addEventListener", "onclick", "jquery", "sdk", "unknown"
}

判断标准：
1. 元素没有 href 属性或 href="#"，但有明显的点击样式（cursor:pointer）
2. 类名包含 order, buy, checkout, purchase, cart 等关键词
3. JavaScript 代码中有事件绑定（addEventListener, onclick, jQuery click 等）
4. 代码中包含 window.location, window.open, 或第三方 SDK 调用（如 EF.click, gtag 等）
5. 特别注意 Everflow, Google Analytics, Facebook Pixel 等追踪 SDK 的跳转

请仔细分析并给出准确判断。`;
  }

  /**
   * 为动态链接添加 href 属性
   */
  addHrefToDynamicLinks(html, analysisResults, replacementUrl) {
    const root = parse(html);
    let addedCount = 0;

    analysisResults.forEach(result => {
      if (result.analysis.isDynamicJump && result.analysis.confidence >= 0.7) {
        const link = result.link;
        
        try {
          let elements = [];
          
          // 通过选择器查找元素
          if (link.selector) {
            elements = root.querySelectorAll(link.selector);
          }
          
          // 如果没找到，尝试通过类名查找
          if (elements.length === 0 && link.classes) {
            const firstClass = link.classes.split(' ')[0];
            elements = root.querySelectorAll(`.${firstClass}`);
          }
          
          elements.forEach(el => {
            const tagName = el.rawTagName.toLowerCase();
            const currentHref = el.getAttribute('href');
            
            // 只处理没有 href 或 href 为 # 的元素
            if (!currentHref || currentHref === '#' || currentHref === 'javascript:void(0)') {
              // 如果是 <a> 标签，直接添加 href
              if (tagName === 'a') {
                el.setAttribute('href', replacementUrl);
                
                // 移除可能干扰的 onclick 属性
                if (el.getAttribute('onclick')) {
                  el.removeAttribute('onclick');
                }
                
                addedCount++;
                logger.info(`✓ 添加 href 到 <a>: ${link.selector || link.classes} -> ${replacementUrl}`);
              }
              // 如果是 <button> 或其他元素，查找父级 <a> 标签
              else if (tagName === 'button' || tagName === 'div' || tagName === 'span') {
                const parentA = el.parentNode;
                if (parentA && parentA.rawTagName && parentA.rawTagName.toLowerCase() === 'a') {
                  const parentHref = parentA.getAttribute('href');
                  if (!parentHref || parentHref === '#' || parentHref === 'javascript:void(0)') {
                    parentA.setAttribute('href', replacementUrl);
                    
                    // 移除可能干扰的 onclick 属性
                    if (parentA.getAttribute('onclick')) {
                      parentA.removeAttribute('onclick');
                    }
                    
                    addedCount++;
                    logger.info(`✓ 添加 href 到父级 <a>: ${link.selector || link.classes} -> ${replacementUrl}`);
                  }
                } else {
                  logger.warn(`⚠ 跳过非 <a> 元素: <${tagName}> ${link.selector || link.classes}`);
                }
              }
            }
          });
        } catch (error) {
          logger.warn(`处理失败: ${link.id} - ${error.message}`);
        }
      }
    });

    logger.success(`共为 ${addedCount} 个动态链接添加 href 属性`);
    return {
      html: root.toString(),
      addedCount,
    };
  }

  /**
   * 完整的动态链接分析和处理流程
   */
  async analyzeAndFixDynamicLinks(html, baseUrl, replacementUrl, options = {}) {
    logger.info('=== 开始动态链接分析和处理 ===');
    
    // 1. 提取动态链接元素
    const { dynamicLinks, baseDomain } = this.extractDynamicLinks(html, baseUrl);
    
    if (dynamicLinks.length === 0) {
      logger.warn('未找到任何动态链接元素');
      // 生成空报告
      const emptyReport = {
        timestamp: new Date().toISOString(),
        summary: {
          totalDynamicElements: 0,
          dynamicJumpLinks: 0,
          hrefAdded: 0,
          jsBindingsFound: 0,
        },
        dynamicJumpsByType: {},
        dynamicJumpsByBindingMethod: {},
        details: [],
      };
      return {
        html,
        addedCount: 0,
        analysisResults: [],
        report: emptyReport,
      };
    }

    // 2. 提取 JavaScript 绑定
    const jsBindings = this.extractJavaScriptBindings(html);

    // 3. AI 分析动态链接
    const analysisResults = await this.analyzeDynamicLinks(dynamicLinks, jsBindings, baseDomain, options);

    // 4. 为动态链接添加 href
    const fixResult = this.addHrefToDynamicLinks(html, analysisResults, replacementUrl);

    // 5. 生成报告
    const report = this.generateReport(analysisResults, fixResult.addedCount, jsBindings.length);

    logger.success('=== 动态链接分析和处理完成 ===');
    
    return {
      html: fixResult.html,
      addedCount: fixResult.addedCount,
      analysisResults,
      report,
    };
  }

  /**
   * 生成分析报告
   */
  generateReport(analysisResults, addedCount, jsBindingsCount) {
    const dynamicJumps = analysisResults.filter(r => r.analysis.isDynamicJump);
    
    const byJumpType = {};
    dynamicJumps.forEach(r => {
      const type = r.analysis.jumpType || 'unknown';
      byJumpType[type] = (byJumpType[type] || 0) + 1;
    });

    const byBindingMethod = {};
    dynamicJumps.forEach(r => {
      const method = r.analysis.bindingMethod || 'unknown';
      byBindingMethod[method] = (byBindingMethod[method] || 0) + 1;
    });

    return {
      timestamp: new Date().toISOString(),
      summary: {
        totalDynamicElements: analysisResults.length,
        dynamicJumpLinks: dynamicJumps.length,
        nonJumpElements: analysisResults.length - dynamicJumps.length,
        hrefAdded: addedCount,
        jsBindingsFound: jsBindingsCount,
      },
      dynamicJumpsByType: byJumpType,
      dynamicJumpsByBindingMethod: byBindingMethod,
      dynamicJumpDetails: dynamicJumps.map(r => ({
        id: r.link.id,
        type: r.link.type,
        selector: r.link.selector,
        classes: r.link.classes,
        text: r.link.text,
        jumpType: r.analysis.jumpType,
        bindingMethod: r.analysis.bindingMethod,
        targetUrl: r.analysis.targetUrl,
        confidence: r.analysis.confidence,
        reason: r.analysis.reason,
      })),
    };
  }

  /**
   * 获取缓存键
   */
  getCacheKey(content) {
    return crypto.createHash('md5').update(content).digest('hex');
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
      logger.success('动态链接分析缓存已清除');
    } catch (error) {
      logger.error(`清除缓存失败: ${error.message}`);
    }
  }
}
