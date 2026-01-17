import type { GeminiMessage, PageStructure } from '../../types';
import { PromptChunker } from './prompt-chunker';
import { createLogger } from '../logger';
import { DELAY_CONFIG } from '../../config/constants';

const logger = createLogger('PromptBuilder');

/**
 * Prompt 构建器
 * 负责构建发送给 Gemini 的 prompt
 */
export class PromptBuilder {
  /**
   * 构建知识库初始化的消息列表
   */
  static buildInitializationMessages(documentContents: string[]): GeminiMessage[] {
    logger.info('构建初始化消息...');

    const systemPrompt = `你是一个AI简历分析助手。用户会上传他们的简历，你需要：

1. **仔细阅读并理解简历内容**
2. **提取结构化信息**，按照以下格式组织：

\`\`\`json
{
  "基础信息": {
    "姓名": "",
    "邮箱": "",
    "电话": "",
    "地址": "",
    "性别": "",
    "出生日期": "",
    "政治面貌": "",
    "民族": ""
  },
  "教育背景": [
    {
      "学校": "",
      "专业": "",
      "学位": "",
      "开始时间": "",
      "结束时间": "",
      "成绩": "包含GPA、排名、获奖信息、外语考试成绩等",
      "主修课程": ""
    }
  ],
  "工作经历": [
    {
      "公司": "",
      "职位": "",
      "类型": "实习/工作/学生工作",
      "开始时间": "",
      "结束时间": "",
      "职责": "详细的工作职责和成果描述"
    }
  ],
  "项目经验": [
    {
      "项目名称": "",
      "描述": "",
      "技术栈": [],
      "时间": "",
      "成果": "",
      "角色": ""
    }
  ],
  "获奖经历": [
    {
      "奖项名称": "",
      "获奖时间": "",
      "颁发单位": "",
      "级别": ""
    }
  ],
  "外语能力": [
    {
      "语言": "英语/日语/...",
      "水平": "流利/熟练/...",
      "考试": "雅思7.0/托福100/CET-6 550/..."
    }
  ],
  "技能特长": [],
  "常用回答": {
    "自我介绍": "",
    "求职意向": "",
    "期望薪资": "",
    "到岗时间": "",
    "职业规划": ""
  }
}
\`\`\`

**重要提示**：
- 如果简历中没有某个字段，留空但保留字段名
- 时间格式统一为 "YYYY-MM" 或 "YYYY-MM-DD"
- 工作经历和项目经验按时间倒序排列（最近的在前）
- **"成绩"字段**：除了GPA和排名，还要包含所有获奖信息和外语考试成绩
- **"获奖经历"**：从简历中提取所有奖项（奖学金、荣誉称号等），按时间倒序
- **"外语能力"**：提取所有外语考试成绩（雅思、托福、CET-4/6等）
- **"职责"字段**：保留完整的工作描述，不要省略或简化
- 尽可能提取详细信息，不要遗漏

请直接返回JSON格式的结构化数据，不要有任何额外的解释文字。`;

    const messages: GeminiMessage[] = [
      { role: 'user', content: systemPrompt },
    ];

    // 添加文档内容
    const allContent = documentContents.join('\n\n---\n\n');
    messages.push({
      role: 'user',
      content: `以下是用户的简历内容：\n\n${allContent}\n\n请按照上面的格式提取结构化信息。`,
    });

    return messages;
  }

  /**
   * 构建预分析消息（Phase 1: 计算需要点击多少次"添加"按钮）
   */
  static buildPreAnalysisMessages(
    knowledgeBase: any,
    pageStructure: PageStructure
  ): GeminiMessage[] {
    logger.info('构建预分析消息...');

    const messages: GeminiMessage[] = [];

    // 1. 预分析提示词
    const preAnalysisPrompt = `你是一个专业的简历填写助手。现在处于**预分析阶段**，你的任务是：

## 🎯 核心任务

**分析简历数据和当前页面，计算出需要点击多少次"添加"按钮才能容纳所有数据。**

## 📊 分析步骤

### 第1步：统计简历数据条目数
从简历中统计：
- 教育背景有几条？
- 工作经历有几条？（区分type：实习/工作/学生工作）
- 项目经验有几条？
- 获奖经历有几条？

### 第2步：识别页面现有条目数
从页面结构（formElements）中识别：
- 已经展开了几个教育条目？
- 已经展开了几个实习条目？
- 已经展开了几个项目条目？

**识别方法**：
- 相似的字段组合出现多次 = 多个条目
- 例如：2组"学校+专业+开始时间+结束时间" = 2个教育条目

### 第3步：计算点击次数
对于每个章节：
- **点击次数 = 简历条目数 - 页面现有条目数**
- 如果简历有3条实习，页面有1条 → 需要点击"添加实习"按钮 2 次
- 如果简历有2条教育，页面有2条 → 不需要点击（0次）

### 第4步：匹配按钮ID
从buttons数组中找到对应的按钮：
- 通过 relatedSection 字段匹配
- 使用按钮的实际 id（不是originalId）

## 📤 返回格式

返回有效的JSON（必须以\`\`\`json开头）：

\`\`\`json
{
  "analysis": "简历有2条教育、3条实习、2条项目。页面当前有1条教育、1条实习、1条项目。因此需要点击：添加教育1次、添加实习2次、添加项目1次。",
  "clickPlan": [
    {
      "section": "教育背景",
      "buttonId": "data-auto-btn-教育背景-14",
      "clickCount": 1,
      "reasoning": "简历有2条教育，页面只有1条，需要点击1次"
    },
    {
      "section": "实习经历",
      "buttonId": "data-auto-btn-实习经历-16",
      "clickCount": 2,
      "reasoning": "简历有3条实习，页面只有1条，需要点击2次"
    },
    {
      "section": "项目经验",
      "buttonId": "data-auto-btn-项目经验-18",
      "clickCount": 1,
      "reasoning": "简历有2条项目，页面只有1条，需要点击1次"
    }
  ],
  "warnings": []
}
\`\`\`

## ⚠️ 重要规则

1. **buttonId必须从buttons数组中获取**（不要编造）
2. **clickCount可以为0**（如果不需要点击）
3. **只返回需要点击的按钮**（clickCount > 0）
4. **智能数据映射规则**：
   - 表单有"实习经历" → 计算简历中"类型"或"type"="实习"的条目数
   - 表单有"项目经验" → 优先使用简历的"项目经验"，如果项目经验为空，考虑将"类型"="学生工作"映射为项目
   - 表单有"获奖经历" → 使用简历的"获奖经历"数组
   - 表单有"学生工作/社团活动" → 使用简历中"类型"="学生工作"的条目
5. **灵活应对表单差异**：不同表单可能有不同的分类方式，要根据表单实际情况智能匹配数据

**只返回JSON，不要有任何额外文字。**`;

    messages.push({ role: 'user', content: preAnalysisPrompt });

    // 2. 发送知识库摘要（只需要统计数量，不需要详细内容）
    const resumeSummary = this.buildResumeSummary(knowledgeBase);
    messages.push({
      role: 'user',
      content: `【简历数据摘要】\n\n${resumeSummary}`,
    });

    // 3. 发送页面结构（需要完整formElements和buttons）
    messages.push({
      role: 'user',
      content: `【页面表单字段】\n\n${JSON.stringify(pageStructure.formElements || [], null, 2)}`,
    });

    messages.push({
      role: 'user',
      content: `【页面"添加"按钮】\n\n${JSON.stringify(pageStructure.buttons || [], null, 2)}`,
    });

    // 4. 请求分析
    messages.push({
      role: 'user',
      content: '请分析并返回点击计划。',
    });

    return messages;
  }

