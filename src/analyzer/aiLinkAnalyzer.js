import OpenAI from 'openai';
import { config } from '../utils/config.js';
import { Logger } from '../utils/logger.js';
import fs from 'fs-extra';
import crypto from 'crypto';
import path from 'path';
import { parse } from 'node-html-parser';

const logger = new Logger('AI-LINK-ANALYZER');

export class AILinkAnalyzer {
  constructor() {
    this.openai = null;
    this.cache = new Map();
    this.cacheDir = path.join(config.output.baseDir, '.cache', 'links');
    this.initOpenAI();
  }

  /**
   * 初始化 AI 客户端
   */
  initOpenAI() {
    if (!config.openai.apiKey) {
      logger.warn('未配置 API Key，AI 链接分析功能将不可用');
      return;
    }

    const clientConfig = {
      apiKey: config.openai.apiKey,
    };

    if (config.openai.baseURL) {
      clientConfig.baseURL = config.openai.baseURL;
    }

    this.openai = new OpenAI(clientConfig);
    logger.success(`AI 链接分析器初始化完成 (模型: ${config.openai.model})`);
  }

  /**
   * 从 HTML 中提取所有链接
   */
  extractLinks(html, baseUrl) {
    const root = parse(html);
    const links = [];
    const baseUrlObj = new URL(baseUrl);
    const baseDomain = baseUrlObj.hostname;

    // 检查是否有 <base> 标签
    const baseTag = root.querySelector('base[href]');
    const effectiveBaseUrl = baseTag ? baseTag.getAttribute('href') : baseUrl;
    logger.debug(`基础URL: ${effectiveBaseUrl}`);

    // 提取所有 <a> 标签
    const aTags = root.querySelectorAll('a[href]');
    aTags.forEach((tag, index) => {
      const href = tag.getAttribute('href');
      const text = tag.text.trim();
      const classes = tag.getAttribute('class') || '';
      const id = tag.getAttribute('id') || '';
      const role = tag.getAttribute('role') || '';
      const dataSlide = tag.getAttribute('data-slide') || '';
      const dataToggle = tag.getAttribute('data-toggle') || '';
      
      if (href && href.trim()) {
        const trimmedHref = href.trim();
        
        // 跳过 Bootstrap 组件控制按钮
        // 1. 轮播图控制按钮 (carousel-control)
        if (classes.includes('carousel-control') || dataSlide) {
          logger.debug(`跳过轮播图控制按钮: ${classes} [data-slide="${dataSlide}"]`);
          return;
        }
        
        // 2. 模态框、折叠面板等触发器
        if (dataToggle && (dataToggle === 'modal' || dataToggle === 'collapse' || 
            dataToggle === 'tab' || dataToggle === 'dropdown')) {
          logger.debug(`跳过 Bootstrap 触发器: [data-toggle="${dataToggle}"]`);
          return;
        }
        
        // 3. 选项卡控制
        if (classes.includes('nav-link') || classes.includes('tab-link') || role === 'tab') {
          logger.debug(`跳过选项卡控制: ${classes}`);
          return;
        }
        
        // 跳过明显的内部导航链接
        // 1. 纯锚点链接 (#)
        // 2. 有 ID 的锚点链接，且页面内有对应的元素
        if (trimmedHref === '#') {
          // 检查是否有 ID，如果有 ID 可能是用于 JavaScript 绑定的导航
          if (id && this.isInternalNavigation(id, text)) {
            logger.debug(`跳过内部导航链接: #${id} - "${text}"`);
            return; // 跳过这个链接
          }
        }
        
        // 跳过锚点链接（#section）
        if (trimmedHref.startsWith('#') && trimmedHref.length > 1) {
          logger.debug(`跳过锚点链接: ${trimmedHref}`);
          return;
        }

        // 跳过特殊协议
        if (trimmedHref.startsWith('javascript:') || 
            trimmedHref.startsWith('mailto:') || 
            trimmedHref.startsWith('tel:')) {
          logger.debug(`跳过特殊协议链接: ${trimmedHref}`);
          return;
        }

        // 解析完整URL（处理相对路径）
        const fullUrl = this.resolveUrl(trimmedHref, effectiveBaseUrl);
        const isExternal = this.isExternalUrl(fullUrl, baseDomain);
        
        links.push({
          id: `link_${index}`,
          type: 'a',
          href: trimmedHref,
          fullUrl: fullUrl,
          isExternal: isExternal,
          text: text.substring(0, 100), // 限制文本长度
          classes,
          elementId: id,
          element: tag,
        });
      }
    });

    // 提取所有 <button> 标签（可能有 onclick 跳转）
    const buttonTags = root.querySelectorAll('button[onclick]');
    buttonTags.forEach((tag, index) => {
      const onclick = tag.getAttribute('onclick');
      const text = tag.text.trim();
      
      if (onclick && (onclick.includes('location') || onclick.includes('href') || onclick.includes('window.open'))) {
        links.push({
          id: `button_${index}`,
          type: 'button',
          onclick: onclick.trim(),
          text: text.substring(0, 100),
          element: tag,
        });
      }
    });

    // 提取所有 <form> 标签
    const formTags = root.querySelectorAll('form[action]');
    formTags.forEach((tag, index) => {
      const action = tag.getAttribute('action');
      const method = tag.getAttribute('method') || 'get';
      
      if (action && action.trim()) {
        links.push({
          id: `form_${index}`,
          type: 'form',
          action: action.trim(),
          method: method.toLowerCase(),
          element: tag,
        });
      }
    });

    logger.info(`提取到 ${links.length} 个链接元素`);
    return { links, root, baseDomain };
  }

