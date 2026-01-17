import { GeminiService } from '../api/gemini-service';
import { PromptBuilder } from '../prompt/prompt-builder';
import { getKnowledgeManager } from '../knowledge/knowledge-manager';
import { createLogger } from '../logger';
import type { PageStructure } from '../../types';

const logger = createLogger('LearningEngine');

/**
 * 学习引擎
 * 负责从用户修改中学习并更新知识库
 */
export class LearningEngine {
  private geminiService: GeminiService;

  constructor(geminiService: GeminiService) {
    this.geminiService = geminiService;
  }

  /**
   * 从用户修改中学习
   */
  async learnFromCorrections(
    corrections: Array<{
      elementId: string;
      label: string;
      originalValue: string;
      correctedValue: string;
      confidence: number;
      reasoning: string;
    }>
  ): Promise<{
    success: boolean;
    learning?: {
      insights?: Array<{
        pattern: string;
        description: string;
        applyTo: string;
        generalize: boolean;
      }>;
      knowledgeUpdates: any;
      summary: string;
    };
    error?: string;
  }> {
    logger.info('开始从修改中学习...', { correctionsCount: corrections.length });

    try {
      // 获取知识库
      const knowledgeManager = getKnowledgeManager();
      const knowledgeBase = knowledgeManager.getKnowledgeBase();

      // 构建学习消息
      const messages = PromptBuilder.buildLearningMessages(
        knowledgeBase.structuredData,
        corrections
      );

      // 调用 AI 分析
      logger.info('请求 AI 分析用户修改...');
      const response = await this.geminiService.sendMessage(messages);

      logger.debug('AI 响应', { response: response.substring(0, 500) });

      // 解析响应
      const learning = this.parseLearningResponse(response);

      // 更新知识库
      if (learning.knowledgeUpdates && Object.keys(learning.knowledgeUpdates).length > 0) {
        logger.info('更新知识库...', learning.knowledgeUpdates);
        await knowledgeManager.updateKnowledgeBase(learning.knowledgeUpdates);
      }

      // 🆕 保存学习insights
      if (learning.insights && learning.insights.length > 0) {
        logger.info('保存学习insights...', { count: learning.insights.length });
        await knowledgeManager.addLearningInsights(learning.insights);
      }

      // 记录学习历史
      const currentUrl = await this.getCurrentUrl();
      for (const correction of corrections) {
        await knowledgeManager.addLearningHistory({
          website: currentUrl,
          field: correction.label || correction.elementId,
          original: correction.originalValue,
          corrected: correction.correctedValue,
          timestamp: new Date().toISOString(),
        });
      }

      logger.success('学习完成', { summary: learning.summary });

      return {
        success: true,
        learning,
      };
    } catch (error: any) {
      logger.error('学习失败', error);
      return {
        success: false,
        error: error.message || String(error),
      };
    }
  }

  /**
   * 从页面表单直接学习（无修改记录时）
   * Enhancement: 智能数据发现 + 自由结构添加 + 客观/主观分类
   */
  async learnFromPage(
    pageStructure: PageStructure
  ): Promise<{
    success: boolean;
    learning?: {
      summary: string;
    };
    error?: string;
  }> {
    logger.info('开始从页面表单学习（增强版）...');

    try {
      // 获取知识库
      const knowledgeManager = getKnowledgeManager();
      const knowledgeBase = knowledgeManager.getKnowledgeBase();

      // 提取页面中已填写的字段作为学习材料
      const filledFields = (pageStructure.formElements || [])
        .filter(el => el.value && el.value.trim() !== '')
        .map(el => ({
          label: el.label || el.placeholder || el.name,
          value: el.value,
          context: el.surroundingText,
          tagName: el.tagName,
          type: el.type,
        }));

      if (filledFields.length === 0) {
        logger.warn('页面中没有已填写的字段');
        return {
          success: true,
          learning: {
            summary: '页面中没有可学习的内容',
          },
        };
      }

      // 🔍 Enhancement 1: 智能数据差距分析
      const dataGaps = this.analyzeDataGaps(knowledgeBase.structuredData, filledFields);
      logger.info('数据差距分析完成', {
        newFieldsCount: dataGaps.newFields.length,
        missingEntriesCount: dataGaps.missingEntries.length
      });

      // 构建增强的学习消息（包含三大增强）
      const messages = [
        {
          role: 'user' as const,
          content: this.buildEnhancedLearningPrompt(knowledgeBase.structuredData, filledFields, dataGaps),
        },
      ];

      // 调用 AI
      const response = await this.geminiService.sendMessage(messages);

      // 解析响应
      const learning = this.parseLearningResponse(response);

      // 更新知识库
      if (learning.knowledgeUpdates && Object.keys(learning.knowledgeUpdates).length > 0) {
        logger.info('应用知识库更新（支持自由结构扩展）', {
          updateKeys: Object.keys(learning.knowledgeUpdates)
        });
        await knowledgeManager.updateKnowledgeBase(learning.knowledgeUpdates);
      }

      // 🆕 保存学习insights
      if (learning.insights && learning.insights.length > 0) {
        logger.info('保存学习insights...', { count: learning.insights.length });
        await knowledgeManager.addLearningInsights(learning.insights);
      }

      logger.success('页面学习完成（增强版）', { summary: learning.summary });

      return {
        success: true,
        learning: {
          summary: learning.summary || '已智能提取页面信息并更新知识库',
        },
      };
    } catch (error: any) {
      logger.error('页面学习失败', error);
      return {
        success: false,
        error: error.message || String(error),
      };
    }
  }

