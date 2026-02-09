import { Logger } from '../utils/logger.js';
import { readJSON } from '../utils/helpers.js';
import { config } from '../utils/config.js';

const logger = new Logger('RULE-MATCHER');

export class RuleMatcher {
  constructor() {
    this.rules = [];
    this.whitelist = [];
  }

  /**
   * 加载规则配置
   */
  async loadRules(rulesPath = null) {
    const path = rulesPath || config.paths.rules;
    logger.info(`加载规则配置: ${path}`);

    try {
      const rulesConfig = await readJSON(path);
      this.rules = rulesConfig.rules || [];
      this.whitelist = rulesConfig.whitelist || [];
      
      logger.success(`规则加载完成: ${this.rules.length} 条规则, ${this.whitelist.length} 个白名单`);
      return true;
    } catch (error) {
      logger.error(`规则加载失败: ${error.message}`);
      return false;
    }
  }

  /**
   * 匹配单个脚本
   */
  matchScript(script, aiAnalysis = null) {
    const matches = [];

    // 检查白名单
    if (this.isWhitelisted(script)) {
      logger.debug(`脚本在白名单中: ${script.id}`);
      return {
        shouldRemove: false,
        reason: 'whitelisted',
        matches: [],
      };
    }

    // 遍历所有规则
    for (const rule of this.rules) {
      const ruleMatches = this.checkRule(script, rule, aiAnalysis);
      if (ruleMatches.length > 0) {
        matches.push({
          rule: rule.name,
          type: rule.type,
          action: rule.action,
          priority: rule.priority,
          patterns: ruleMatches,
        });
      }
    }

    // 根据匹配结果决定是否删除
    if (matches.length === 0) {
      return {
        shouldRemove: false,
        reason: 'no_match',
        matches: [],
      };
    }

    // 检查是否有任何规则要求删除
    const shouldRemove = matches.some(m => m.action === 'remove');
    const highestPriority = Math.min(...matches.map(m => m.priority));

    return {
      shouldRemove,
      reason: shouldRemove ? 'rule_matched' : 'analyze_only',
      matches,
      priority: highestPriority,
    };
  }

  /**
   * 检查单条规则
   */
  checkRule(script, rule, aiAnalysis) {
    const matchedPatterns = [];
    const code = script.content || '';
    const src = script.src || '';

    // 检查每个模式
    for (const pattern of rule.patterns) {
      // 在代码内容中查找
      if (code && code.includes(pattern)) {
        matchedPatterns.push({
          pattern,
          location: 'content',
          matchType: 'string',
        });
      }

      // 在外部脚本URL中查找
      if (src && src.includes(pattern)) {
        matchedPatterns.push({
          pattern,
          location: 'src',
          matchType: 'string',
        });
      }
    }

    // 如果有AI分析结果，检查类型匹配
    if (aiAnalysis && aiAnalysis.isTracking) {
      const aiType = aiAnalysis.type;
      const ruleType = rule.type;

      // 类型映射
      const typeMapping = {
        'google_analytics': 'analytics',
        'baidu_tongji': 'analytics',
        'tencent_analytics': 'analytics',
        'cnzz': 'analytics',
        'facebook_pixel': 'social_tracking',
        'user_behavior': 'behavior_tracking',
        'cookie_tracking': 'cookie_tracking',
        'fingerprint': 'fingerprint',
      };

      const mappedType = typeMapping[aiType] || aiType;
      if (mappedType === ruleType || aiType === ruleType) {
        matchedPatterns.push({
          pattern: `AI识别: ${aiAnalysis.vendor || aiType}`,
          location: 'ai_analysis',
          matchType: 'ai',
          confidence: aiAnalysis.confidence,
        });
      }
    }

    return matchedPatterns;
  }

