import type { KnowledgeBase, ParsedDocument } from '../../types';
import { STORAGE_KEYS, KNOWLEDGE_BASE_SECTIONS } from '../../config/constants';
import { createLogger } from '../logger';
import { AppError } from '../error-handler';

const logger = createLogger('KnowledgeManager');

/**
 * 知识库管理器
 * 负责知识库的CRUD操作
 */
export class KnowledgeManager {
  private knowledgeBase: KnowledgeBase | null = null;
  private initialized: boolean = false;

  /**
   * 初始化知识库（从storage加载）
   */
  async initialize(): Promise<void> {
    logger.info('初始化知识库管理器...');

    try {
      const result = await chrome.storage.local.get([STORAGE_KEYS.KNOWLEDGE_BASE]);

      if (result[STORAGE_KEYS.KNOWLEDGE_BASE]) {
        this.knowledgeBase = result[STORAGE_KEYS.KNOWLEDGE_BASE];
        this.initialized = true;
        logger.success('知识库加载成功');
      } else {
        logger.warn('知识库不存在，需要初始化');
        this.initialized = false;
      }
    } catch (error: any) {
      logger.error('初始化知识库失败', error);
      throw new AppError('KB_INIT_ERROR', '初始化知识库失败', error);
    }
  }

  /**
   * 检查知识库是否已初始化
   */
  isInitialized(): boolean {
    return this.initialized && this.knowledgeBase !== null;
  }

  /**
   * 获取知识库
   */
  getKnowledgeBase(): KnowledgeBase {
    if (!this.isInitialized()) {
      throw new AppError(
        'KB_NOT_INITIALIZED',
        '知识库未初始化',
        undefined,
        true
      );
    }
    return this.knowledgeBase!;
  }

  /**
   * 设置知识库
   */
  async setKnowledgeBase(
    documents: ParsedDocument[],
    structuredData: any
  ): Promise<void> {
    logger.info('设置知识库...', { documentsCount: documents.length });

    this.knowledgeBase = {
      documents,
      structuredData,
      learningHistory: [],
      learningInsights: [],  // 🆕 初始化insights数组
    };

    await this.save();
    this.initialized = true;

    logger.success('知识库设置成功');
  }

  /**
   * 更新知识库（深度合并）
   */
  async updateKnowledgeBase(updates: Partial<KnowledgeBase['structuredData']>): Promise<void> {
    if (!this.isInitialized()) {
      throw new AppError('KB_NOT_INITIALIZED', '知识库未初始化');
    }

    logger.info('更新知识库...', { updates });

    // 深度合并
    this.knowledgeBase!.structuredData = this.deepMerge(
      this.knowledgeBase!.structuredData,
      updates
    );

    await this.save();
    logger.success('知识库更新成功');
  }

  /**
   * 添加学习历史记录
   */
  async addLearningHistory(record: {
    website: string;
    field: string;
    original: string;
    corrected: string;
    timestamp: string;
  }): Promise<void> {
    if (!this.isInitialized()) {
      throw new AppError('KB_NOT_INITIALIZED', '知识库未初始化');
    }

    logger.info('添加学习历史记录...', record);

    this.knowledgeBase!.learningHistory = this.knowledgeBase!.learningHistory || [];
    this.knowledgeBase!.learningHistory.push(record);

    await this.save();
    logger.success('学习历史记录已添加');
  }

  /**
   * 🆕 添加学习insights
   */
  async addLearningInsights(insights: Array<{
    pattern: string;
    description: string;
    applyTo: string;
    generalize: boolean;
    type?: 'objective' | 'subjective';
  }>): Promise<void> {
    if (!this.isInitialized()) {
      throw new AppError('KB_NOT_INITIALIZED', '知识库未初始化');
    }

    logger.info('添加学习insights...', { count: insights.length });

    this.knowledgeBase!.learningInsights = this.knowledgeBase!.learningInsights || [];

    // 为每个insight添加时间戳
    const timestampedInsights = insights.map(insight => ({
      ...insight,
      timestamp: new Date().toISOString(),
    }));

    this.knowledgeBase!.learningInsights.push(...timestampedInsights);

    await this.save();
    logger.success(`已添加 ${insights.length} 个学习insights`);
  }

  /**
   * 获取知识库概览
   */
  getKnowledgeBasePreview(): any {
    if (!this.isInitialized()) {
      return null;
    }

    const kb = this.knowledgeBase!;

    return {
      documentsCount: kb.documents?.length || 0,
      hasStructuredData: !!kb.structuredData,
      learningHistoryCount: kb.learningHistory?.length || 0,
      sections: {
        基础信息: !!kb.structuredData?.[KNOWLEDGE_BASE_SECTIONS.BASIC_INFO],
        教育背景: kb.structuredData?.[KNOWLEDGE_BASE_SECTIONS.EDUCATION]?.length || 0,
        工作经历: kb.structuredData?.[KNOWLEDGE_BASE_SECTIONS.WORK_EXPERIENCE]?.length || 0,
        项目经验: kb.structuredData?.[KNOWLEDGE_BASE_SECTIONS.PROJECT_EXPERIENCE]?.length || 0,
        技能特长: kb.structuredData?.[KNOWLEDGE_BASE_SECTIONS.SKILLS]?.length || 0,
      },
    };
  }

  /**
   * 保存知识库到 storage
   */
  private async save(): Promise<void> {
    logger.debug('保存知识库到 storage...');

    try {
      await chrome.storage.local.set({
        [STORAGE_KEYS.KNOWLEDGE_BASE]: this.knowledgeBase,
      });
      logger.debug('知识库保存成功');
    } catch (error: any) {
      logger.error('保存知识库失败', error);
      throw new AppError('KB_SAVE_ERROR', '保存知识库失败', error);
    }
  }

  /**
   * 深度合并对象
   */
  private deepMerge(target: any, source: any): any {
    const output = { ...target };

    if (this.isObject(target) && this.isObject(source)) {
      Object.keys(source).forEach(key => {
        if (this.isObject(source[key])) {
          if (!(key in target)) {
            Object.assign(output, { [key]: source[key] });
          } else {
            output[key] = this.deepMerge(target[key], source[key]);
          }
        } else if (Array.isArray(source[key])) {
          // 数组类型：如果source有值，则替换；否则保留target的值
          output[key] = source[key].length > 0 ? source[key] : target[key];
        } else {
          // 普通值：如果source有值（不是null/undefined/空字符串），则替换
          if (source[key] !== null && source[key] !== undefined && source[key] !== '') {
            Object.assign(output, { [key]: source[key] });
          }
        }
      });
    }

    return output;
  }

  /**
   * 判断是否是对象
   */
  private isObject(item: any): boolean {
    return item && typeof item === 'object' && !Array.isArray(item);
  }

  /**
   * 重置知识库
   */
  async reset(): Promise<void> {
    logger.warn('重置知识库...');

    this.knowledgeBase = null;
    this.initialized = false;

    await chrome.storage.local.remove([STORAGE_KEYS.KNOWLEDGE_BASE]);

    logger.success('知识库已重置');
  }
}

/**
 * 创建单例实例
 */
let instance: KnowledgeManager | null = null;

export function getKnowledgeManager(): KnowledgeManager {
  if (!instance) {
    instance = new KnowledgeManager();
  }
  return instance;
}