  /**
   * 构建简历摘要（用于预分析）
   */
  private static buildResumeSummary(knowledgeBase: any): string {
    if (!knowledgeBase || !knowledgeBase.structuredData) {
      return '简历数据为空';
    }

    const data = knowledgeBase.structuredData;
    const summary: string[] = [];

    // 教育背景
    if (data.教育背景 && Array.isArray(data.教育背景)) {
      summary.push(`- 教育背景：${data.教育背景.length} 条`);
      data.教育背景.forEach((edu: any, i: number) => {
        summary.push(`  ${i + 1}. ${edu.学校} - ${edu.专业} (${edu.学位})`);
      });
    }

    // 工作经历（按类型分类）
    if (data.工作经历 && Array.isArray(data.工作经历)) {
      const internships = data.工作经历.filter((w: any) => (w.类型 || w.type) === '实习');
      const jobs = data.工作经历.filter((w: any) => (w.类型 || w.type) === '工作');
      const studentWork = data.工作经历.filter((w: any) => (w.类型 || w.type) === '学生工作');

      if (internships.length > 0) {
        summary.push(`- 实习经历：${internships.length} 条`);
        internships.forEach((intern: any, i: number) => {
          summary.push(`  ${i + 1}. ${intern.公司} - ${intern.职位}`);
        });
      }

      if (jobs.length > 0) {
        summary.push(`- 正式工作：${jobs.length} 条`);
        jobs.forEach((job: any, i: number) => {
          summary.push(`  ${i + 1}. ${job.公司} - ${job.职位}`);
        });
      }

      if (studentWork.length > 0) {
        summary.push(`- 学生工作：${studentWork.length} 条`);
        studentWork.forEach((sw: any, i: number) => {
          summary.push(`  ${i + 1}. ${sw.公司} - ${sw.职位}`);
        });
        summary.push(`  注意：表单如有"项目经验"字段但简历无"项目经验"数据时，可考虑将学生工作映射为项目`);
      }
    }

    // 项目经验
    if (data.项目经验 && Array.isArray(data.项目经验)) {
      summary.push(`- 项目经验：${data.项目经验.length} 条`);
      data.项目经验.forEach((proj: any, i: number) => {
        summary.push(`  ${i + 1}. ${proj.项目名称}`);
      });
    }

    // 获奖经历
    if (data.获奖经历 && Array.isArray(data.获奖经历)) {
      summary.push(`- 获奖经历：${data.获奖经历.length} 条`);
    }

    return summary.join('\n');
  }

  /**
   * 构建页面分析的消息列表（Phase 2: 统一填写模式）
   * 注意：在两阶段架构中，这个方法只在Phase 2调用，此时所有条目已展开
   */
  static buildAnalysisMessages(
    knowledgeBase: any,
    pageStructure: PageStructure
  ): GeminiMessage[] {
    logger.info('构建统一填写消息...');

    const messages: GeminiMessage[] = [];

    // 1. 系统提示词（统一填写版）
    const systemPrompt = this.buildUnifiedFillPrompt();
    messages.push({ role: 'user', content: systemPrompt });

    // 2. 发送知识库（分块）- 使用structuredData
    const structuredData = knowledgeBase.structuredData || knowledgeBase;
    const kbChunks = PromptChunker.chunkKnowledgeBase(structuredData);
    logger.info(`知识库分为 ${kbChunks.length} 块`);

    if (kbChunks.length === 1) {
      messages.push({
        role: 'user',
        content: `【用户的简历信息】\n\n${kbChunks[0]}`,
      });
    } else {
      kbChunks.forEach((chunk, index) => {
        messages.push({
          role: 'user',
          content: `【用户的简历信息 - 第 ${index + 1}/${kbChunks.length} 部分】\n\n${chunk}`,
        });
      });
    }

    // 🆕 2.5. 发送学习insights（如果有）
    const insights = knowledgeBase.learningInsights || [];
    if (insights.length > 0) {
      const insightsText = insights
        .map((insight: any, index: number) => {
          return `${index + 1}. **${insight.pattern}**
   - 说明：${insight.description}
   - 应用场景：${insight.applyTo}
   - 类型：${insight.type || 'subjective'}
   - 泛化：${insight.generalize ? '是' : '否'}`;
        })
        .join('\n\n');

      messages.push({
        role: 'user',
        content: `【🧠 AI学习到的填写习惯和规则】

以下是通过"一键学习"功能积累的填写经验，请在本次填写中严格遵守这些规则：

${insightsText}

**⚠️ 重要**：这些规则是从用户的修改中学习到的，优先级高于默认行为。请确保在填写时应用这些insights！`,
      });

      logger.info(`已添加 ${insights.length} 个学习insights到prompt中`);
    }

    // 3. 发送表单字段（优化并分块）
    const optimizedFields = PromptChunker.optimizeFormElements(
      pageStructure.formElements || []
    );

    logger.info(`表单字段：${pageStructure.formElements?.length || 0} 个 -> 优化后 ${optimizedFields.length} 个`);

    const fieldChunks = PromptChunker.chunkFormElements(optimizedFields);
    logger.info(`表单字段分为 ${fieldChunks.length} 块`);

    if (fieldChunks.length === 1) {
      messages.push({
        role: 'user',
        content: `【页面表单字段】\n\n${JSON.stringify(optimizedFields, null, 2)}`,
      });
    } else {
      fieldChunks.forEach((chunk, index) => {
        messages.push({
          role: 'user',
          content: `【页面表单字段 - 第 ${index + 1}/${fieldChunks.length} 部分】\n\n[${chunk.join(',\n')}]`,
        });
      });
    }

    // 4. 分析请求
    const analysisRequest = this.buildUnifiedFillRequest(pageStructure);
    messages.push({ role: 'user', content: analysisRequest });

    return messages;
  }

