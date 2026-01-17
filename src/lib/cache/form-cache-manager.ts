import { createLogger } from '../logger';

const logger = createLogger('FormCacheManager');

/**
 * 表单字段特征
 */
interface FieldSignature {
  type: string;          // input类型
  tagName: string;       // HTML标签
  labelKeywords: string[];  // Label关键词
  isRequired: boolean;   // 是否必填
  position: number;      // 相对位置
}

/**
 * 缓存的填写映射
 */
interface CachedMapping {
  elementSignature: FieldSignature;  // 字段特征
  kbPath: string;                     // 知识库路径（如 "structuredData.基础信息.姓名"）
  reasoning: string;                  // AI的reasoning
  confidence: number;                 // 置信度
}

/**
 * 表单缓存
 */
interface FormCache {
  fingerprint: string;
  domain: string;
  mappings: CachedMapping[];
  coreFieldCount: number;    // 核心必填字段数量
  totalFieldCount: number;   // 总字段数
  lastUsed: string;
  useCount: number;
  createdAt: string;
}

/**
 * 智能表单缓存管理器
 *
 * 核心策略：
 * 1. 用域名+核心字段特征生成鲁棒指纹
 * 2. 允许80%相似度即可复用缓存
 * 3. 未匹配字段单独请求AI（快速）
 */
export class FormCacheManager {
  /**
   * 提取字段关键词
   */
  private static extractKeywords(text: string): string[] {
    if (!text) return [];

    const keywords: Set<string> = new Set();

    // 关键词映射表（用于语义识别）
    const keywordMap: { [key: string]: string[] } = {
      '姓名': ['姓名', 'name', '名字', '真实姓名', '用户名'],
      '电话': ['电话', 'phone', '手机', 'mobile', '联系方式', '手机号'],
      '邮箱': ['邮箱', 'email', 'e-mail', '电子邮箱', '邮件'],
      '性别': ['性别', 'gender', 'sex'],
      '出生': ['出生', 'birthday', 'birth', '生日'],
      '学校': ['学校', 'university', 'college', '院校', '毕业院校'],
      '专业': ['专业', 'major', '学习方向'],
      '学历': ['学历', 'degree', '学位', '最高学历'],
      '薪资': ['薪资', 'salary', '薪酬', '工资', '期望薪资'],
      '工作': ['工作', 'work', '经历', '经验', 'experience'],
      '项目': ['项目', 'project', '作品'],
    };

    const textLower = text.toLowerCase();

    // 匹配关键词
    for (const [category, synonyms] of Object.entries(keywordMap)) {
      if (synonyms.some(syn => textLower.includes(syn))) {
        keywords.add(category);
      }
    }

    return Array.from(keywords);
  }

  /**
   * 生成字段特征签名
   */
  private static generateFieldSignature(
    field: any,
    position: number
  ): FieldSignature {
    const labelText = [field.label, field.placeholder, field.name]
      .filter(Boolean)
      .join(' ');

    return {
      type: field.type || 'text',
      tagName: field.tagName || 'INPUT',
      labelKeywords: this.extractKeywords(labelText),
      isRequired: field.required || false,
      position
    };
  }

  /**
   * 生成表单指纹（鲁棒版）
   *
   * 策略：只用核心必填字段生成指纹，忽略可选字段
   */
  static generateFingerprint(
    url: string,
    formElements: any[]
  ): string {
    const domain = new URL(url).hostname;

    // 提取核心必填字段
    const coreFields = formElements
      .filter(f => f.required || this.isLikelyCoreField(f))
      .map((f, i) => this.generateFieldSignature(f, i));

    // 生成特征字符串
    const featureStr = coreFields
      .map(f => `${f.tagName}-${f.type}-${f.labelKeywords.sort().join(',')}`)
      .join('|');

    // 简单hash
    const hash = this.simpleHash(featureStr);

    return `${domain}-${coreFields.length}-${hash}`;
  }

  /**
   * 判断是否是核心字段（即使没标记required）
   */
  private static isLikelyCoreField(field: any): boolean {
    const labelText = [field.label, field.placeholder, field.name]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    // 姓名、电话、邮箱等必然是核心字段
    const coreKeywords = ['姓名', 'name', '电话', 'phone', '邮箱', 'email', '学历', 'degree'];
    return coreKeywords.some(kw => labelText.includes(kw));
  }

