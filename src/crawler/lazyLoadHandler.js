import { Logger } from '../utils/logger.js';

const logger = new Logger('LAZY-LOAD');

/**
 * 懒加载资源处理器
 * 通过滚动、等待和交互触发页面中的懒加载资源
 */
export class LazyLoadHandler {
  constructor(page) {
    this.page = page;
    this.loadedResources = new Set();
  }

  /**
   * 触发所有懒加载资源
   */
  async triggerLazyLoad(options = {}) {
    const {
      scrollTimes = 5,           // 滚动次数
      scrollDelay = 1000,        // 每次滚动后等待时间（毫秒）
      waitForImages = true,      // 是否等待图片加载
      waitForVideos = false,     // 是否等待视频加载（可能很慢）
      hoverElements = true,      // 是否悬停元素触发加载
      clickElements = false,     // 是否点击元素触发加载（谨慎使用）
    } = options;

    logger.info('开始触发懒加载资源...');
    logger.info(`配置: 滚动${scrollTimes}次, 每次等待${scrollDelay}ms`);

    try {
      // 1. 平滑滚动到页面底部（多次）
      await this.smoothScrollToBottom(scrollTimes, scrollDelay);

      // 2. 等待图片加载
      if (waitForImages) {
        await this.waitForImages();
      }

      // 3. 等待视频加载（可选）
      if (waitForVideos) {
        await this.waitForVideos();
      }

      // 4. 悬停元素触发加载
      if (hoverElements) {
        await this.hoverInteractiveElements();
      }

      // 5. 点击可展开元素（可选）
      if (clickElements) {
        await this.clickExpandableElements();
      }

      // 6. 触发 Intersection Observer（如果页面使用）
      await this.triggerIntersectionObserver();

      // 7. 最后再滚动一次确保所有资源加载
      await this.smoothScrollToBottom(2, 500);

      logger.success('懒加载触发完成');
    } catch (error) {
      logger.warn(`懒加载触发出错: ${error.message}`);
    }
  }

  /**
   * 平滑滚动到页面底部
   */
  async smoothScrollToBottom(times = 5, delay = 1000) {
    logger.info(`开始滚动页面 (${times}次)...`);

    for (let i = 0; i < times; i++) {
      try {
        // 获取当前滚动位置和页面高度
        const scrollInfo = await this.page.evaluate(() => {
          const scrollHeight = document.documentElement.scrollHeight;
          const currentScroll = window.scrollY;
          const viewportHeight = window.innerHeight;
          
          return {
            scrollHeight,
            currentScroll,
            viewportHeight,
            isAtBottom: currentScroll + viewportHeight >= scrollHeight - 100
          };
        });

        if (scrollInfo.isAtBottom && i > 0) {
          logger.debug('已到达页面底部');
          break;
        }

        // 计算滚动距离（每次滚动一个视口高度）
        const scrollDistance = scrollInfo.viewportHeight * 0.8;

        // 平滑滚动
        await this.page.evaluate((distance) => {
          window.scrollBy({
            top: distance,
            behavior: 'smooth'
          });
        }, scrollDistance);

        logger.debug(`滚动 ${i + 1}/${times}: ${Math.round(scrollInfo.currentScroll)} -> ${Math.round(scrollInfo.currentScroll + scrollDistance)}`);

        // 等待
        await this.page.waitForTimeout(delay);

        // 等待网络空闲（最多等待2秒）
        try {
          await this.page.waitForLoadState('networkidle', { timeout: 2000 });
        } catch (e) {
          // 超时继续
        }
      } catch (error) {
        logger.warn(`滚动出错: ${error.message}`);
      }
    }

    // 滚动回顶部
    await this.page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    await this.page.waitForTimeout(500);

    logger.success('页面滚动完成');
  }

  /**
   * 等待所有图片加载完成
   */
  async waitForImages(timeout = 10000) {
    logger.info('等待图片加载...');

    try {
      await this.page.evaluate(() => {
        return new Promise((resolve) => {
          const images = Array.from(document.querySelectorAll('img'));
          
          if (images.length === 0) {
            resolve();
            return;
          }

          let loadedCount = 0;
          const totalImages = images.length;

          const checkComplete = () => {
            loadedCount++;
            if (loadedCount >= totalImages) {
              resolve();
            }
          };

          images.forEach(img => {
            if (img.complete) {
              checkComplete();
            } else {
              img.addEventListener('load', checkComplete);
              img.addEventListener('error', checkComplete);
              
              // 强制触发加载（如果有 data-src）
              if (img.dataset.src && !img.src) {
                img.src = img.dataset.src;
              }
              if (img.dataset.lazySrc && !img.src) {
                img.src = img.dataset.lazySrc;
              }
            }
          });

          // 超时保护
          setTimeout(() => resolve(), 8000);
        });
      });

      const imageCount = await this.page.evaluate(() => {
        return document.querySelectorAll('img').length;
      });

      logger.success(`图片加载完成 (${imageCount} 张)`);
    } catch (error) {
      logger.warn(`等待图片加载超时: ${error.message}`);
    }
  }