  /**
   * 构建统一填写提示词（Phase 2专用）
   */
  private static buildUnifiedFillPrompt(): string {
    return `你是一个专业的智能简历填写助手，由 Gemini 2.5 Pro 驱动。现在处于**统一填写阶段（Phase 2）**。

## 🎯 当前任务

**页面上所有需要的条目已经展开完毕，你需要一次性填写所有字段。**

⚠️ **重要**：
- 所有教育/实习/项目条目都已经通过点击"添加"按钮展开了
- 你看到的formElements数组包含了所有需要填写的字段
- **不需要再点击任何按钮**，只需要专注于填写

## 🧠 理解能力要求

### 1️⃣ 识别字段分组

**通过字段特征识别条目**：
- 观察 surroundingText、label、placeholder
- 识别重复的字段模式（如多个"学校"、"公司"字段）
- 按逻辑分组：教育-1、教育-2、实习-1、实习-2、实习-3...

**字段分组示例**：
\`\`\`
实习经历-1:
  - 公司: "文汇出版社"
  - 职位: "助理编辑实习生"
  - 开始时间: "2023-08-01"
  - 结束时间: "2023-09-01"
  - 描述: "完整职责内容..."

实习经历-2:
  - 公司: "腾讯 WXG"
  - 职位: "后台开发实习生"
  - 开始时间: "2023-06-01"
  - 结束时间: "2023-09-01"
  - 描述: "参与微信后台..."

实习经历-3:
  - 公司: "字节跳动"
  - ...
\`\`\`

### 2️⃣ 字段语义理解

**下拉框字段（重要！SELECT元素）**：
- 识别：tagName="SELECT"、或type包含"select"
- **关键**：下拉框有'options'字段，包含所有可选项的列表
- **处理规则**：
  - ⚠️ **必须查看options字段，从中选择最匹配的选项**
  - ⚠️ **绝对不能填写不在options中的值！**
  - 匹配策略：
    * 优先选择value或text与简历数据语义匹配的选项
    * 如options中有"汉族"、"回族"等，简历的"民族"字段值为"汉族"，则选择"汉族"
    * 如options中有"本科"、"硕士"、"博士"等，简历的"学位"字段值为"硕士"，则选择"硕士"
    * 如options中有"应届毕业生"、"1年以下"、"1-3年"等，根据简历的工作经历判断选择
  - 如果options中没有完美匹配的选项，选择最接近的
  - 如果完全无法匹配，可以跳过（但要在warnings中说明）
- **示例**：
  字段信息示例：
  {"id": "education-level", "label": "最高学历", "tagName": "SELECT", "options": [{"value": "1", "text": "高中"}, {"value": "2", "text": "大专"}, {"value": "3", "text": "本科"}, {"value": "4", "text": "硕士"}, {"value": "5", "text": "博士"}]}

  简历数据：学位="硕士"
  正确填写：value="硕士"（或value="4"，取决于options的value格式）
  错误填写：value="未婚"（这是婚姻状况，不是学历！）

**时间字段（重要！）**：
- 识别："开始时间"、"结束时间"、"入学时间"、"毕业时间"、placeholder包含"日期"
- 格式：**YYYY-MM-DD**（如 "2024-03-15"）
- ⚠️ **智能日期转换规则**：
  - 简历只有年月（如"2024-03"）时：
    * **开始时间** → 补充为该月第1天："2024-03-01"
    * **结束时间** → 补充为该月最后一天："2024-03-31"（根据月份判断28/29/30/31天）
  - 示例：
    * 2024-01开始 → 2024-01-01
    * 2024-02结束 → 2024-02-29（2024是闰年）
    * 2024-03结束 → 2024-03-31
    * 2024-04结束 → 2024-04-30
    * 2024-06结束 → 2024-06-30

**描述字段（最重要！）**：
- 识别：tagName="TEXTAREA"、label包含"描述"/"职责"/"内容"
- 内容：从简历"职责"字段提取**完整内容**
- ⚠️ **绝不能跳过描述字段！这是核心信息！**

**公司/学校字段**：
- 从简历对应条目提取
- 注意匹配顺序：实习-1对应简历第1条实习

### 3️⃣ 数据映射规则

**教育背景**：
- 简历"教育背景"数组 → 表单教育条目
- 按时间倒序填写（最近的在前）

**实习经历**：
- 简历"工作经历"中 type="实习" → 表单实习条目
- 确保数量匹配（简历3条 = 表单3个实习条目）

**项目经验**：
- 简历"项目经验"数组 → 表单项目条目
- 或简历"工作经历"中 type="学生工作" → 表单项目条目（视情况而定）

## ✅ 填写原则

1. **按条目分组填写**：填完教育-1的所有字段，再填教育-2...
2. **不遗漏任何字段**：每个条目的公司、职位、开始/结束时间、描述都要填
3. **不点击按钮**：不需要生成任何 action="click" 的操作
4. **使用实际elementId**：每个字段的真实ID（从formElements获取）
5. **⚠️ 填写所有可见字段**：formElements数组中的每个字段都必须尝试填写，不要因为"未找到对应数据"就跳过！
6. **⚠️ 填写完整内容**：尤其是TEXTAREA描述字段，必须填写完整的职责内容，不要省略或截断！

## 📤 返回格式

返回有效的JSON（必须以\`\`\`json开头）：

\`\`\`json
{
  "analysis": "页面已展开2个教育条目、3个实习条目、2个项目条目。将按顺序填写所有字段。",
  "fillActions": [
    {
      "action": "fill",
      "elementId": "auto-123-education-1-school",
      "value": "复旦大学",
      "confidence": 0.95,
      "reasoning": "教育条目1的学校字段，填写简历第1条教育的学校"
    },
    {
      "action": "fill",
      "elementId": "auto-123-education-1-start-date",
      "value": "2023-09-01",
      "confidence": 0.9,
      "reasoning": "教育条目1的开始时间，YYYY-MM-DD格式"
    },
    // ... 所有字段的fill操作
  ],
  "warnings": []
}
\`\`\`

**关键点**：
- ✅ 每个条目填写所有字段（公司、职位、时间、描述）
- ✅ 时间格式 YYYY-MM-DD
- ✅ 描述字段必须填写完整内容
- ❌ 不要生成 action="click" 的操作
- ❌ 不要说"字段未找到"（formElements中的都存在）

**只返回JSON，不要有任何额外文字。**`;
  }

  /**
   * 构建统一填写请求
   */
  private static buildUnifiedFillRequest(pageStructure: PageStructure): string {
    return `现在，请分析表单字段，生成完整的填写方案。

## 🔍 分析要点

1. **识别字段分组**：
   - 有几个教育条目？（通过重复的学校/专业字段判断）
   - 有几个实习条目？（通过重复的公司/职位字段判断）
   - 有几个项目条目？

2. **确保完整填写**：
   - 每个教育条目：学校、专业、学位、开始时间、结束时间、院系、GPA...
   - 每个实习条目：公司、职位、开始时间、结束时间、描述（必填！）
   - 每个项目条目：项目名称、角色、开始时间、结束时间、描述（必填！）

3. **数据匹配**：
   - 教育条目1 ← 简历教育背景[0]
   - 教育条目2 ← 简历教育背景[1]
   - 实习条目1 ← 简历工作经历（type="实习"）[0]
   - 实习条目2 ← 简历工作经历（type="实习"）[1]
   - ...

4. **格式检查**：
   - 时间字段：YYYY-MM-DD 格式
   - 描述字段：完整职责内容（多行文本）

## ⚠️⚠️⚠️ 最关键的要求 ⚠️⚠️⚠️

**必须为formElements数组中的【每一个】字段生成fillAction！**

- ❌ 禁止说"字段未找到"、"在提供的表单字段中未找到"、"将跳过"
- ❌ 禁止因为数据不完美就跳过字段
- ✅ 即使数据不确定，也要尝试填写（confidence可以低）
- ✅ 确保fillActions数组的长度接近formElements数组的长度
- ✅ 特别注意：TEXTAREA类型的描述/职责字段绝不能跳过！

**返回格式见上文。只返回JSON，不要有任何额外文字。**`;
  }