  /**
   * 🔍 Enhancement 1: 分析数据差距（识别未知信息）
   */
  private analyzeDataGaps(knowledgeBase: any, filledFields: any[]): {
    newFields: string[];
    missingEntries: Array<{ section: string; reason: string }>;
    unknownObjectiveData: any[];
  } {
    const gaps = {
      newFields: [] as string[],
      missingEntries: [] as Array<{ section: string; reason: string }>,
      unknownObjectiveData: [] as any[],
    };

    // 识别新字段（表单有，知识库没有）
    const kbFieldNames = this.extractAllFieldNames(knowledgeBase);

    filledFields.forEach(field => {
      const fieldKey = this.normalizeFieldName(field.label);

      // 如果这个字段不在知识库的任何地方
      if (!kbFieldNames.has(fieldKey)) {
        gaps.newFields.push(field.label);

        // 判断是否为客观数据（日期、数字、专有名词等）
        if (this.isObjectiveData(field.value)) {
          gaps.unknownObjectiveData.push({
            field: field.label,
            value: field.value,
            context: field.context,
          });
        }
      }
    });

    // 识别可能缺失的数组条目（如第3条教育、第4条实习）
    const educationCount = this.countEntries(filledFields, ['学校', '院校', '毕业', '专业', '学历']);
    const workCount = this.countEntries(filledFields, ['公司', '单位', '职位', '实习']);
    const projectCount = this.countEntries(filledFields, ['项目', '角色', '职责']);

    const kbEducationCount = knowledgeBase.教育背景?.length || 0;
    const kbWorkCount = knowledgeBase.工作经历?.length || 0;
    const kbProjectCount = knowledgeBase.项目经验?.length || 0;

    if (educationCount > kbEducationCount) {
      gaps.missingEntries.push({
        section: '教育背景',
        reason: `表单有${educationCount}条教育，知识库只有${kbEducationCount}条`,
      });
    }

    if (workCount > kbWorkCount) {
      gaps.missingEntries.push({
        section: '工作经历',
        reason: `表单有${workCount}条工作/实习，知识库只有${kbWorkCount}条`,
      });
    }

    if (projectCount > kbProjectCount) {
      gaps.missingEntries.push({
        section: '项目经验',
        reason: `表单有${projectCount}条项目，知识库只有${kbProjectCount}条`,
      });
    }

    return gaps;
  }

  /**
   * 提取知识库中所有字段名（用于比对）
   */
  private extractAllFieldNames(obj: any, prefix = ''): Set<string> {
    const names = new Set<string>();

    if (!obj || typeof obj !== 'object') {
      return names;
    }

    for (const key in obj) {
      const normalizedKey = this.normalizeFieldName(key);
      names.add(normalizedKey);

      if (typeof obj[key] === 'object' && obj[key] !== null) {
        // 递归提取嵌套字段
        const nestedNames = this.extractAllFieldNames(obj[key], prefix + key + '.');
        nestedNames.forEach(name => names.add(name));
      }
    }

    return names;
  }

