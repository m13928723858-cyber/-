/**
 * 按钮识别模式配置文件
 * 
 * 针对不同网站，可以在这里添加自定义的按钮识别规则
 * 支持按域名、按钮文本、CSS类名等多种方式配置
 */

export const SITE_SPECIFIC_PATTERNS = {
  // 示例：针对特定域名的配置
  'buyautotrend.com': {
    patterns: [
      {
        name: 'AutoTrend Order Button',
        pattern: /(<a\s+[^>]*class="[^"]*orderNwbtn[^"]*"[^>]*?)(?:style="cursor:\s*pointer;"|href="[^"]*")([^>]*>)/gi,
        replace: (match, before, after, targetUrl) => `${before}href="${targetUrl}"${after}`
      }
    ]
  },
  
  // 可以继续添加其他网站的配置
  'example.com': {
    patterns: [
      {
        name: 'Example Buy Button',
        pattern: /(<button\s+[^>]*class="[^"]*buy-button[^"]*"[^>]*?)onclick="[^"]*"([^>]*>)/gi,
        replace: (match, before, after, targetUrl) => `${before}onclick="window.location.href='${targetUrl}'"${after}`
      }
    ]
  }
};

/**
 * 通用按钮文本关键词（支持中英文）
 * 可以根据需要添加更多语言
 */
export const BUTTON_TEXT_KEYWORDS = {
  // 英文
  en: [
    'Order Now',
    'Buy Now',
    'Purchase Now',
    'Add to Cart',
    'Get Now',
    'Shop Now',
    'Checkout',
    'Buy',
    'Order',
    'Get Started',
    'Get Yours',
    'Claim Now',
    'Get Offer'
  ],
  
  // 中文
  zh: [
    '立即购买',
    '立即下单',
    '加入购物车',
    '马上购买',
    '立即抢购',
    '去购买',
    '去下单',
    '购买',
    '下单',
    '结算'
  ],
  
  // 可以添加其他语言
  // es: ['Comprar Ahora', 'Añadir al Carrito'],
  // fr: ['Acheter Maintenant', 'Ajouter au Panier'],
};

/**
 * 通用 CSS 类名关键词
 */
export const BUTTON_CLASS_KEYWORDS = [
  'buy-now',
  'buy-btn',
  'order-now',
  'order-btn',
  'orderNwbtn',
  'add-to-cart',
  'cart-btn',
  'purchase-btn',
  'checkout-btn',
  'shop-now',
  'get-now',
  'cta-button',
  'action-button',
  'primary-cta'
];

/**
 * 根据域名获取特定的匹配模式
 * @param {string} domain - 域名
 * @returns {Array} 匹配模式数组
 */
export function getPatternsForDomain(domain) {
  // 移除 www. 前缀
  const cleanDomain = domain.replace(/^www\./, '');
  
  return SITE_SPECIFIC_PATTERNS[cleanDomain]?.patterns || [];
}

/**
 * 生成基于文本关键词的动态模式
 * @param {Array<string>} keywords - 关键词数组
 * @returns {Object} 匹配模式对象
 */
export function generateTextPattern(keywords) {
  const keywordPattern = keywords.join('|').replace(/\s+/g, '\\s+');
  
  return {
    name: 'dynamic text pattern',
    pattern: new RegExp(
      `(<a\\s+[^>]*?)(?:href="[^"]*"|onclick="[^"]*")([^>]*>)\\s*(${keywordPattern})`,
      'gi'
    ),
    replace: (match, before, after, text, targetUrl) => `${before}href="${targetUrl}"${after}${text}`
  };
}

/**
 * 生成基于 CSS 类名的动态模式
 * @param {Array<string>} classNames - CSS 类名数组
 * @returns {Object} 匹配模式对象
 */
export function generateClassPattern(classNames) {
  const classPattern = classNames.join('|');
  
  return {
    name: 'dynamic class pattern',
    pattern: new RegExp(
      `(<(?:a|button)\\s+[^>]*class="[^"]*(${classPattern})[^"]*"[^>]*?)(?:href="[^"]*"|onclick="[^"]*")([^>]*>)`,
      'gi'
    ),
    replace: (match, before, className, after, targetUrl) => `${before}href="${targetUrl}"${after}`
  };
}

/**
 * 获取所有语言的按钮文本关键词
 * @returns {Array<string>} 所有关键词
 */
export function getAllTextKeywords() {
  return Object.values(BUTTON_TEXT_KEYWORDS).flat();
}