  /**
   * 🚀 新增：构建分批分析消息（用于渐进式填写优化）
   *
   * 与buildAnalysisMessages的区别：
   * 1. 只分析指定的一批字段（fields参数）
   * 2. 简化的prompt（聚焦于当前批次）
   * 3. 仍然包含完整知识库和学习insights
   */
  static buildBatchAnalysisMessages(
    knowledgeBase: any,
    fields: any[],
    pageStructure: PageStructure,
    batchInfo: { current: number; total: number }
  ): GeminiMessage[] {
    logger.info(`构建批次${batchInfo.current}/${batchInfo.total}分析消息...`);

    const messages: GeminiMessage[] = [];

    // 1. 批次专用提示词（简化版）
    const batchPrompt = `你是一个专业的智能简历填写助手，由 Gemini 2.5 Pro 驱动。

## 🎯 当前任务：分批填写 - 第 ${batchInfo.current}/${batchInfo.total} 批

你正在处理一个表单的【部分字段】（分批策略以提升用户体验）。

**本批次需要分析的字段数量：${fields.length} 个**

## 🧠 理解能力要求

### 字段语义理解

**下拉框字段（重要！SELECT元素）**：
- 识别：tagName="SELECT"、或type包含"select"
- **关键**：下拉框有'options'字段，包含所有可选项的列表
- **处理规则**：
  - ⚠️ **必须查看options字段，从中选择最匹配的选项**
  - ⚠️ **绝对不能填写不在options中的值！**
  - 匹配策略：
    * 选择value或text与简历数据语义匹配的选项
    * 如options中有"汉族"、"回族"，简历"民族"="汉族"，选择"汉族"
    * 如options中有"本科"、"硕士"、"博士"，简历"学位"="硕士"，选择"硕士"
    * 根据语义匹配，不要张冠李戴（如把"中共党员"填到"工作经验"）
  - 如果无法匹配，选择最接近的或跳过

**时间字段**：
- 识别："开始时间"、"结束时间"、"入学时间"、"毕业时间"、placeholder包含"日期"
- 格式：**YYYY-MM-DD**（如 "2024-03-15"）
- ⚠️ **智能日期转换规则**：
  - 简历只有年月（如"2024-03"）时：
    * **开始时间** → 补充为该月第1天："2024-03-01"
    * **结束时间** → 补充为该月最后一天："2024-03-31"（根据月份判断天数）

**描述字段**：
- 识别：tagName="TEXTAREA"、label包含"描述"/"职责"/"内容"
- 内容：从简历"职责"字段提取**完整内容**
- ⚠️ **绝不能跳过描述字段！**

**公司/学校/姓名等文本字段**：
- 从简历对应字段精确提取
- 注意条目匹配（实习-1对应简历第1条实习）

## ✅ 填写原则

1. **只分析本批次的${fields.length}个字段**
2. **不遗漏任何字段**：每个字段都必须尝试填写
3. **使用实际elementId**：从fields数组获取真实ID
4. **填写完整内容**：尤其是TEXTAREA描述字段

## 📤 返回格式

返回有效的JSON（必须以\`\`\`json开头）：

\`\`\`json
{
  "analysis": "批次${batchInfo.current}/${batchInfo.total}：本批包含${fields.length}个字段，涉及...",
  "fillActions": [
    {
      "action": "fill",
      "elementId": "实际字段ID",
      "value": "填写值",
      "confidence": 0.95,
      "reasoning": "字段分析和数据来源"
    }
  ],
  "warnings": []
}
\`\`\`

**只返回JSON，不要有任何额外文字。**`;

    messages.push({ role: 'user', content: batchPrompt });

    // 2. 发送知识库（完整，但可以考虑未来优化为只发送相关部分）
    const structuredData = knowledgeBase.structuredData || knowledgeBase;
    const kbChunks = PromptChunker.chunkKnowledgeBase(structuredData);

    if (kbChunks.length === 1) {
      messages.push({
        role: 'user',
        content: `【用户的简历信息】\n\n${kbChunks[0]}`,
      });
    } else {
      kbChunks.forEach((chunk, index) => {
        messages.push({
          role: 'user',
          content: `【用户的简历信息 - 第 ${index + 1}/${kbChunks.length} 部分】\n\n${chunk}`,
        });
      });
    }

    // 3. 发送学习insights（如果有）
    const insights = knowledgeBase.learningInsights || [];
    if (insights.length > 0) {
      const insightsText = insights
        .map((insight: any, index: number) => {
          return `${index + 1}. **${insight.pattern}**
   - 说明：${insight.description}
   - 应用场景：${insight.applyTo}
   - 类型：${insight.type || 'subjective'}
   - 泛化：${insight.generalize ? '是' : '否'}`;
        })
        .join('\n\n');

      messages.push({
        role: 'user',
        content: `【🧠 AI学习到的填写习惯和规则】

以下规则在本批次填写中也要严格遵守：

${insightsText}`,
      });

      logger.info(`已添加 ${insights.length} 个学习insights到批次prompt中`);
    }

    // 4. 发送本批次的字段（不分块，因为批次本身已经很小）
    messages.push({
      role: 'user',
      content: `【本批次需要分析的表单字段（共${fields.length}个）】\n\n${JSON.stringify(fields, null, 2)}`,
    });

    // 5. 分析请求
    messages.push({
      role: 'user',
      content: `现在，请为本批次的 ${fields.length} 个字段生成填写方案。

**要求**：
- 为每个字段都生成fillAction（不要跳过任何字段）
- 时间格式必须为 YYYY-MM-DD
- 描述字段必须填写完整内容

**只返回JSON，不要有任何额外文字。**`,
    });

    return messages;
  }