  /**
   * 简单hash函数
   */
  private static simpleHash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash).toString(36).substring(0, 8);
  }

  /**
   * 保存AI分析结果到缓存
   */
  static async saveAnalysisToCache(
    url: string,
    pageStructure: any,
    fillActions: any[]
  ): Promise<void> {
    const fingerprint = this.generateFingerprint(url, pageStructure.formElements);
    const domain = new URL(url).hostname;

    logger.info('保存表单分析到缓存', { fingerprint, domain, actionsCount: fillActions.length });

    // 构建映射
    const mappings: CachedMapping[] = fillActions
      .filter(action => action.action === 'fill')
      .map(action => {
        const field = pageStructure.formElements.find(
          (el: any) => el.id === action.elementId
        );

        if (!field) {
          logger.warn('找不到对应的字段', { elementId: action.elementId });
          return null;
        }

        const position = pageStructure.formElements.indexOf(field);
        const signature = this.generateFieldSignature(field, position);

        // 从reasoning提取知识库路径
        const kbPath = this.extractKBPath(action.reasoning);

        return {
          elementSignature: signature,
          kbPath,
          reasoning: action.reasoning,
          confidence: action.confidence || 0.9
        };
      })
      .filter(Boolean) as CachedMapping[];

    // 构建缓存对象
    const cache: FormCache = {
      fingerprint,
      domain,
      mappings,
      coreFieldCount: pageStructure.formElements.filter(
        (f: any) => f.required || this.isLikelyCoreField(f)
      ).length,
      totalFieldCount: pageStructure.formElements.length,
      lastUsed: new Date().toISOString(),
      useCount: 1,
      createdAt: new Date().toISOString()
    };

    // 保存到storage
    const result = await chrome.storage.local.get(['formCaches']);
    const formCaches = result.formCaches || {};

    formCaches[fingerprint] = cache;

    await chrome.storage.local.set({ formCaches });

    logger.success(`✅ 表单缓存已保存: ${fingerprint}`);
    logger.info(`   核心字段: ${cache.coreFieldCount}, 总字段: ${cache.totalFieldCount}`);
  }

  /**
   * 从reasoning提取知识库路径
   */
  private static extractKBPath(reasoning: string): string {
    if (!reasoning) return '';

    // 匹配模式："第1个教育条目的学校字段" → "structuredData.教育背景[0].学校"
    const patterns: Array<[RegExp, (match: RegExpMatchArray) => string]> = [
      // 基础信息
      [/姓名/, () => 'structuredData.基础信息.姓名'],
      [/邮箱/, () => 'structuredData.基础信息.邮箱'],
      [/电话|手机/, () => 'structuredData.基础信息.电话'],
      [/性别/, () => 'structuredData.基础信息.性别'],
      [/出生/, () => 'structuredData.基础信息.出生日期'],

      // 教育背景
      [/第(\d+).*教育.*学校/, m => `structuredData.教育背景[${parseInt(m[1]) - 1}].学校`],
      [/第(\d+).*教育.*专业/, m => `structuredData.教育背景[${parseInt(m[1]) - 1}].专业`],
      [/第(\d+).*教育.*学[历位]/, m => `structuredData.教育背景[${parseInt(m[1]) - 1}].学位`],

      // 工作经历
      [/第(\d+).*实习.*公司/, m => `structuredData.工作经历[${parseInt(m[1]) - 1}].公司`],
      [/第(\d+).*实习.*职位/, m => `structuredData.工作经历[${parseInt(m[1]) - 1}].职位`],

      // 常用回答
      [/期望薪资/, () => 'structuredData.常用回答.期望薪资'],
      [/到岗时间/, () => 'structuredData.常用回答.到岗时间'],
    ];

    for (const [pattern, extractor] of patterns) {
      const match = reasoning.match(pattern);
      if (match) {
        return extractor(match);
      }
    }

    logger.warn('无法从reasoning提取知识库路径', { reasoning });
    return '';
  }

  /**
   * 尝试应用缓存（核心方法）
   *
   * 返回：{
   *   matched: 匹配的fillActions,
   *   unmatched: 未匹配的字段,
   *   similarity: 相似度 (0-100)
   * }
   */
  static async tryApplyCache(
    url: string,
    pageStructure: any,
    knowledgeBase: any
  ): Promise<{
    matched: any[];
    unmatched: any[];
    similarity: number;
    cacheHit: boolean;
    fingerprint?: string;
  }> {
    const fingerprint = this.generateFingerprint(url, pageStructure.formElements);

    logger.info('尝试应用缓存', { fingerprint });

    // 查找缓存
    const result = await chrome.storage.local.get(['formCaches']);
    const formCaches = result.formCaches || {};

    const cache: FormCache = formCaches[fingerprint];

    if (!cache) {
      logger.info('❌ 缓存未命中');
      return {
        matched: [],
        unmatched: pageStructure.formElements,
        similarity: 0,
        cacheHit: false
      };
    }

    logger.info('✅ 缓存命中！', {
      domain: cache.domain,
      lastUsed: cache.lastUsed,
      useCount: cache.useCount
    });

    // 匹配字段
    const matched: any[] = [];
    const unmatched: any[] = [];

    for (const field of pageStructure.formElements) {
      const position = pageStructure.formElements.indexOf(field);
      const currentSignature = this.generateFieldSignature(field, position);

      // 查找最相似的缓存映射
      const bestMatch = this.findBestMatch(currentSignature, cache.mappings);

      if (bestMatch && bestMatch.similarity > 0.7) {
        // 匹配成功：从知识库提取值
        const value = this.getValueByPath(knowledgeBase, bestMatch.mapping.kbPath);

        if (value) {
          matched.push({
            action: 'fill',
            elementId: field.id,
            value,
            confidence: bestMatch.mapping.confidence * bestMatch.similarity,
            reasoning: `缓存映射 (${(bestMatch.similarity * 100).toFixed(0)}%相似): ${bestMatch.mapping.reasoning}`
          });
        } else {
          logger.warn('知识库路径无数据', { path: bestMatch.mapping.kbPath });
          unmatched.push(field);
        }
      } else {
        // 未匹配：需要AI分析
        unmatched.push(field);
      }
    }

    const similarity = (matched.length / pageStructure.formElements.length) * 100;

    logger.success(`缓存应用完成`, {
      matched: matched.length,
      unmatched: unmatched.length,
      similarity: similarity.toFixed(1) + '%'
    });

    // 更新使用统计
    cache.useCount++;
    cache.lastUsed = new Date().toISOString();
    formCaches[fingerprint] = cache;
    await chrome.storage.local.set({ formCaches });

    return {
      matched,
      unmatched,
      similarity,
      cacheHit: true,
      fingerprint
    };
  }

  /**
   * 查找最相似的缓存映射
   */
  private static findBestMatch(
    currentSignature: FieldSignature,
    cachedMappings: CachedMapping[]
  ): { mapping: CachedMapping; similarity: number } | null {
    let bestMatch: { mapping: CachedMapping; similarity: number } | null = null;

    for (const mapping of cachedMappings) {
      const sim = this.calculateFieldSimilarity(currentSignature, mapping.elementSignature);

      if (sim > 0.7 && (!bestMatch || sim > bestMatch.similarity)) {
        bestMatch = { mapping, similarity: sim };
      }
    }

    return bestMatch;
  }

  /**
   * 计算两个字段的相似度
   */
  private static calculateFieldSimilarity(
    sig1: FieldSignature,
    sig2: FieldSignature
  ): number {
    let score = 0;

    // 类型必须相同（权重40%）
    if (sig1.type === sig2.type && sig1.tagName === sig2.tagName) {
      score += 0.4;
    } else {
      return 0; // 类型不同，直接返回0
    }

    // Label关键词重叠度（权重40%）
    const keywords1 = new Set(sig1.labelKeywords);
    const keywords2 = new Set(sig2.labelKeywords);
    const intersection = new Set([...keywords1].filter(x => keywords2.has(x)));

    if (keywords1.size > 0 && keywords2.size > 0) {
      const keywordSim = intersection.size / Math.max(keywords1.size, keywords2.size);
      score += 0.4 * keywordSim;
    }

    // 位置接近度（权重20%，允许±5的偏移）
    const positionDiff = Math.abs(sig1.position - sig2.position);
    if (positionDiff <= 5) {
      score += 0.2 * (1 - positionDiff / 5);
    }

    return score;
  }

  /**
   * 从知识库路径获取值
   */
  private static getValueByPath(obj: any, path: string): any {
    if (!path || !obj) return null;

    const parts = path.split('.');
    let current = obj;

    for (const part of parts) {
      // 处理数组索引：教育背景[0]
      const arrayMatch = part.match(/^(.+?)\[(\d+)\]$/);
      if (arrayMatch) {
        const [, key, index] = arrayMatch;
        current = current?.[key];
        if (Array.isArray(current)) {
          current = current[parseInt(index)];
        } else {
          return null;
        }
      } else {
        current = current?.[part];
      }

      if (current === undefined || current === null) {
        return null;
      }
    }

    return current;
  }

  /**
   * 清理过期缓存（保留最近使用的100个）
   */
  static async cleanupOldCaches(): Promise<void> {
    const result = await chrome.storage.local.get(['formCaches']);
    const formCaches = result.formCaches || {};

    const caches = Object.entries(formCaches).map(([fp, cache]) => ({
      fingerprint: fp,
      cache: cache as FormCache
    }));

    if (caches.length <= 100) {
      return; // 不需要清理
    }

    // 按lastUsed排序
    caches.sort((a, b) =>
      new Date(b.cache.lastUsed).getTime() - new Date(a.cache.lastUsed).getTime()
    );

    // 保留前100个
    const toKeep = caches.slice(0, 100);
    const newFormCaches: { [key: string]: FormCache } = {};

    toKeep.forEach(({ fingerprint, cache }) => {
      newFormCaches[fingerprint] = cache;
    });

    await chrome.storage.local.set({ formCaches: newFormCaches });

    logger.info(`清理缓存完成，删除了 ${caches.length - 100} 个旧缓存`);
  }

  /**
   * 获取缓存统计信息
   */
  static async getCacheStats(): Promise<{
    totalCaches: number;
    totalHits: number;
    domains: string[];
  }> {
    const result = await chrome.storage.local.get(['formCaches']);
    const formCaches = result.formCaches || {};

    const caches = Object.values(formCaches) as FormCache[];

    return {
      totalCaches: caches.length,
      totalHits: caches.reduce((sum, c) => sum + c.useCount, 0),
      domains: [...new Set(caches.map(c => c.domain))]
    };
  }
}
