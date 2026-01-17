import { PROMPT_CONFIG } from '../../config/constants';
import { createLogger } from '../logger';

const logger = createLogger('PromptChunker');

/**
 * Prompt 分块器
 * 将大型数据分块以适应 API 限制
 */
export class PromptChunker {
  /**
   * 计算字符串的字节大小
   */
  static calculateSize(text: string): number {
    // 使用 Blob 精确计算 UTF-8 字节大小
    return new Blob([text]).size;
  }

  /**
   * 将知识库分块
   */
  static chunkKnowledgeBase(knowledgeBase: any): string[] {
    logger.info('开始分块知识库...');

    const chunks: string[] = [];
    const sections = Object.keys(knowledgeBase);

    let currentChunk = '';
    let currentSize = 0;
    const maxSize = PROMPT_CONFIG.MAX_PROMPT_SIZE - PROMPT_CONFIG.SAFETY_MARGIN;

    for (const section of sections) {
      const sectionData = knowledgeBase[section];

      // 跳过空章节
      if (!sectionData || (Array.isArray(sectionData) && sectionData.length === 0)) {
        continue;
      }

      const sectionStr = `【${section}】\n${JSON.stringify(sectionData, null, 2)}\n\n`;
      const sectionSize = this.calculateSize(sectionStr);

      // 如果单个章节就超过限制，需要进一步拆分
      if (sectionSize > maxSize) {
        // 保存当前chunk
        if (currentChunk) {
          chunks.push(currentChunk);
          currentChunk = '';
          currentSize = 0;
        }

        // 拆分大章节
        const subChunks = this.chunkLargeSection(section, sectionData, maxSize);
        chunks.push(...subChunks);
      } else if (currentSize + sectionSize > maxSize) {
        // 当前chunk放不下，保存并开始新chunk
        chunks.push(currentChunk);
        currentChunk = sectionStr;
        currentSize = sectionSize;
      } else {
        // 添加到当前chunk
        currentChunk += sectionStr;
        currentSize += sectionSize;
      }
    }

    // 保存最后一个chunk
    if (currentChunk) {
      chunks.push(currentChunk);
    }

    logger.success(`知识库分块完成，共 ${chunks.length} 块`, {
      chunkSizes: chunks.map(c => this.calculateSize(c)),
    });

    return chunks;
  }

  /**
   * 拆分大型章节（如工作经历、项目经验）
   */
  private static chunkLargeSection(
    sectionName: string,
    sectionData: any,
    maxSize: number
  ): string[] {
    logger.info(`拆分大型章节：${sectionName}`);

    const chunks: string[] = [];

    // 如果是数组类型（如教育背景、工作经历）
    if (Array.isArray(sectionData)) {
      let currentChunk = `【${sectionName}】\n`;
      let currentSize = this.calculateSize(currentChunk);

      for (let i = 0; i < sectionData.length; i++) {
        const itemStr = JSON.stringify(sectionData[i], null, 2) + '\n';
        const itemSize = this.calculateSize(itemStr);

        if (currentSize + itemSize > maxSize) {
          // 保存当前chunk并开始新chunk
          chunks.push(currentChunk);
          currentChunk = `【${sectionName}（续${chunks.length}）】\n` + itemStr;
          currentSize = this.calculateSize(currentChunk);
        } else {
          currentChunk += itemStr;
          currentSize += itemSize;
        }
      }

      if (currentChunk) {
        chunks.push(currentChunk);
      }
    } else {
      // 对象类型，按key拆分
      const keys = Object.keys(sectionData);
      let currentChunk = `【${sectionName}】\n`;
      let currentSize = this.calculateSize(currentChunk);

      for (const key of keys) {
        const keyValue = `"${key}": ${JSON.stringify(sectionData[key])}\n`;
        const keySize = this.calculateSize(keyValue);

        if (currentSize + keySize > maxSize) {
          chunks.push(currentChunk);
          currentChunk = `【${sectionName}（续${chunks.length}）】\n` + keyValue;
          currentSize = this.calculateSize(currentChunk);
        } else {
          currentChunk += keyValue;
          currentSize += keySize;
        }
      }

      if (currentChunk) {
        chunks.push(currentChunk);
      }
    }

    return chunks;
  }

  /**
   * 将表单字段分块
   */
  static chunkFormElements(formElements: any[]): string[][] {
    logger.info('开始分块表单字段...', { totalFields: formElements.length });

    const chunks: string[][] = [];
    const maxSize = PROMPT_CONFIG.MAX_PROMPT_SIZE - PROMPT_CONFIG.SAFETY_MARGIN;

    let currentChunk: string[] = [];
    let currentSize = 0;

    for (const element of formElements) {
      const elementStr = JSON.stringify(element, null, 2);
      const elementSize = this.calculateSize(elementStr);

      if (currentSize + elementSize > maxSize) {
        // 保存当前chunk并开始新chunk
        chunks.push(currentChunk);
        currentChunk = [elementStr];
        currentSize = elementSize;
      } else {
        currentChunk.push(elementStr);
        currentSize += elementSize;
      }
    }

    // 保存最后一个chunk
    if (currentChunk.length > 0) {
      chunks.push(currentChunk);
    }

    logger.success(`表单字段分块完成，共 ${chunks.length} 块`, {
      chunkSizes: chunks.map(c => c.length),
    });

    return chunks;
  }

  /**
   * 优化表单字段（保留核心字段）
   */
  static optimizeFormElements(
    formElements: any[],
    maxFields: number = PROMPT_CONFIG.MAX_FORM_FIELDS
  ): any[] {
    if (formElements.length <= maxFields) {
      return formElements;
    }

    logger.info(`表单字段过多（${formElements.length}个），优化为 ${maxFields} 个`);

    // 1. 保留必填字段
    const requiredFields = formElements.filter(el => el.required);

    // 2. 保留核心简历字段（根据关键词匹配）
    const essentialFields = formElements.filter(el => {
      const text = (
        el.label +
        el.placeholder +
        el.name +
        el.surroundingText
      ).toLowerCase();

      return PROMPT_CONFIG.ESSENTIAL_KEYWORDS.some(keyword =>
        text.includes(keyword.toLowerCase())
      );
    });

    // 3. 合并并去重
    const combinedFields = [
      ...requiredFields,
      ...essentialFields.filter(
        ef => !requiredFields.some(rf => rf.id === ef.id)
      ),
    ];

    // 4. 如果还不够，按位置添加（上面的字段通常更重要）
    if (combinedFields.length < maxFields) {
      const remainingFields = formElements.filter(
        el => !combinedFields.some(cf => cf.id === el.id)
      );

      // 按 y 坐标排序
      remainingFields.sort((a, b) => a.position.y - b.position.y);

      // 添加剩余字段直到达到maxFields
      combinedFields.push(
        ...remainingFields.slice(0, maxFields - combinedFields.length)
      );
    }

    // 5. 截取到maxFields
    const optimizedFields = combinedFields.slice(0, maxFields);

    logger.success(`字段优化完成，保留 ${optimizedFields.length} 个字段`);

    return optimizedFields;
  }
}