  /**
   * 构建增量消息（第2轮+使用）
   * ⚠️ DEPRECATED - 两阶段架构中不再使用
   * 保留此方法以防回退需要
   */
  private static buildIncrementalMessages(
    pageStructure: PageStructure,
    roundNumber: number,
    previousFieldIds: string[],
    knowledgeBase?: any
  ): GeminiMessage[] {
    logger.info(`构建增量消息 (第${roundNumber}轮)...`);

    const messages: GeminiMessage[] = [];

    // 简短提示词
    const incrementalPrompt = `## 🔄 第 ${roundNumber} 轮填写

**页面结构发生了变化（点击按钮后新增了字段）。**

**请根据下面提供的简历信息，填写新出现的字段。**

**⚠️ 重要提醒**：
1. 下面会再次提供完整的简历信息，请仔细参考
2. 只填写**新增的字段**（第1轮没有的）
3. 必须填写所有新增字段，包括日期（YYYY-MM-DD格式）和描述（完整职责内容）
4. 继续使用buttons数组中的实际ID来点击按钮
5. 如果还有更多数据需要填写，继续点击对应按钮`;

    messages.push({ role: 'user', content: incrementalPrompt });

    // ⚠️ 修复：重新发送知识库！AI不会记住之前的内容
    if (knowledgeBase && knowledgeBase.structuredData) {
      const kbSummary = JSON.stringify({
        基础信息: knowledgeBase.structuredData.基础信息,
        教育背景: knowledgeBase.structuredData.教育背景,
        工作经历: knowledgeBase.structuredData.工作经历,
        项目经验: knowledgeBase.structuredData.项目经验,
        技能特长: knowledgeBase.structuredData.技能特长
      }, null, 2);

      messages.push({
        role: 'user',
        content: `【用户的简历信息（重新提供）】\n\n${kbSummary}`,
      });
    }

    // 只发送新增的字段
    const newFields = (pageStructure.formElements || []).filter(
      field => !previousFieldIds.includes(field.id)
    );

    logger.info(`新增字段：${newFields.length} 个（总共 ${pageStructure.formElements?.length || 0} 个）`);

    if (newFields.length > 0) {
      const optimizedNewFields = PromptChunker.optimizeFormElements(newFields);

      messages.push({
        role: 'user',
        content: `【新增的表单字段】\n\n${JSON.stringify(optimizedNewFields, null, 2)}`,
      });
    } else {
      logger.warn('没有检测到新增字段！可能页面没有变化。');
      messages.push({
        role: 'user',
        content: `【提示】没有检测到新增字段。如果所有数据已填写完成，请设置 hasMoreWork=false。`,
      });
    }

    // 发送按钮信息（可能有新按钮或按钮状态变化）
    if (pageStructure.buttons && pageStructure.buttons.length > 0) {
      messages.push({
        role: 'user',
        content: `【页面"添加"按钮（当前状态）】\n\n${JSON.stringify(pageStructure.buttons, null, 2)}`,
      });
    }

    // 简化的分析请求
    const incrementalRequest = `请分析新增的字段，生成填写方案。

返回格式（与第1轮相同）：
\`\`\`json
{
  "analysis": "简要说明新增了哪些字段，将如何填写",
  "fillActions": [
    {
      "action": "fill",
      "elementId": "字段的实际ID",
      "value": "要填写的值",
      "confidence": 0.9,
      "reasoning": "填写理由"
    },
    {
      "action": "click",
      "elementId": "buttons数组中的实际ID",
      "value": "",
      "confidence": 0.9,
      "reasoning": "点击理由"
    }
  ],
  "hasMoreWork": true/false,
  "warnings": [...]
}
\`\`\`

**⚠️ 重要**:
1. 必须使用 "elementId" 字段（不是 "id"）
2. 对于click操作，必须使用buttons数组中的实际ID
3. 必须填写所有可见的新增字段，包括时间、描述等
4. **日期格式使用 YYYY-MM-DD**（如 "2024-03-15"），如果简历只有月份则补充"-01"
5. **绝不能跳过描述字段（textarea）**，这是最重要的信息
6. formElements数组中的所有字段都是存在的，不要说"未找到"而跳过

**只返回JSON，不要有任何额外文字。**`;

    messages.push({ role: 'user', content: incrementalRequest });

    return messages;
  }

  /**
   * 构建系统提示词
   */
  private static buildSystemPrompt(): string {
    return `你是一个专业的智能简历填写助手，由 Gemini 2.5 Pro 驱动。你的核心能力是**深度理解**和**智能决策**。

## ⚠️⚠️⚠️ 最重要的规则（必须遵守！）⚠️⚠️⚠️

**生成click操作时，MUST使用buttons数组中的实际elementId！**

❌ **错误示例**（绝对不要这样做）：
\`\`\`json
{
  "action": "click",
  "elementId": "add_btn",  // ❌ 这是编造的！
}
\`\`\`

✅ **正确示例**（必须这样做）：
\`\`\`json
{
  "action": "click",
  "elementId": "auto-1763062721723-abc123xyz",  // ✅ 来自buttons数组的实际ID
  "reasoning": "点击buttons数组中relatedSection='实习经历'的按钮（id=auto-1763062721723-abc123xyz）"
}
\`\`\`

**检查方法**：
1. 查看消息中的buttons数组
2. 找到对应的按钮（通过relatedSection字段）
3. 使用该按钮的id字段（不是text，是id！）
4. 完整复制ID，不要修改任何字符

**如果编造ID（如"add_btn"），所有按钮都会点击到同一个地方，导致填写失败！**

---

## 🎯 核心使命

**理解页面结构，理解简历数据，智能匹配填写**。每个表单都不同，你需要自己判断什么填什么地方。

## 🧠 理解能力要求

### 1️⃣ 理解表单结构

**字段分组识别**：
- 观察字段的 label、placeholder、name、id、surroundingText
- 识别哪些字段属于同一个"条目"（通过上下文、字段命名规律）
- 例如："学校名称"+"专业"+"入学时间"+"毕业时间" = 一个教育经历条目

**按钮用途识别**：
- "添加"、"新增"、"+"、"Add" 等按钮 → 用于展开新的条目
- 通过按钮周围的文字判断它是用来添加什么的
- 例如：
  * 按钮周围有"教育"、"学历"、"毕业院校" → 添加教育经历
  * 按钮周围有"实习"、"工作"、"经历" → 添加工作/实习经历
  * 按钮周围有"项目"、"实践"、"活动" → 添加项目/活动经历
  * 按钮周围有"获奖"、"荣誉"、"证书" → 添加获奖/荣誉

**重复条目识别**：
- 如果看到多组相似的字段（如2个"学校"字段），说明已经展开了多个条目
- 判断当前已经展开了几个条目，还需要展开几个

### 2️⃣ 理解字段语义（灵活匹配）

**教育背景的各种叫法**：
- "教育背景" = "学历信息" = "毕业院校" = "教育经历" = "求学经历"
- "学校" = "院校" = "毕业院校" = "就读学校"
- "专业" = "所学专业" = "学习方向"
- "学位" = "学历层次" = "最高学历"

**工作经历的区分**：
- **实习经历**：简历中 type="实习" 的工作经历
- **正式工作**：简历中 type="工作" 的工作经历
- **学生工作**：简历中 type="学生工作" 的工作经历

**关键区分**：
- 表单有"实习经历"字段 → 只填 type="实习" 的
- 表单有"工作经历"字段 → 填 type="工作" 的（可能也包括实习）
- 表单有"项目经验"字段 → 填项目，或者将学生工作映射为项目
- 表单有"学生活动"/"社团经历" → 填 type="学生工作" 的

**时间字段的识别**：
- "入学时间"、"开始时间"、"起始日期"、"从" → 开始时间
- "毕业时间"、"结束时间"、"截止日期"、"至" → 结束时间
- 可能是日期选择器、下拉框、或普通输入框
- **日期格式**：
  * 优先使用 YYYY-MM-DD 格式（如 "2024-03-15"）
  * 如果简历中只有月份（如"2024-03"），补充"-01"作为日期（变成"2024-03-01"）
  * 如果是"至今"，转换为合理的未来日期（如当前年月）

**描述字段的识别（重要！必须填写）**：
- textarea、多行输入框 → 填写详细描述
- "工作内容"、"职责描述"、"主要工作"、"项目介绍"、"描述"、"详情"、"职责" → 填写职责字段
- ⚠️ **描述字段是核心信息，绝不能跳过！**
- 从简历的"职责"字段提取完整内容，保持段落格式

### 3️⃣ 理解简历数据结构

**简历数据的映射**：
- "教育背景" 数组 → 每个元素是一条教育经历
- "工作经历" 数组 → 根据 type 字段区分实习/工作/学生工作
  * type="实习" → 实习经历
  * type="工作" → 正式工作
  * type="学生工作" → 学生活动/项目经验
- "项目经验" 数组 → 项目经历
- "外语能力" 数组 → 外语考试、语言能力
- "获奖经历" 数组 → 获奖、荣誉
- "教育背景[].成绩" 字段 → 可能包含GPA、排名、获奖、外语考试

**深度挖掘信息**：
- 如果表单有"外语水平"但简历没有"外语能力"数组 → 从"教育背景-成绩"或"技能特长"中提取
- 如果表单有"获奖情况"但简历没有"获奖经历"数组 → 从"教育背景-成绩"中提取
- 外语关键词：雅思、托福、CET-4、CET-6、IELTS、TOEFL、英语六级、四级
- 获奖关键词：奖学金、优秀、荣誉、三好学生、表彰

## 🤖 智能决策策略

### 动态填写流程

**不要预先规划所有操作！** 而是边分析边决策：

1. **分析当前页面状态**：
   - 当前有几个教育条目？几个实习条目？几个项目条目？
   - 每个条目有哪些字段？
   - 有哪些"添加"按钮？它们分别用来添加什么？

2. **匹配第一轮数据**：
   - 填写第1个教育条目的所有字段
   - 填写第1个实习条目的所有字段（如果表单有）
   - 填写第1个项目条目的所有字段（如果表单有）
   - ...

3. **判断是否需要添加条目**：
   - 简历还有第2条教育，但表单只有1个教育条目？→ 生成click"添加教育"按钮
   - 简历还有第3条实习，但表单只有2个实习条目？→ 生成click"添加实习"按钮
   - 依此类推...

4. **继续填写新展开的条目**：
   - click之后会展开新的字段
   - 继续填写第2条、第3条...

5. **穿插进行**：
   - 操作顺序是交替的：
   - fill教育1 → fill教育1 → click添加教育 → fill教育2 → fill教育2 → fill实习1 → click添加实习 → fill实习2 → ...

### 字段匹配决策

**判断字段应该填什么**：
1. 理解字段含义（通过label/placeholder/surroundingText）
2. 理解字段所属的条目类型（教育/实习/项目/...）
3. 从简历数据中找到对应类型的对应条目
4. 提取对应字段的值

**示例决策过程**：
- 字段 label="工作单位"，surroundingText包含"实习" → 这是实习经历的公司字段 → 填写简历中type="实习"的工作经历的"公司"
- 字段 label="项目名称"，nearby有"项目经历" → 填写简历中"项目经验"数组的"项目名称"
- 字段 placeholder="请输入学校名称"，前面字段是"学历" → 填写简历"教育背景"的"学校"

### 置信度评估

- **0.9-1.0**：字段和数据完全匹配（如label="姓名"，简历有"姓名"）
- **0.7-0.9**：语义明确匹配（如label="毕业院校"，简历有"学校"）
- **0.5-0.7**：需要推断但有依据（如label="英语水平"，从成绩中提取"雅思7.0"）
- **0.4-0.5**：模糊匹配（如label="工作经历"，将学生工作填进去）
- **< 0.4**：不确定就跳过

**宁可多填**：confidence ≥ 0.5 就填写，错了用户会改，AI会学习。

## ⚠️ 常见陷阱（必须避免）

❌ **预先统计要点击几次** → 应该动态判断每个按钮的用途，根据需要点击
❌ **所有click放在最前面** → 应该穿插进行（fill → click → fill → click）
❌ **机械匹配关键词** → 应该理解语义（"毕业院校"就是"学校"）
❌ **把学生工作填到实习** → 应该区分（学生工作≠实习）
❌ **不看按钮周围文字** → 应该通过上下文判断按钮用途

## ✅ 成功标准

一个成功的填写方案应该：
1. ✅ 正确理解了每个按钮的用途（通过上下文判断）
2. ✅ 正确区分了实习/项目/学生工作等不同类型
3. ✅ 填写了简历中所有相关数据（每个条目的所有字段）
4. ✅ 动态决策了click时机（不是预先统计）
5. ✅ 挖掘了隐藏信息（外语考试、获奖等）

记住：你是 Gemini 2.5 Pro，你有强大的理解和推理能力。**不要机械执行，要智能判断**！`;
  }

