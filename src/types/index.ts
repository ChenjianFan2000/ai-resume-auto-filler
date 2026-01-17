// 表单元素类型
export interface FormElement {
  // 元素标识
  id: string;
  name: string;
  type: string;
  tagName: string;
  
  // 语义上下文
  label: string;
  placeholder: string;
  ariaLabel: string;
  title: string;
  
  // 周围上下文
  surroundingText: string;
  parentText: string;
  siblingText: string;
  
  // 元素属性
  required: boolean;
  maxLength: number;
  pattern: string;
  value: string;
  
  // 选择项
  options?: Array<{
    value: string;
    text: string;
    selected: boolean;
  }>;
  
  // DOM 路径
  xpath: string;
  cssSelector: string;
  
  // 可见性
  visible: boolean;
  position: { x: number; y: number };
}

// 按钮元素（用于展开表单）
export interface ButtonElement {
  id: string; // 合成ID (data-auto-id)
  text: string;
  xpath: string;
  cssSelector: string;
  type: 'add' | 'expand' | 'other'; // 按钮类型
  relatedSection?: string; // 关联的章节（如"实习经历"）
  originalId?: string; // 元素原始ID（如果有）
}

// 页面结构
export interface PageStructure {
  url: string;
  title: string;
  formElements: FormElement[];
  buttons?: ButtonElement[]; // 添加按钮列表
  pageContext: {
    headings: string[];
    keywords: string[];
    visibleText: string;
  };
  sections: Array<{
    title: string;
    elements: string[];
  }>;
}

// 填写动作
export interface FillAction {
  elementId: string;
  action: 'fill' | 'select' | 'check' | 'skip' | 'click';  // 添加 click 操作
  value: string;
  confidence: number;
  reasoning: string;
  xpath?: string;  // 用于查找元素的 XPath
  cssSelector?: string;  // 用于查找元素的 CSS 选择器
}

// 填写方案
export interface FillPlan {
  analysis: string;
  fillActions: FillAction[];
  hasMoreWork?: boolean;  // AI判断是否还需要继续填写（用于多轮填写）
  warnings: string[];
}

// 用户修正记录
export interface Correction {
  elementId: string;
  fieldContext: {
    id: string;
    name: string;
    type: string;
    label: string;
    placeholder: string;
    surroundingText: string;
  };
  original: string;
  corrected: string;
  timestamp: Date;
}

// 解析后的文档
export interface ParsedDocument {
  name: string;
  type: string;
  content: string;
}

// 知识库结构
export interface KnowledgeBase {
  documents: ParsedDocument[];
  structuredData: {
    基础信息: any;
    教育背景: any[];
    工作经历: any[];
    项目经验: any[];
    技能特长: any[];
    常用回答: Record<string, string>;
    填写建议?: Array<{
      pattern: string;
      description: string;
      applyTo: string;
      generalize: boolean;
    }>;
    [key: string]: any; // 允许动态添加新的类目（如：身份证、导师、紧急联系人等）
  };
  learningHistory: Array<{
    website: string;
    field: string;
    original: string;
    corrected: string;
    timestamp: string;
  }>;
  learningInsights?: Array<{  // 🆕 新增：AI学习到的insights
    pattern: string;
    description: string;
    applyTo: string;
    generalize: boolean;
    type?: 'objective' | 'subjective';
    timestamp?: string;
  }>;
}

// Gemini 消息
export interface GeminiMessage {
  role: 'user' | 'assistant';
  content: string;
}

// API 响应
export interface GeminiResponse {
  candidates: Array<{
    content: {
      parts: Array<{
    text: string;
      }>;
    };
    finishReason?: string;
  }>;
}

// 预分析阶段的点击计划
export interface ClickPlan {
  section: string;          // 章节名称（如"教育背景"）
  buttonId: string;         // 按钮的实际ID（从buttons数组获取）
  clickCount: number;       // 需要点击的次数
  reasoning: string;        // 为什么要点击这么多次
}

// 预分析响应（Phase 1）
export interface PreAnalysisResponse {
  analysis: string;         // 分析说明
  clickPlan: ClickPlan[];   // 点击计划列表
  warnings?: string[];      // 警告信息
}