  /**
   * 分析单个链接是否为外部跳转
   */
  async analyzeLink(link, baseDomain) {
    if (!this.openai) {
      throw new Error('OpenAI 客户端未初始化');
    }

    // 构建分析内容
    let linkInfo = '';
    if (link.type === 'a') {
      linkInfo = `链接类型: <a> 标签
URL: ${link.href}
文本: ${link.text}
类名: ${link.classes}
ID: ${link.id}`;
    } else if (link.type === 'button') {
      linkInfo = `链接类型: <button> 标签
onclick: ${link.onclick}
文本: ${link.text}`;
    } else if (link.type === 'form') {
      linkInfo = `链接类型: <form> 标签
action: ${link.action}
method: ${link.method}`;
    }

    // 检查缓存
    const cacheKey = this.getCacheKey(linkInfo);
    if (config.ai.enableCache) {
      const cached = await this.getFromCache(cacheKey);
      if (cached) {
        logger.debug(`使用缓存结果: ${link.id}`);
        return cached;
      }
    }

    logger.info(`分析链接: ${link.id}`);

    try {
      const prompt = this.buildAnalysisPrompt(linkInfo, baseDomain);
      
      const requestConfig = {
        model: config.openai.model,
        messages: [
          {
            role: 'system',
            content: '你是一个专业的网页链接分析专家，擅长识别外部跳转链接。请仔细分析提供的链接信息，判断是否为跳转到外部网站的链接，并返回JSON格式的结果。',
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

      logger.success(`分析完成: ${link.id} - ${result.isExternal ? '外部链接' : '内部链接'}`);
      return result;
    } catch (error) {
      logger.error(`分析失败: ${link.id} - ${error.message}`);
      return {
        isExternal: false,
        confidence: 0,
        reason: `分析失败: ${error.message}`,
        error: error.message,
      };
    }
  }

  /**
   * 批量分析链接
   */
  async analyzeLinks(links, baseDomain, options = {}) {
    const { batchSize = 5, delay = 1000 } = options;
    logger.info(`开始批量分析 ${links.length} 个链接...`);

    const results = [];

    for (let i = 0; i < links.length; i += batchSize) {
      const batch = links.slice(i, i + batchSize);
      logger.info(`处理批次 ${Math.floor(i / batchSize) + 1}/${Math.ceil(links.length / batchSize)}`);

      const batchResults = await Promise.all(
        batch.map(link => this.analyzeLink(link, baseDomain))
      );

      results.push(...batchResults.map((result, index) => ({
        link: batch[index],
        analysis: result,
      })));

      // 延迟以避免API限流
      if (i + batchSize < links.length) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    // 统计结果
    const externalCount = results.filter(r => r.analysis.isExternal).length;
    logger.success(`批量分析完成: ${externalCount}/${results.length} 个外部链接`);

    return results;
  }

  /**
   * 构建分析提示词
   */
  buildAnalysisPrompt(linkInfo, baseDomain) {
    return `请分析以下链接，判断是否为跳转到外部网站的链接。

当前网站域名: ${baseDomain}

链接信息：
${linkInfo}

请返回 JSON 格式的分析结果，包含以下字段：
{
  "isExternal": true/false,  // 是否为外部跳转链接
  "confidence": 0.0-1.0,     // 置信度 (0-1)
  "reason": "string",        // 判断理由
  "targetDomain": "string",  // 目标域名（如果能识别）
  "linkPurpose": "string"    // 链接用途，如: "checkout"(结账), "external_site"(外部网站), "internal_nav"(内部导航), "social_media"(社交媒体), "affiliate"(联盟链接), "other"
}

判断标准：
1. 如果链接指向不同的域名（不是 ${baseDomain}），则为外部链接
2. 如果是相对路径（如 /page, ./page, page.html），则为内部链接
3. 如果是锚点链接（如 #section），则为内部链接
4. 如果是 javascript: 或 mailto: 等协议，则不是外部跳转
5. 特别注意结账、购买、订单等按钮，这些通常是外部跳转
6. 注意 onclick 中的 window.location 或 window.open 跳转

⚠️ 重要：请特别注意以下情况，这些都是内部链接，不应该被标记为外部链接：
- href="#" 且有 ID（如 id="why-secure-view", id="reviews"）的链接通常是页面内导航
- 文本包含 "Why", "How", "Reviews", "FAQ" 等的 href="#" 链接通常是滚动到页面某个部分
- 这些链接通过 JavaScript 实现平滑滚动到页面内的某个区域，不是跳转到外部网站

请仔细分析并给出准确判断。`;
  }

  /**
   * 替换外部链接
   */
  replaceExternalLinks(html, analysisResults, replacementUrl) {
    const root = parse(html);
    let replacedCount = 0;

    analysisResults.forEach(result => {
      if (result.analysis.isExternal && result.analysis.confidence >= 0.7) {
        const link = result.link;
        
        try {
          if (link.type === 'a') {
            // 通过原始 href 匹配（支持相对路径）
            const elements = root.querySelectorAll('a[href]');
            elements.forEach(el => {
              const elHref = el.getAttribute('href');
              if (elHref === link.href) {
                el.setAttribute('href', replacementUrl);
                replacedCount++;
                logger.info(`✓ 替换链接: ${link.href} (${link.fullUrl}) -> ${replacementUrl}`);
              }
            });
          } else if (link.type === 'button') {
            // 替换 button 的 onclick
            const elements = root.querySelectorAll('button[onclick]');
            elements.forEach(el => {
              const onclick = el.getAttribute('onclick');
              if (onclick === link.onclick) {
                el.setAttribute('onclick', `window.location.href='${replacementUrl}'`);
                replacedCount++;
                logger.info(`✓ 替换按钮跳转 -> ${replacementUrl}`);
              }
            });
          } else if (link.type === 'form') {
            // 替换 form 的 action
            const elements = root.querySelectorAll('form[action]');
            elements.forEach(el => {
              const elAction = el.getAttribute('action');
              if (elAction === link.action) {
                el.setAttribute('action', replacementUrl);
                replacedCount++;
                logger.info(`✓ 替换表单提交: ${link.action} (${link.fullUrl}) -> ${replacementUrl}`);
              }
            });
          }
        } catch (error) {
          logger.warn(`替换失败: ${link.id} - ${error.message}`);
        }
      }
    });

    logger.success(`共替换 ${replacedCount} 个外部链接`);
    return {
      html: root.toString(),
      replacedCount,
    };
  }

  /**
   * 完整的链接分析和替换流程
   */
  async analyzeAndReplaceLinks(html, baseUrl, replacementUrl, options = {}) {
    logger.info('=== 开始链接分析和替换 ===');
    
    // 1. 提取链接
    const { links, baseDomain } = this.extractLinks(html, baseUrl);
    
    if (links.length === 0) {
      logger.warn('未找到任何链接');
      return {
        html,
        replacedCount: 0,
        analysisResults: [],
      };
    }

    // 2. 分离内部和外部链接（基于域名判断）
    const externalLinks = links.filter(link => link.isExternal);
    const internalLinks = links.filter(link => !link.isExternal);

    logger.info(`链接分类: ${externalLinks.length} 个外部链接, ${internalLinks.length} 个内部链接`);

    // 3. 对外部链接进行 AI 分析（可选，用于确认）
    const analysisResults = [];
    
    // 内部链接直接标记为非外部
    internalLinks.forEach(link => {
      analysisResults.push({
        link,
        analysis: {
          isExternal: false,
          confidence: 1.0,
          reason: '域名匹配，为内部链接',
          targetDomain: baseDomain,
          linkPurpose: 'internal_nav',
        },
      });
    });

    // 外部链接标记为外部（可选择性使用 AI 确认）
    if (options.useAI && this.openai) {
      // 使用 AI 分析外部链接的用途
      const aiResults = await this.analyzeLinks(externalLinks, baseDomain, options);
      analysisResults.push(...aiResults);
    } else {
      // 直接标记为外部链接
      externalLinks.forEach(link => {
        analysisResults.push({
          link,
          analysis: {
            isExternal: true,
            confidence: 1.0,
            reason: '域名不匹配，为外部链接',
            targetDomain: this.extractDomain(link.fullUrl),
            linkPurpose: this.guessPurpose(link),
          },
        });
      });
    }

    // 4. 替换外部链接
    const replaceResult = this.replaceExternalLinks(html, analysisResults, replacementUrl);

    // 5. 生成报告
    const report = this.generateReport(analysisResults, replaceResult.replacedCount);

    logger.success('=== 链接分析和替换完成 ===');
    
    return {
      html: replaceResult.html,
      replacedCount: replaceResult.replacedCount,
      analysisResults,
      report,
    };
  }

  /**
   * 提取URL的域名
   */
  extractDomain(url) {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname;
    } catch (error) {
      return 'unknown';
    }
  }

  /**
   * 根据链接特征猜测用途
   */
  guessPurpose(link) {
    const text = (link.text || '').toLowerCase();
    const href = (link.href || '').toLowerCase();
    const classes = (link.classes || '').toLowerCase();

    // 结账/购买
    if (text.includes('order') || text.includes('buy') || text.includes('checkout') ||
        text.includes('purchase') || text.includes('cart') ||
        href.includes('checkout') || href.includes('order') || href.includes('cart') ||
        classes.includes('checkout') || classes.includes('order')) {
      return 'checkout';
    }

    // 社交媒体
    if (href.includes('facebook') || href.includes('twitter') || href.includes('instagram') ||
        href.includes('youtube') || href.includes('linkedin')) {
      return 'social_media';
    }

    // 联盟链接
    if (href.includes('affiliate') || href.includes('aff') || href.includes('click') ||
        href.includes('track') || href.includes('ref')) {
      return 'affiliate';
    }

    return 'external_site';
  }

  /**
   * 生成分析报告
   */
  generateReport(analysisResults, replacedCount) {
    const externalLinks = analysisResults.filter(r => r.analysis.isExternal);
    
    const byPurpose = {};
    externalLinks.forEach(r => {
      const purpose = r.analysis.linkPurpose || 'other';
      byPurpose[purpose] = (byPurpose[purpose] || 0) + 1;
    });

    return {
      timestamp: new Date().toISOString(),
      summary: {
        totalLinks: analysisResults.length,
        externalLinks: externalLinks.length,
        internalLinks: analysisResults.length - externalLinks.length,
        replacedLinks: replacedCount,
      },
      externalLinksByPurpose: byPurpose,
      externalLinkDetails: externalLinks.map(r => ({
        id: r.link.id,
        type: r.link.type,
        original: r.link.href || r.link.action || r.link.onclick,
        text: r.link.text,
        purpose: r.analysis.linkPurpose,
        targetDomain: r.analysis.targetDomain,
        confidence: r.analysis.confidence,
        reason: r.analysis.reason,
      })),
    };
  }

  /**
   * 判断是否为内部导航链接
   * 通过 ID 和文本内容判断
   */
  isInternalNavigation(id, text) {
    // 常见的内部导航 ID 模式
    const internalNavPatterns = [
      'nav', 'menu', 'section', 'tab', 'accordion',
      'why', 'how', 'what', 'about', 'feature', 'review',
      'faq', 'testimonial', 'benefit', 'spec', 'detail'
    ];
    
    // 检查 ID 是否包含内部导航关键词
    const idLower = id.toLowerCase();
    if (internalNavPatterns.some(pattern => idLower.includes(pattern))) {
      return true;
    }
    
    // 检查文本是否为常见的导航文本
    const textLower = text.toLowerCase();
    const navTexts = [
      'why', 'how', 'what', 'about', 'feature', 'review',
      'faq', 'testimonial', 'benefit', 'specification'
    ];
    
    if (navTexts.some(navText => textLower.includes(navText))) {
      return true;
    }
    
    return false;
  }

  /**
   * 解析相对路径为完整URL
   */
  resolveUrl(href, baseUrl) {
    try {
      // 如果已经是完整URL，直接返回
      if (href.startsWith('http://') || href.startsWith('https://')) {
        return href;
      }

      // 使用 URL 构造函数处理相对路径
      const url = new URL(href, baseUrl);
      return url.href;
    } catch (error) {
      logger.warn(`URL解析失败: ${href} - ${error.message}`);
      return href;
    }
  }

  /**
   * 判断URL是否为外部链接
   */
  isExternalUrl(url, baseDomain) {
    try {
      const urlObj = new URL(url);
      const urlDomain = urlObj.hostname;
      const urlPath = urlObj.pathname.toLowerCase();

      // 特殊路径列表：即使域名相同，这些路径也视为外部链接
      const externalPaths = [
        '/checkout',
        '/order',
        '/cart',
        '/purchase',
        '/buy',
        '/payment',
        '/billing',
        '/confirm',
      ];

      // 检查路径是否包含特殊关键词
      const isSpecialPath = externalPaths.some(path => urlPath.includes(path));
      if (isSpecialPath) {
        logger.debug(`特殊路径视为外部链接: ${urlPath}`);
        return true;
      }

      // 提取主域名（去掉子域名）
      const getMainDomain = (domain) => {
        const parts = domain.split('.');
        if (parts.length >= 2) {
          return parts.slice(-2).join('.');
        }
        return domain;
      };

      const mainBaseDomain = getMainDomain(baseDomain);
      const mainUrlDomain = getMainDomain(urlDomain);

      // 如果主域名相同，则为内部链接
      return mainBaseDomain !== mainUrlDomain;
    } catch (error) {
      // 如果无法解析为URL，假定为内部链接
      return false;
    }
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
      logger.success('链接分析缓存已清除');
    } catch (error) {
      logger.error(`清除缓存失败: ${error.message}`);
    }
  }
}