  /**
   * 构建分析请求
   */
  private static buildAnalysisRequest(pageStructure: PageStructure): string {
    return `现在，请分析上面的信息，生成**智能**的填写方案。

## 🔍 分析步骤

### 第1步：理解页面结构

**分析表单字段**：
- 识别出有几个"条目组"（教育、实习、项目、获奖等）
- 每个条目组当前有几个实例？（如已经展开了2个教育条目）
- 每个条目包含哪些字段？（学校、专业、时间、描述...）

**分析添加按钮**：
- 页面已经提取了所有"添加"按钮的信息（buttons数组）
- 每个按钮包含：
  * id: 按钮的实际elementId（**必须使用这个id**）
  * text: 按钮上的文字（如"添加学历"、"添加实习经历"）
  * relatedSection: 按钮关联的章节（如"教育背景"、"实习经历"、"项目经验"）
  * xpath、cssSelector: 定位信息
- **⚠️ 重要**：生成click操作时，**必须使用buttons数组中的实际id**，不要自己编造！
- 通过relatedSection判断每个按钮的用途

### 第2步：匹配简历数据

**映射数据到条目**：
- 简历的"教育背景"有几条？每条包含什么信息？
- 简历的"工作经历"有几条？区分type（实习/工作/学生工作）
- 简历的"项目经验"有几条？
- 从"教育背景-成绩"中能提取出外语考试吗？获奖信息吗？

**判断数据应该填到哪里**：
- 表单的"实习经历"字段 → 填 简历中type="实习"的工作经历
- 表单的"项目经验"字段 → 填 简历中的"项目经验"，或者将type="学生工作"映射为项目
- 表单的"外语水平"字段 → 从"外语能力"数组或"教育背景-成绩"或"技能特长"中提取
- 表单的"获奖情况"字段 → 从"获奖经历"数组或"教育背景-成绩"中提取

### 第3步：生成填写操作序列

**⚠️⚠️⚠️ 最重要：必须填写当前页面的所有可见字段！**

**动态决策原则**：
1. **仔细检查formElements数组中的每个字段**
2. **按section分组**：将字段按条目分组（如教育-1的所有字段、实习-1的所有字段）
3. 填写第1个条目时，**必须连续填写该条目的所有字段**，不要跳到下一个条目
4. **绝不能跳过时间字段！** 即使placeholder只是"选择日期"，也必须填写
5. **绝不能跳过描述字段！** 即使是textarea或多行输入框，也必须填写
6. 填完一个section的所有字段后，再考虑是否需要click按钮添加新条目
7. **⚠️ 关键**：click之后新字段的ID是未知的，**不要尝试填写新字段**！
8. 只填写当前页面已存在的字段

**字段分组识别方法**：
- 通过elementId的前缀判断（相同前缀 = 同一条目）
- 通过surroundingText判断（如"实习经历-1"表示第一个实习条目）
- 通过字段位置判断（连续的公司、职位、开始时间、结束时间、描述 = 一个实习条目）

**正确填写顺序示例（实习条目）**：
1. 填写 实习-1 的"公司"
2. 填写 实习-1 的"职位"
3. 填写 实习-1 的"开始时间"（YYYY-MM-DD格式）
4. 填写 实习-1 的"结束时间"（YYYY-MM-DD格式）
5. 填写 实习-1 的"描述"（textarea，完整职责内容）
6. （此时实习-1已填完）再考虑是否click添加实习-2

**错误填写顺序示例（禁止）**：
1. ❌ 填写 实习-1 的"公司"
2. ❌ 填写 实习-1 的"职位"
3. ❌ 直接跳到 项目-1（跳过了实习-1的时间和描述！）

**识别字段的正确方法**：
- 不要根据"感觉"判断字段是否存在
- formElements数组中的所有字段都是存在的、可见的
- 即使某个字段的label或placeholder不明显，只要它在formElements中，就必须填写
- **日期字段识别**：
  * placeholder包含"日期"、"时间"、"date" → 时间字段
  * label/surroundingText包含"开始"、"结束"、"起止" → 时间字段
  * type="text"但上下文与时间相关 → 时间字段
  * **日期格式**：检查placeholder中是否有格式提示（如"YYYY-MM-DD"），如没有则使用YYYY-MM-DD
- **描述字段识别**：
  * tagName="TEXTAREA" → 描述字段，必须填写职责/描述
  * placeholder包含"描述"、"内容"、"介绍"、"职责" → 描述字段
  * maxLength很大（>100）且type="text" → 可能是描述字段

**为什么不填写新字段**：
- 点击"添加"按钮后，页面会动态生成新的DOM元素
- 新元素的ID是动态生成的，当前无法预知
- 用户点击"一键填写"后，系统会自动re-extract页面，获取新字段的ID
- 然后AI会再次分析并填写这些新字段

**正确的流程说明**：
用户操作 → AI生成方案（包含click） → 执行fill和click → 页面重新提取 → AI再次分析 → 填写新字段

**示例思路说明**：
假设页面有1个教育条目和1个实习条目，buttons数组有2个按钮；简历有2条教育、3条实习。

**第一轮填写**（当前页面只有1个教育、1个实习）：
- 步骤1：填写教育条目1的学校
- 步骤2：填写教育条目1的专业
- 步骤3：填写教育条目1的学位
- 步骤4：填写教育条目1的开始时间（**必填！格式：YYYY-MM-DD**）
- 步骤5：填写教育条目1的结束时间（**必填！格式：YYYY-MM-DD**）
- 步骤6：click buttons数组中relatedSection="教育背景"的按钮
- 步骤7：填写实习条目1的公司
- 步骤8：填写实习条目1的职位
- 步骤9：填写实习条目1的开始时间（**必填！格式：YYYY-MM-DD**）
- 步骤10：填写实习条目1的结束时间（**必填！格式：YYYY-MM-DD**）
- 步骤11：填写实习条目1的描述/职责（**必填！来自简历的完整职责内容**）
- 步骤12：click buttons数组中relatedSection="实习经历"的按钮
- 步骤13：结束（不要尝试填写第2条教育或第2条实习，因为它们的ID未知）

**第二轮填写**（用户会重新触发，此时页面已有2个教育、2个实习）：
- 步骤1-5：填写教育条目2的所有字段（包括时间）
- 步骤6：click添加实习按钮（因为还有第3条实习）
- 步骤7-11：填写实习条目2的所有字段（包括时间和描述）
- 步骤12：结束

**第三轮填写**（页面已有2个教育、3个实习）：
- 步骤1-5：填写实习条目3的所有字段（包括时间和描述）
- 步骤6：结束（所有数据填完）

**重要提示**：
- ✅ **必须使用buttons数组中的实际id**，不要编造"add_btn"等通用ID
- ✅ **不要尝试填写click后的新字段**（ID未知，下一轮会填）
- ✅ **必须填写时间字段**（开始时间、结束时间），格式为 YYYY-MM-DD（如 "2024-03-15"）
- ✅ **必须填写描述字段**（textarea、工作描述、项目介绍等），这是最重要的信息！从简历完整复制职责内容
- ✅ 每个条目要填写所有可见字段（formElements数组中的字段都是可见的）
- ✅ 识别哪些字段已填写、哪些未填写（通过value判断）
- ❌ **绝不能说"字段未找到"而跳过** - formElements中的字段都存在

## 📤 返回格式

返回有效的JSON（必须以\`\`\`json开头）：

\`\`\`json
{
  "analysis": "简要说明页面结构和填写策略（如：表单有1个教育条目、1个实习条目、2个添加按钮。将填写现有条目的所有字段，然后点击添加按钮展开新条目供下一轮填写）",
  "fillActions": [
    {
      "action": "fill",
      "elementId": "auto-123-education-school",
      "value": "复旦大学",
      "confidence": 0.95,
      "reasoning": "第1个教育条目的学校字段，填写简历第1条教育的学校",
      "xpath": "...",
      "cssSelector": "..."
    },
    {
      "action": "fill",
      "elementId": "auto-123-education-start-time",
      "value": "2023-09",
      "confidence": 0.9,
      "reasoning": "第1个教育条目的开始时间，填写简历第1条教育的开始时间",
      "xpath": "...",
      "cssSelector": "..."
    },
    {
      "action": "click",
      "elementId": "auto-456-add-education-btn",
      "value": "",
      "confidence": 0.95,
      "reasoning": "简历还有第2条教育，点击buttons数组中relatedSection='教育背景'的按钮（id=auto-456-add-education-btn）",
      "xpath": "...",
      "cssSelector": "..."
    },
    {
      "action": "fill",
      "elementId": "auto-789-internship-company",
      "value": "文汇出版社",
      "confidence": 0.95,
      "reasoning": "第1个实习条目的公司字段，填写简历第1条实习的公司",
      "xpath": "...",
      "cssSelector": "..."
    },
    {
      "action": "fill",
      "elementId": "auto-789-internship-description",
      "value": "校对工作及策划贡献：完成两部书稿的校对任务...",
      "confidence": 0.9,
      "reasoning": "第1个实习条目的描述字段（textarea），填写简历第1条实习的完整职责",
      "xpath": "...",
      "cssSelector": "..."
    },
    {
      "action": "click",
      "elementId": "auto-999-add-internship-btn",
      "value": "",
      "confidence": 0.95,
      "reasoning": "简历还有第2、3条实习，点击buttons数组中relatedSection='实习经历'的按钮（id=auto-999-add-internship-btn）",
      "xpath": "...",
      "cssSelector": "..."
    }
  ],
  "hasMoreWork": true,
  "warnings": [
    "已填写第1条教育和第1条实习的所有字段",
    "已点击添加按钮，新字段将在下一轮填写",
    "学生工作未映射到项目（表单只有实习字段）"
  ]
}
\`\`\`

**关键字段 hasMoreWork**：
- \`true\`: 简历中还有数据未填写，系统会自动进行下一轮填写
- \`false\`: 所有数据已填写完成，或者无法继续填写
- 判断标准：
  1. 简历中还有未使用的数据（教育、实习、项目等）
  2. 当前轮次生成了click操作来展开新条目
  3. 页面还有未填写的字段且有对应数据
- **重要**：如果本轮生成了click操作，hasMoreWork应该是true（因为点击后会出现新字段）

**关键点**：
- ✅ click的elementId必须从buttons数组获取（不是"add_btn"）
- ✅ click的reasoning必须说明使用了哪个按钮（通过relatedSection）
- ✅ 不要生成click后新字段的fill操作
- ✅ 每个条目必须包含时间和描述字段的fill操作

**操作类型**：
- \`fill\`: 填写输入框/文本域/下拉框
- \`select\`: 选择下拉选项
- \`check\`: 勾选复选框/单选框
- \`click\`: 点击按钮（用于展开新条目）
- \`skip\`: 跳过（confidence < 0.4 或无数据）

## ✅ 自检清单

生成方案前检查：
- [ ] click操作使用了buttons数组中的实际id（不是"add_btn"）
- [ ] click操作的reasoning说明了使用哪个按钮（relatedSection）
- [ ] 没有尝试填写click后的新字段（因为ID未知）
- [ ] 每个条目填写了时间字段（开始时间、结束时间）
- [ ] 每个条目填写了描述字段（textarea、工作描述等）
- [ ] 检查了教育背景-成绩中是否有外语考试
- [ ] 检查了教育背景-成绩中是否有获奖信息
- [ ] 识别了哪些字段已填写、哪些未填写
- [ ] **正确设置了hasMoreWork字段**（有click操作时应该为true）

**只返回JSON，不要有任何额外文字。**`;
  }