  /**
   * 检查是否在白名单中
   */
  isWhitelisted(script) {
    const code = script.content || '';
    const src = script.src || '';

    for (const whitelistItem of this.whitelist) {
      // 对于特定的白名单项，使用更精确的匹配
      if (whitelistItem === '__next_f' || whitelistItem === 'self.__next_f') {
        // Next.js 特定匹配：必须是完整的标识符
        const nextJsPattern = new RegExp(`\\b${whitelistItem.replace(/\./g, '\\.')}\\b`);
        if (nextJsPattern.test(code) || nextJsPattern.test(src)) {
          return true;
        }
      } else if (whitelistItem === 'jquery') {
        // jQuery 匹配：检查是否是真正的 jQuery 库
        if ((code.includes('jQuery') && code.includes('jquery.com')) || 
            src.includes('jquery.min.js') || 
            src.includes('jquery.js')) {
          return true;
        }
      } else if (whitelistItem === 'bootstrap') {
        // Bootstrap 匹配：检查是否是真正的 Bootstrap 库
        if ((code.includes('Bootstrap') && code.includes('bootstrap')) || 
            src.includes('bootstrap.min.js') || 
            src.includes('bootstrap.js')) {
          return true;
        }
      } else if (whitelistItem === 'popper' || whitelistItem === '@popperjs') {
        // Popper.js 匹配：检查是否是真正的 Popper 库
        if (code.includes('@popperjs/core') || 
            code.includes('Popper={}') ||
            src.includes('popper.min.js') || 
            src.includes('popper.js')) {
          return true;
        }
      } else if (whitelistItem === 'vue' || whitelistItem === 'react' || whitelistItem === 'angular') {
        // 框架匹配：检查 src URL 或明确的框架标识
        const frameworkPattern = new RegExp(`\\b${whitelistItem}\\b`, 'i');
        if (src.match(frameworkPattern) || 
            (code.includes(`@${whitelistItem}`) && code.includes('version'))) {
          return true;
        }
      } else {
        // 其他白名单项使用原来的包含匹配
        if (code.includes(whitelistItem) || src.includes(whitelistItem)) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * 批量匹配脚本
   */
  matchScripts(scripts, aiResults = []) {
    logger.info(`开始匹配 ${scripts.length} 个脚本...`);

    // 创建AI结果映射
    const aiResultMap = new Map();
    aiResults.forEach(result => {
      if (result.script && result.script.id) {
        aiResultMap.set(result.script.id, result.analysis);
      }
    });

    const results = scripts.map(script => {
      const aiAnalysis = aiResultMap.get(script.id);
      const matchResult = this.matchScript(script, aiAnalysis);

      return {
        script,
        aiAnalysis,
        matchResult,
      };
    });

    // 统计结果
    const toRemove = results.filter(r => r.matchResult.shouldRemove);
    const whitelisted = results.filter(r => r.matchResult.reason === 'whitelisted');
    const noMatch = results.filter(r => r.matchResult.reason === 'no_match');

    logger.success(`匹配完成:`);
    logger.info(`  - 需要删除: ${toRemove.length}`);
    logger.info(`  - 白名单: ${whitelisted.length}`);
    logger.info(`  - 无匹配: ${noMatch.length}`);

    return results;
  }

  /**
   * 获取删除列表
   */
  getRemovalList(matchResults) {
    return matchResults
      .filter(r => r.matchResult.shouldRemove)
      .map(r => ({
        script: r.script,
        reason: r.matchResult.matches,
        aiAnalysis: r.aiAnalysis,
      }));
  }

  /**
   * 生成匹配报告
   */
  generateReport(matchResults) {
    const report = {
      timestamp: new Date().toISOString(),
      total: matchResults.length,
      toRemove: 0,
      whitelisted: 0,
      noMatch: 0,
      byType: {},
      details: [],
    };

    matchResults.forEach(result => {
      const { script, matchResult, aiAnalysis } = result;

      if (matchResult.shouldRemove) {
        report.toRemove++;
      } else if (matchResult.reason === 'whitelisted') {
        report.whitelisted++;
      } else if (matchResult.reason === 'no_match') {
        report.noMatch++;
      }

      // 按类型统计
      if (matchResult.matches.length > 0) {
        matchResult.matches.forEach(match => {
          const type = match.type;
          report.byType[type] = (report.byType[type] || 0) + 1;
        });
      }

      // 详细信息
      report.details.push({
        scriptId: script.id,
        scriptType: script.type,
        src: script.src,
        shouldRemove: matchResult.shouldRemove,
        reason: matchResult.reason,
        matches: matchResult.matches,
        aiAnalysis: aiAnalysis ? {
          isTracking: aiAnalysis.isTracking,
          type: aiAnalysis.type,
          confidence: aiAnalysis.confidence,
          vendor: aiAnalysis.vendor,
        } : null,
      });
    });

    return report;
  }
}