  /**
   * 标准化字段名（用于模糊匹配）
   */
  private normalizeFieldName(name: string): string {
    if (!name) return '';
    return name
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[_-]/g, '')
      .replace(/时间|日期/g, '');
  }

  /**
   * 判断是否为客观数据
   */
  private isObjectiveData(value: string): boolean {
    if (!value) return false;

    // 日期格式
    if (/^\d{4}[-/]\d{1,2}([-/]\d{1,2})?$/.test(value)) return true;

    // 纯数字（GPA、分数等）
    if (/^\d+(\.\d+)?$/.test(value)) return true;

    // 专有名词特征（包含"大学"、"公司"、"学院"等）
    if (/(大学|学院|公司|集团|有限|股份|研究所|实验室|中心)/.test(value)) return true;

    // 奖项、证书
    if (/(奖|证书|认证|资格|荣誉|称号)/.test(value)) return true;

    // 默认较短的内容（<20字）可能是客观事实
    if (value.length < 20 && !/(我|您|他|她|觉得|认为|希望)/.test(value)) return true;

    return false;
  }

  /**
   * 统计特定类型的条目数量
   */
  private countEntries(fields: any[], keywords: string[]): number {
    const matches = new Set<number>();

    fields.forEach((field, index) => {
      const text = (field.label + ' ' + field.context).toLowerCase();
      if (keywords.some(kw => text.includes(kw))) {
        // 粗略估计：相似字段每3-5个算一个条目
        const entryIndex = Math.floor(index / 4);
        matches.add(entryIndex);
      }
    });

    return matches.size;
  }

  /**
   * 🎯 Enhancement 2 & 3: 构建增强的学习Prompt
   */
  private buildEnhancedLearningPrompt(
    knowledgeBase: any,
    filledFields: any[],
    dataGaps: any
  ): string {
    return `你是一个智能简历信息提取助手，具备以下增强能力：

## 🎯 核心任务

**从用户填写的表单中提取信息并更新知识库，重点关注：**

1. ⭐ **优先级1：提取未知的客观信息**（事实性数据）
2. 📝 **优先级2：补全缺失的数组条目**（新的教育/工作/项目）
3. 🆕 **优先级3：发现新的信息类型**（知识库中不存在的字段/章节）
4. 🎨 **优先级4：学习主观习惯**（用词偏好、格式风格）

## 📊 当前知识库

${JSON.stringify(knowledgeBase, null, 2)}

## 📝 表单中填写的内容

${JSON.stringify(filledFields, null, 2)}

## 🔍 数据差距分析

**新字段（知识库中不存在）：**
${dataGaps.newFields.length > 0 ? JSON.stringify(dataGaps.newFields, null, 2) : '无'}

**未知的客观数据：**
${dataGaps.unknownObjectiveData.length > 0 ? JSON.stringify(dataGaps.unknownObjectiveData, null, 2) : '无'}

**可能缺失的条目：**
${dataGaps.missingEntries.length > 0 ? JSON.stringify(dataGaps.missingEntries, null, 2) : '无'}

## ✅ 提取规则

### 1️⃣ 客观数据（立即提取）
识别并提取以下客观事实：
- **时间/日期**：准确的年月日
- **专有名词**：学校、公司、奖项、证书名称
- **数字数据**：GPA、分数、排名
- **职位/头衔**：具体职位名称
- **技能/工具**：具体技术、软件名称

### 2️⃣ 数组条目补全
如果表单有更多条目（如第3条教育），**自动追加到数组**：
- 教育背景：追加新的教育经历
- 工作经历：追加新的工作/实习
- 项目经验：追加新的项目
- 获奖经历：追加新的奖项
- 技能特长：追加新的技能

### 3️⃣ 新字段/章节创建
如果发现知识库中没有的信息类型，**自由创建新结构**：
- 例如：表单有"志愿服务"→ 创建 \`志愿服务\` 数组
- 例如：表单有"语言能力"→ 创建或扩展 \`外语能力\`
- 例如：表单有"研究成果"→ 创建 \`研究成果\` 数组

**⚠️ 重要：不要被现有结构限制，可以自由添加任何有价值的字段！**

### 4️⃣ 主观习惯（记录但不强制）
识别用户的填写风格：
- 自我介绍的语气
- 描述的详细程度
- 术语的使用偏好

## 📤 返回格式

返回有效的JSON（必须以\`\`\`json开头）：

\`\`\`json
{
  "knowledgeUpdates": {
    // 支持以下所有操作：
    // 1. 更新现有字段
    "基础信息": {
      "新字段": "新值"
    },

    // 2. 追加数组条目（使用完整数组）
    "教育背景": [
      // ...现有条目（从当前知识库复制）
      // 新条目（从表单提取）
      {
        "学校": "新学校",
        "专业": "新专业",
        "开始时间": "2020-09",
        "结束时间": "2024-06"
      }
    ],

    // 3. 创建全新的顶级字段/数组
    "志愿服务": [
      {
        "组织": "红十字会",
        "角色": "志愿者",
        "时间": "2023-01"
      }
    ],

    // 4. 记录学习到的主观习惯（可选）
    "填写习惯": {
      "自我介绍风格": "简洁专业型",
      "描述详细度": "中等"
    }
  },
  "extractedInfo": {
    "objectiveData": ["提取的客观事实列表"],
    "newEntries": ["新增的数组条目说明"],
    "newFields": ["创建的新字段列表"]
  },
  "summary": "简短总结提取了什么信息、补充了什么条目、创建了什么新字段"
}
\`\`\`

## ⚠️ 关键原则

1. **优先提取客观数据** - 事实性信息最重要
2. **自由扩展结构** - 不要受现有schema限制
3. **完整保留原有数据** - 更新时要包含所有现有条目
4. **智能判断** - 区分事实和观点

**只返回JSON，不要有任何额外文字。**`;
  }

  /**
   * 解析学习响应
   */
  private parseLearningResponse(response: string): {
    insights?: any[];
    knowledgeUpdates: any;
    summary: string;
  } {
    try {
      // 尝试提取 JSON（可能被包裹在代码块中）
      const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
      const jsonStr = jsonMatch ? jsonMatch[1] : response;

      const parsed = JSON.parse(jsonStr);

      return {
        insights: parsed.insights,
        knowledgeUpdates: parsed.knowledgeUpdates || {},
        summary: parsed.summary || '学习完成',
      };
    } catch (error) {
      logger.warn('解析学习响应失败，使用默认值', { error, response: response.substring(0, 200) });
      return {
        knowledgeUpdates: {},
        summary: '学习完成（响应解析失败）',
      };
    }
  }

  /**
   * 获取当前页面 URL
   */
  private async getCurrentUrl(): Promise<string> {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return tabs[0]?.url || 'unknown';
    } catch (error) {
      return 'unknown';
    }
  }
}