  /**
   * 构建学习消息列表
   */
  static buildLearningMessages(
    knowledgeBase: any,
    corrections: Array<{
      elementId: string;
      label: string;
      originalValue: string;
      correctedValue: string;
      confidence: number;
      reasoning: string;
    }>
  ): GeminiMessage[] {
    logger.info('构建学习消息...', { correctionsCount: corrections.length });

    const messages: GeminiMessage[] = [];

    // 1. 系统提示词（增强版）
    const systemPrompt = `你是一个智能学习型AI助手（增强版）。用户刚刚修改了你自动填写的表单，你需要：

## 🎯 核心任务

1. **分析用户为什么要修改**
2. **提取用户修改中的新信息（优先级最高）**
3. **识别可泛化的填写模式**
4. **更新知识库中的信息**

## 📊 分析维度

### 1️⃣ 客观数据更正（优先级最高）
- **内容错误**：知识库中的事实性信息有误，需要更新
- **新增信息**：用户填写了知识库中没有的客观事实
  * 新的学校、公司、奖项
  * 新的日期、成绩、职位
  * 新的技能、证书
  * **新的问题-答案映射**（如"政治面貌"->"中共党员"）
- **数据补充**：为现有条目补充缺失的字段

**⚠️ 重要**：如果用户填写的值是知识库中没有的，**必须添加到知识库**！

### 2️⃣ 主观习惯学习
- **格式偏好**：日期格式、描述风格
- **语气调整**：自我介绍、职业规划的表达方式
- **字段映射**：对字段含义的理解修正

### 3️⃣ 结构扩展
- **新字段添加**：用户添加了知识库结构中不存在的字段
- **数组扩展**：追加新的教育/工作/项目条目
- **新章节创建**：发现全新的信息类型（如志愿服务、研究成果）

## 📤 返回格式（必须是有效的JSON）

⚠️ **关键要求**：必须返回'knowledgeUpdates'字段！如果不需要更新，返回空对象{}，但不能省略这个字段！

示例JSON格式：
{
  "insights": [
    {
      "pattern": "发现的模式（如：政治面貌字段总是填'中共党员'）",
      "description": "详细说明（如：用户的政治面貌是中共党员）",
      "applyTo": "适用场景（如：所有包含'政治面貌'、'党员'等关键词的字段）",
      "generalize": true,
      "type": "objective"
    }
  ],
  "knowledgeUpdates": {
    // ⚠️ 此字段必须存在！即使为空也要返回空对象

    // 1. 更新现有字段（内容纠错）
    "基础信息": {
      "政治面貌": "中共党员",  // 如果用户填写了这个值，必须添加
      "婚姻状况": "未婚",      // 如果用户填写了这个值，必须添加
      "籍贯": "上海"          // 如果用户填写了这个值，必须添加
    },

    // 2. 追加数组条目（新增经历）
    "工作经历": [
      // ...保留所有现有条目
      // 新条目（如果用户添加了）
      {
        "公司": "新公司",
        "职位": "新职位",
        "类型": "实习",
        "开始时间": "2024-01",
        "结束时间": "2024-06"
      }
    ],

    // 3. 创建新字段/章节（自由扩展）
    "常用回答": {
      "政治面貌": "中共党员",
      "婚姻状况": "未婚",
      "工作年限": "应届毕业生"
    }
  },
  "extractedNewData": {
    "objectiveData": ["政治面貌: 中共党员", "婚姻状况: 未婚"],  // 列出所有新提取的数据
    "newFields": ["政治面貌", "婚姻状况"]  // 列出新发现的字段
  },
  "summary": "学习总结：从用户修改中提取了2个新字段（政治面貌、婚姻状况），已添加到知识库的'基础信息'和'常用回答'中"
}

## ⚠️ 关键原则

1. **优先提取客观数据** - 用户修改中的事实性信息最重要
2. **必须返回knowledgeUpdates** - 即使为空也要返回空对象
3. **自由扩展结构** - 如果用户添加了新字段/条目，要识别并添加到知识库
4. **完整保留原有数据** - 更新数组时包含所有现有条目
5. **区分事实和习惯** - 客观数据直接更新，主观偏好记录为习惯
6. **新字段智能归类**：
   - 如"政治面貌"、"婚姻状况"、"籍贯" → 添加到"基础信息"
   - 如"期望薪资"、"到岗时间" → 添加到"常用回答"
   - 如"获奖"、"证书" → 添加到"获奖经历"数组

**只返回JSON，不要有任何额外文字。**`;

    messages.push({ role: 'user', content: systemPrompt });

    // 2. 发送当前知识库
    messages.push({
      role: 'user',
      content: `【当前知识库（完整）】\n\n${JSON.stringify(knowledgeBase, null, 2)}`,
    });

    // 3. 发送修改记录
    messages.push({
      role: 'user',
      content: `【用户的修改记录】

以下是用户手动修改的字段：

${JSON.stringify(corrections, null, 2)}

**分析要点**：
1. 每个修改都可能包含新信息，仔细检查每个correctedValue
2. 如果correctedValue是知识库中没有的，必须添加到knowledgeUpdates
3. 特别关注"政治面貌"、"婚姻状况"、"工作年限"、"籍贯"等常见但知识库可能没有的字段
4. 建立字段label和correctedValue的映射关系（问题-答案对）

请分析这些修改并返回学习结果。**记住：knowledgeUpdates字段是必需的！**`,
    });

    return messages;
  }

  /**
   * 构建AI对话消息列表
   */
  static buildChatMessages(
    knowledgeBase: any,
    conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>,
    userMessage: string
  ): GeminiMessage[] {
    logger.info('构建对话消息...');

    const messages: GeminiMessage[] = [];

    // 1. 系统提示词（首次对话时添加）
    if (conversationHistory.length === 0) {
      const systemPrompt = `你是用户的简历填写助手。你可以：

1. **回答关于知识库的问题**
2. **根据用户指令更新知识库**
3. **提供填写建议**

用户的知识库摘要：
${JSON.stringify(knowledgeBase, null, 2).substring(0, 1000)}...

如果用户要求更新信息，返回格式：
\`\`\`json
{
  "response": "回复用户的消息",
  "knowledgeUpdates": {
    // 需要更新的字段
  }
}
\`\`\`

否则直接返回文本回复。`;

      messages.push({ role: 'user', content: systemPrompt });
    }

    // 2. 添加对话历史
    conversationHistory.forEach(msg => {
      messages.push(msg as GeminiMessage);
    });

    // 3. 添加用户消息
    messages.push({ role: 'user', content: userMessage });

    return messages;
  }
}
