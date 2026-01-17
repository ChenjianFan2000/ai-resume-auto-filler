/**
 * 全局配置常量
 */

// API 相关配置
export const API_CONFIG = {
  BASE_URL: 'https://yinli.one/v1',
  MODEL: 'gemini-2.5-pro', // 只使用这一个模型
  USE_STREAMING: true, // 启用流式响应
} as const;

// Prompt 相关配置
export const PROMPT_CONFIG = {
  // Gemini API 的 prompt 大小限制（字节）
  // yinli.one 服务器已验证可处理17067 token (约68KB)，移除分chunk限制
  MAX_PROMPT_SIZE: 100000, // 100KB - 不再分chunk，一次发送所有内容
  // 安全边距（字节）
  SAFETY_MARGIN: 1024, // 1KB安全边距
  // 优先保留的简历关键字段
  ESSENTIAL_KEYWORDS: [
    '姓名', 'name', '邮箱', 'email', '电话', 'phone', 'tel',
    '学校', 'school', 'university', '专业', 'major',
    '公司', 'company', '职位', 'position', 'title',
    '项目', 'project', '技能', 'skill',
    '描述', '职责', '内容', 'description', 'responsibility', 'duty', 'content',
    '时间', '日期', 'date', 'time', '开始', '结束', 'start', 'end'
  ],
  // 表单字段最大数量 - 移除限制，让AI处理所有字段
  MAX_FORM_FIELDS: 9999,  // 实际上不再限制
} as const;

// 延迟策略配置
export const DELAY_CONFIG = {
  // 基础延迟（毫秒）- 仅在必要时使用
  BASE_DELAY_MS: 500,
  // 429错误后的指数退避延迟
  BACKOFF_DELAYS_MS: [2000, 4000, 8000] as const,
  // 模拟人类输入的延迟范围（毫秒）
  HUMAN_INPUT_DELAY_MIN_MS: 10,
  HUMAN_INPUT_DELAY_MAX_MS: 30,
  // 表单元素填写间隔
  FORM_FIELD_DELAY_MIN_MS: 50,
  FORM_FIELD_DELAY_MAX_MS: 150,
  // 点击按钮后等待表单展开的时间
  BUTTON_CLICK_WAIT_MS: 500,
} as const;

// 填写重试配置
export const FILL_RETRY_CONFIG = {
  // 单个字段填写失败后的重试次数
  MAX_FIELD_RETRIES: 3,
  // 重试延迟（毫秒）
  RETRY_DELAY_MS: 1000,
} as const;

// 存储键名
export const STORAGE_KEYS = {
  API_KEY: 'apiKey',
  KNOWLEDGE_BASE: 'knowledgeBase',
  USE_FLASH_FIRST: 'useFlashFirst',
  LAST_PROMPT: 'lastPrompt',
} as const;

// 知识库结构
export const KNOWLEDGE_BASE_SECTIONS = {
  BASIC_INFO: '基础信息',
  EDUCATION: '教育背景',
  WORK_EXPERIENCE: '工作经历',
  PROJECT_EXPERIENCE: '项目经验',
  SKILLS: '技能特长',
  COMMON_ANSWERS: '常用回答',
  LEARNING_HISTORY: 'learningHistory',
  FILL_SUGGESTIONS: '填写建议',
} as const;

// 日志级别
export const LOG_LEVELS = {
  ERROR: 0,
  WARN: 1,
  INFO: 2,
  DEBUG: 3,
} as const;

// 当前日志级别（生产环境应设为 INFO 或 WARN）
export const CURRENT_LOG_LEVEL = LOG_LEVELS.DEBUG;

// UI 文本配置
export const UI_TEXT = {
  PROGRESS_MESSAGES: {
    CHECKING_KB: '📚 检查知识库状态...',
    SCANNING_PAGE: '🔍 正在扫描页面，看看有什么好填的...',
    CONNECTING: '🌐 连接页面中，准备大展身手...',
    AI_ANALYZING: '🧠 AI正在分析页面，思考怎么填最合适...',
    FILLING: '✍️ 正在填写...',
    COMPLETED: '🎉 搞定！所有字段都填好啦～',
  },
  ERROR_MESSAGES: {
    KB_NOT_INITIALIZED: '请先初始化知识库！请上传简历文档并点击"初始化知识库"按钮。',
    NO_TAB: '无法获取当前标签页',
    SPECIAL_PAGE: '当前页面不支持自动填写功能，请打开普通网页',
  },
} as const;

// 错误码
export const ERROR_CODES = {
  // API 错误
  API_KEY_MISSING: 'API_KEY_MISSING',
  API_KEY_INVALID: 'API_KEY_INVALID',
  API_QUOTA_EXHAUSTED: 'API_QUOTA_EXHAUSTED',
  API_COOLDOWN: 'API_COOLDOWN',
  API_TIMEOUT: 'API_TIMEOUT',
  API_NETWORK_ERROR: 'API_NETWORK_ERROR',

  // 知识库错误
  KB_NOT_INITIALIZED: 'KB_NOT_INITIALIZED',
  KB_PARSE_ERROR: 'KB_PARSE_ERROR',

  // 填写错误
  ELEMENT_NOT_FOUND: 'ELEMENT_NOT_FOUND',
  FILL_FAILED: 'FILL_FAILED',

  // 通用错误
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
} as const;