  /**
   * 等待视频加载
   */
  async waitForVideos(timeout = 5000) {
    logger.info('等待视频元素加载...');

    try {
      const videoCount = await this.page.evaluate(() => {
        const videos = Array.from(document.querySelectorAll('video'));
        
        videos.forEach(video => {
          // 强制触发加载
          if (video.dataset.src && !video.src) {
            video.src = video.dataset.src;
          }
          // 预加载
          video.preload = 'metadata';
        });

        return videos.length;
      });

      if (videoCount > 0) {
        logger.info(`找到 ${videoCount} 个视频元素`);
        await this.page.waitForTimeout(timeout);
      }

      logger.success('视频元素处理完成');
    } catch (error) {
      logger.warn(`视频加载出错: ${error.message}`);
    }
  }

  /**
   * 悬停交互元素触发加载
   */
  async hoverInteractiveElements() {
    logger.info('悬停交互元素...');

    try {
      const hoverCount = await this.page.evaluate(() => {
        const selectors = [
          '[data-hover]',
          '.hover-trigger',
          '.lazy-hover',
          'button',
          'a[href="#"]',
          '.tab',
          '.accordion-header',
        ];

        let count = 0;
        selectors.forEach(selector => {
          const elements = document.querySelectorAll(selector);
          elements.forEach(el => {
            // 触发 mouseenter 事件
            el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
            count++;
          });
        });

        return count;
      });

      if (hoverCount > 0) {
        logger.debug(`触发了 ${hoverCount} 个悬停事件`);
        await this.page.waitForTimeout(1000);
      }

      logger.success('悬停交互完成');
    } catch (error) {
      logger.warn(`悬停交互出错: ${error.message}`);
    }
  }

  /**
   * 点击可展开元素
   */
  async clickExpandableElements() {
    logger.info('点击可展开元素...');

    try {
      const clickedCount = await this.page.evaluate(() => {
        const selectors = [
          '.accordion-header:not(.active)',
          '.tab:not(.active)',
          '[data-toggle="collapse"]',
          '.expand-button',
          '.show-more',
        ];

        let count = 0;
        selectors.forEach(selector => {
          const elements = document.querySelectorAll(selector);
          elements.forEach(el => {
            try {
              el.click();
              count++;
            } catch (e) {
              // 忽略点击错误
            }
          });
        });

        return count;
      });

      if (clickedCount > 0) {
        logger.debug(`点击了 ${clickedCount} 个可展开元素`);
        await this.page.waitForTimeout(2000);
      }

      logger.success('可展开元素处理完成');
    } catch (error) {
      logger.warn(`点击元素出错: ${error.message}`);
    }
  }

  /**
   * 触发 Intersection Observer
   */
  async triggerIntersectionObserver() {
    logger.info('触发 Intersection Observer...');

    try {
      await this.page.evaluate(() => {
        // 查找所有可能使用 Intersection Observer 的元素
        const lazyElements = document.querySelectorAll(
          '[data-src], [data-lazy], [loading="lazy"], .lazy, .lazyload'
        );

        lazyElements.forEach(el => {
          // 强制触发 IntersectionObserver 回调
          // 通过临时滚动元素到视口中
          el.scrollIntoView({ block: 'center', behavior: 'auto' });
          
          // 触发自定义事件
          el.dispatchEvent(new Event('lazyload'));
          el.dispatchEvent(new Event('lazy-load'));
          
          // 如果有 data-src，复制到 src
          if (el.dataset.src) {
            if (el.tagName === 'IMG') {
              el.src = el.dataset.src;
            } else if (el.tagName === 'SOURCE') {
              el.src = el.dataset.src;
            }
          }
        });
      });

      await this.page.waitForTimeout(1000);
      logger.success('Intersection Observer 触发完成');
    } catch (error) {
      logger.warn(`触发 Intersection Observer 出错: ${error.message}`);
    }
  }

  /**
   * 获取页面资源统计
   */
  async getResourceStats() {
    return await this.page.evaluate(() => {
      const stats = {
        images: {
          total: 0,
          loaded: 0,
          lazy: 0,
        },
        videos: {
          total: 0,
          loaded: 0,
        },
        iframes: {
          total: 0,
        },
      };

      // 统计图片
      const images = document.querySelectorAll('img');
      stats.images.total = images.length;
      images.forEach(img => {
        if (img.complete && img.naturalHeight > 0) {
          stats.images.loaded++;
        }
        if (img.loading === 'lazy' || img.dataset.src || img.classList.contains('lazy')) {
          stats.images.lazy++;
        }
      });

      // 统计视频
      const videos = document.querySelectorAll('video');
      stats.videos.total = videos.length;
      videos.forEach(video => {
        if (video.readyState >= 2) {
          stats.videos.loaded++;
        }
      });

      // 统计 iframe
      stats.iframes.total = document.querySelectorAll('iframe').length;

      return stats;
    });
  }

  /**
   * 打印资源统计
   */
  async logResourceStats() {
    const stats = await this.getResourceStats();
    
    logger.info('=== 资源统计 ===');
    logger.info(`图片: ${stats.images.loaded}/${stats.images.total} 已加载 (${stats.images.lazy} 个懒加载)`);
    logger.info(`视频: ${stats.videos.loaded}/${stats.videos.total} 已加载`);
    logger.info(`iframe: ${stats.iframes.total} 个`);
  }
}
