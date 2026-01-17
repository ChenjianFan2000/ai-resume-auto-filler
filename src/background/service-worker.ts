/**
 * Service Worker - 重构版
 * 使用模块化架构，职责清晰
 */

import { GeminiService } from '../lib/api/gemini-service';
import { getKnowledgeManager } from '../lib/knowledge/knowledge-manager';
import { PromptBuilder } from '../lib/prompt/prompt-builder';
import { LearningEngine } from '../lib/learning/learning-engine';
import { FormCacheManager } from '../lib/cache/form-cache-manager';
import { createLogger } from '../lib/logger';
import { ErrorHandler, AppError } from '../lib/error-handler';
import { STORAGE_KEYS } from '../config/constants';
import type { PageStructure, FillPlan } from '../types';

const logger = createLogger('ServiceWorker');

// 全局实例
let geminiService: GeminiService | null = null;
let knowledgeManager = getKnowledgeManager();
let learningEngine: LearningEngine | null = null;

/**
 * Service Worker 启动时初始化
 */
chrome.runtime.onStartup.addListener(() => {
  logger.info('Service Worker 启动');
  initializeServices();
});

chrome.runtime.onInstalled.addListener(() => {
  logger.info('扩展已安装/更新');
  initializeServices();
});

/**
 * 创建 Gemini 服务
 */
async function createGeminiService(): Promise<GeminiService> {
  const result = await chrome.storage.local.get([STORAGE_KEYS.API_KEY, STORAGE_KEYS.USE_FLASH_FIRST]);

  if (!result[STORAGE_KEYS.API_KEY]) {
    throw new AppError('API_KEY_MISSING', 'API Key 未设置', undefined, true);
  }

  return new GeminiService(result[STORAGE_KEYS.API_KEY]);
}

/**
 * 初始化服务
 */
async function initializeServices() {
  try {
    // 初始化知识库管理器
    await knowledgeManager.initialize();

    // 尝试创建 Gemini 服务（如果有 API Key）
    try {
      geminiService = await createGeminiService();
      learningEngine = new LearningEngine(geminiService);
      logger.success('服务初始化成功');
    } catch (error: any) {
      if (error.code !== 'API_KEY_MISSING') {
        logger.error('服务初始化失败', error);
      }
    }
  } catch (error) {
    logger.error('初始化失败', error);
  }
}

// 初始化
initializeServices();

/**
 * 消息处理器
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  logger.debug('收到消息', { action: message.action });

  // 异步处理
  (async () => {
    try {
      let result: any;

      switch (message.action) {
        case 'init':
          result = await handleInit(message);
          break;

        case 'status':
          result = await handleStatus();
          break;

        case 'preAnalyze':
          result = await handlePreAnalyze(message, sender);
          break;

        case 'analyze':
          result = await handleAnalyze(message, sender);
          break;

        case 'learn':
          result = await handleLearn(message);
          break;

        case 'learnFromPage':
          result = await handleLearnFromPage(message);
          break;

        case 'getKnowledgeBase':
          result = await handleGetKnowledgeBase();
          break;

        case 'saveKnowledgeBase':
          result = await handleSaveKnowledgeBase(message);
          break;

        case 'chatWithAI':
          result = await handleChatWithAI(message);
          break;

        case 'testAPI':
          result = await handleTestAPI(message);
          break;

        case 'fillProgress':
          // 进度消息，转发给 popup
          chrome.runtime.sendMessage(message);
          result = { success: true };
          break;

        case 'tryCache':
          result = await handleTryCache(message);
          break;

        case 'analyzeBatch':
          result = await handleAnalyzeBatch(message, sender);
          break;

        case 'saveToCache':
          result = await handleSaveToCache(message);
          break;

        default:
          result = {
            success: false,
            error: `未知操作: ${message.action}`,
          };
      }

      sendResponse(result);
    } catch (error: any) {
      logger.error(`处理消息失败: ${message.action}`, error);

      const appError = ErrorHandler.createUserFriendlyError(error, message.action);

      sendResponse({
        success: false,
        error: ErrorHandler.formatErrorForDisplay(appError),
      });
    }
  })();

  // 返回 true 保持消息通道开放
  return true;
});

/**
 * 处理初始化请求
 */
async function handleInit(message: any): Promise<any> {
  logger.info('开始初始化知识库...');

  const { apiKey, fileContents } = message;

  if (!apiKey) {
    throw new AppError('API_KEY_MISSING', 'API Key 未提供', undefined, true);
  }

  if (!fileContents || fileContents.length === 0) {
    throw new AppError('NO_FILES', '没有文档内容', undefined, true);
  }

  // 保存 API Key
  await chrome.storage.local.set({ [STORAGE_KEYS.API_KEY]: apiKey });

  // 创建 Gemini 服务
  geminiService = new GeminiService(apiKey);
  learningEngine = new LearningEngine(geminiService);

  // 构建初始化消息
  const documentTexts = fileContents.map((doc: any) => doc.content);
  const messages = PromptBuilder.buildInitializationMessages(documentTexts);

  // 调用 AI 学习
  logger.info('请求 AI 学习文档...');
  const response = await geminiService.sendMessage(messages);

  logger.debug('AI 响应', { response: response.substring(0, 500) });

  // 解析结构化数据
  const structuredData = parseInitializationResponse(response);

  // 保存知识库
  await knowledgeManager.setKnowledgeBase(fileContents, structuredData);

  logger.success('知识库初始化完成');

  return {
    success: true,
    knowledgeBase: structuredData,
  };
}

/**
 * 处理状态查询
 */
async function handleStatus(): Promise<any> {
  const initialized = knowledgeManager.isInitialized();

  return {
    success: true,
    initialized,
    knowledgeBasePreview: initialized ? knowledgeManager.getKnowledgeBasePreview() : null,
  };
}

/**
 * 处理预分析请求（Phase 1: 计算需要点击多少次）
 */
async function handlePreAnalyze(message: any, sender: chrome.runtime.MessageSender): Promise<any> {
  logger.info('开始预分析（Phase 1）...');

  const { pageStructure } = message as {
    pageStructure: PageStructure;
  };
  const tabId = sender.tab?.id;

  if (!geminiService) {
    geminiService = await createGeminiService();
    learningEngine = new LearningEngine(geminiService);
  }

  // 获取知识库
  const knowledgeBase = knowledgeManager.getKnowledgeBase();

  // 构建预分析消息（传递完整知识库）
  const messages = PromptBuilder.buildPreAnalysisMessages(
    knowledgeBase,
    pageStructure
  );

  // 计算token使用
  const totalChars = messages.reduce((sum, msg) => sum + msg.content.length, 0);
  logger.info(`[PreAnalyze] 消息大小: ${totalChars} 字符 (约 ${Math.ceil(totalChars / 4)} tokens)`);

  logger.info('开始AI预分析...');
  let fullResponse = '';

  try {
    // 使用流式响应
    for await (const chunk of geminiService.sendMessageStream(messages)) {
      fullResponse += chunk;

      // 实时发送进度
      if (tabId) {
        try {
          await chrome.tabs.sendMessage(tabId, {
            action: 'streamingProgress',
            chunk: chunk,
            fullText: fullResponse,
          });
        } catch (e) {
          // 忽略
        }
      }
    }

    logger.debug('AI 预分析响应', { response: fullResponse.substring(0, 300) });

    // 解析预分析响应
    const preAnalysis = parsePreAnalysisResponse(fullResponse);

    logger.success('预分析完成', {
      clickPlansCount: preAnalysis.clickPlan.length,
      totalClicks: preAnalysis.clickPlan.reduce((sum, plan) => sum + plan.clickCount, 0),
    });

    return {
      success: true,
      preAnalysis: preAnalysis,
    };
  } catch (error: any) {
    logger.error('AI预分析失败', error);
    throw new AppError(
      'AI_ERROR',
      `AI预分析失败: ${error.message}`,
      error,
      true
    );
  }
}

/**
 * 处理页面分析请求（Phase 2: 统一填写）
 */
async function handleAnalyze(message: any, sender: chrome.runtime.MessageSender): Promise<any> {
  logger.info('开始分析页面（Phase 2：统一填写）...');

  const { pageStructure } = message as {
    pageStructure: PageStructure;
  };
  const tabId = sender.tab?.id;

  if (!geminiService) {
    geminiService = await createGeminiService();
    learningEngine = new LearningEngine(geminiService);
  }

  // 获取知识库
  const knowledgeBase = knowledgeManager.getKnowledgeBase();

  // 构建统一填写消息（传递完整知识库）
  const messages = PromptBuilder.buildAnalysisMessages(
    knowledgeBase,
    pageStructure
  );

  // 保存最后的 prompt（用于调试）
  await saveLastPrompt(messages, pageStructure);

  // 计算token使用
  const totalChars = messages.reduce((sum, msg) => sum + msg.content.length, 0);
  logger.info(`[Phase2] 消息大小: ${totalChars} 字符 (约 ${Math.ceil(totalChars / 4)} tokens)`);
  console.log(`📊 [Phase2] 输入大小: ~${Math.ceil(totalChars / 4)} tokens`);

  // 使用流式响应
  logger.info('开始流式AI分析...');
  console.log(`🌊 [Phase2] 使用流式响应，实时显示AI分析过程...`);

  let fullResponse = '';

  try {
    // 流式接收并实时发送进度
    for await (const chunk of geminiService.sendMessageStream(messages)) {
      fullResponse += chunk;

      // 实时发送到content script显示进度
      if (tabId) {
        try {
          await chrome.tabs.sendMessage(tabId, {
            action: 'streamingProgress',
            chunk: chunk,
            fullText: fullResponse,
          });
        } catch (e) {
          // 忽略发送失败（可能tab已关闭）
        }
      }
    }

    logger.debug('AI 响应', { response: fullResponse.substring(0, 500) });

    // 解析填写计划
    const fillPlan = parseAnalysisResponse(fullResponse);

    logger.success('页面分析完成', {
      actionsCount: fillPlan.fillActions.length,
    });

    return {
      success: true,
      plan: fillPlan,
    };
  } catch (error: any) {
    logger.error('AI分析失败', error);
    return {
      success: false,
      error: error.message || String(error),
    };
  }
}

/**
 * 处理学习请求
 */
async function handleLearn(message: any): Promise<any> {
  logger.info('开始学习...');

  const { corrections } = message;

  if (!learningEngine) {
    geminiService = await createGeminiService();
    learningEngine = new LearningEngine(geminiService);
  }

  const result = await learningEngine.learnFromCorrections(corrections);

  if (!result.success) {
    throw new Error(result.error);
  }

  return result;
}

/**
 * 处理从页面学习请求
 */
async function handleLearnFromPage(message: any): Promise<any> {
  logger.info('开始从页面学习...');

  const { pageStructure } = message;

  if (!learningEngine) {
    geminiService = await createGeminiService();
    learningEngine = new LearningEngine(geminiService);
  }

  const result = await learningEngine.learnFromPage(pageStructure);

  if (!result.success) {
    throw new Error(result.error);
  }

  return result;
}

/**
 * 处理获取知识库请求
 */
async function handleGetKnowledgeBase(): Promise<any> {
  const knowledgeBase = knowledgeManager.getKnowledgeBase();

  return {
    success: true,
    knowledgeBase,
  };
}

/**
 * 处理保存知识库请求
 */
async function handleSaveKnowledgeBase(message: any): Promise<any> {
  const { knowledgeBase } = message;

  await chrome.storage.local.set({
    [STORAGE_KEYS.KNOWLEDGE_BASE]: knowledgeBase,
  });

  // 重新初始化
  await knowledgeManager.initialize();

  return {
    success: true,
  };
}

/**
 * 处理 AI 对话请求
 */
async function handleChatWithAI(message: any): Promise<any> {
  logger.info('开始 AI 对话...');

  const { message: userMessage, conversationHistory = [] } = message;

  if (!geminiService) {
    geminiService = await createGeminiService();
  }

  // 获取知识库
  const knowledgeBase = knowledgeManager.getKnowledgeBase();

  // 构建对话消息
  const messages = PromptBuilder.buildChatMessages(
    knowledgeBase.structuredData,
    conversationHistory,
    userMessage
  );

  // 调用 AI
  const response = await geminiService.sendMessage(messages);

  // 尝试解析是否有知识库更新
  let knowledgeBaseUpdated = false;
  try {
    const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[1]);
      if (parsed.knowledgeUpdates) {
        await knowledgeManager.updateKnowledgeBase(parsed.knowledgeUpdates);
        knowledgeBaseUpdated = true;
      }
      return {
        success: true,
        response: parsed.response || response,
        knowledgeBaseUpdated,
      };
    }
  } catch (error) {
    // 不是 JSON 响应，直接返回文本
  }

  return {
    success: true,
    response,
    knowledgeBaseUpdated,
  };
}

/**
 * 处理 API 测试请求
 */
async function handleTestAPI(message: any): Promise<any> {
  const { apiKey } = message;

  const testService = new GeminiService(apiKey);
  const result = await testService.testConnection();

  return result;
}

/**
 * 处理缓存尝试请求（🚀 新增：智能表单缓存）
 */
async function handleTryCache(message: any): Promise<any> {
  logger.info('尝试应用缓存...');

  const { url, pageStructure } = message;
  const knowledgeBase = knowledgeManager.getKnowledgeBase();

  try {
    const result = await FormCacheManager.tryApplyCache(
      url,
      pageStructure,
      knowledgeBase
    );

    if (result.cacheHit) {
      logger.success(`缓存命中！相似度: ${result.similarity.toFixed(1)}%`, {
        matched: result.matched.length,
        unmatched: result.unmatched.length
      });
    } else {
      logger.info('缓存未命中，将使用AI分析');
    }

    return result;
  } catch (error: any) {
    logger.error('缓存应用失败', error);
    // 缓存失败不应阻止流程，返回无缓存结果
    return {
      cacheHit: false,
      similarity: 0,
      matched: [],
      unmatched: pageStructure.formElements
    };
  }
}

/**
 * 处理分批分析请求（🚀 新增：渐进式分批填写）
 */
async function handleAnalyzeBatch(message: any, sender: chrome.runtime.MessageSender): Promise<any> {
  logger.info('开始批次分析...');

  const { fields, pageStructure, batchInfo } = message;
  const tabId = sender.tab?.id;

  if (!geminiService) {
    geminiService = await createGeminiService();
    learningEngine = new LearningEngine(geminiService);
  }

  const knowledgeBase = knowledgeManager.getKnowledgeBase();

  // 构建批次分析消息（只分析这一批字段）
  const messages = PromptBuilder.buildBatchAnalysisMessages(
    knowledgeBase,
    fields,
    pageStructure,
    batchInfo
  );

  const totalChars = messages.reduce((sum, msg) => sum + msg.content.length, 0);
  logger.info(`[Batch ${batchInfo.current}/${batchInfo.total}] 消息大小: ${totalChars} 字符 (约 ${Math.ceil(totalChars / 4)} tokens)`);

  let fullResponse = '';

  try {
    // 使用流式响应
    for await (const chunk of geminiService.sendMessageStream(messages)) {
      fullResponse += chunk;

      // 实时发送进度
      if (tabId) {
        try {
          await chrome.tabs.sendMessage(tabId, {
            action: 'streamingProgress',
            chunk: chunk,
            fullText: fullResponse,
            batchInfo: batchInfo
          });
        } catch (e) {
          // 忽略发送失败
        }
      }
    }

    logger.debug(`批次${batchInfo.current} AI响应`, { response: fullResponse.substring(0, 300) });

    // 解析填写计划
    const fillPlan = parseAnalysisResponse(fullResponse);

    logger.success(`批次${batchInfo.current}分析完成`, {
      actionsCount: fillPlan.fillActions.length
    });

    return {
      success: true,
      fillActions: fillPlan.fillActions,
      warnings: fillPlan.warnings
    };
  } catch (error: any) {
    logger.error(`批次${batchInfo.current}分析失败`, error);
    return {
      success: false,
      error: error.message || String(error)
    };
  }
}

/**
 * 处理保存到缓存请求（🚀 新增：缓存持久化）
 */
async function handleSaveToCache(message: any): Promise<any> {
  logger.info('保存分析结果到缓存...');

  const { url, pageStructure, fillActions } = message;

  try {
    await FormCacheManager.saveAnalysisToCache(
      url,
      pageStructure,
      fillActions
    );

    logger.success('缓存保存成功');

    return {
      success: true
    };
  } catch (error: any) {
    logger.error('缓存保存失败', error);
    // 缓存保存失败不应阻止流程
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * 通用增强型JSON解析器（支持多种格式和错误恢复）
 */
function parseJSONWithFallbacks(response: string, errorPrefix: string): any {
  // 策略1: 提取代码块中的JSON
  let jsonStr: string | null = null;
  const codeBlockMatch = response.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (codeBlockMatch) {
    jsonStr = codeBlockMatch[1];
  }

  // 策略2: 查找第一个 { 到最后一个 } 之间的内容
  if (!jsonStr) {
    const firstBrace = response.indexOf('{');
    const lastBrace = response.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      jsonStr = response.substring(firstBrace, lastBrace + 1);
    }
  }

  // 策略3: 使用整个响应
  if (!jsonStr) {
    jsonStr = response;
  }

  // 清理JSON字符串
  jsonStr = cleanJSONString(jsonStr);

  // 尝试解析
  const parseAttempts = [
    // 尝试1: 直接解析
    () => JSON.parse(jsonStr!),
    // 尝试2: 去除BOM和空白后解析
    () => JSON.parse(jsonStr!.replace(/^\uFEFF/, '').trim()),
    // 尝试3: 修复常见错误后解析
    () => JSON.parse(fixCommonJSONErrors(jsonStr!)),
    // 尝试4: 提取最外层的对象/数组
    () => {
      const match = jsonStr!.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
      return match ? JSON.parse(match[1]) : null;
    }
  ];

  let lastError: Error | null = null;

  for (let i = 0; i < parseAttempts.length; i++) {
    try {
      const result = parseAttempts[i]();
      if (result) {
        if (i > 0) {
          logger.info(`JSON解析成功（使用策略${i + 1}）`);
        }
        return result;
      }
    } catch (error: any) {
      lastError = error;
      continue;
    }
  }

  // 所有策略都失败，记录详细错误
  logger.error(`${errorPrefix}失败`, {
    error: lastError,
    responseLength: response.length,
    responsePreview: response.substring(0, 500),
    jsonStrPreview: jsonStr?.substring(0, 500),
  });

  throw new AppError(
    'PARSE_ERROR',
    `${errorPrefix}失败: ${lastError?.message || '无法解析JSON'}`,
    {
      originalResponse: response.substring(0, 1000),
      jsonExtracted: jsonStr?.substring(0, 1000),
      parseError: lastError?.message,
    },
    false
  );
}

/**
 * 清理JSON字符串
 */
function cleanJSONString(str: string): string {
  return str
    // 移除JavaScript注释
    .replace(/\/\/.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    // 移除BOM
    .replace(/^\uFEFF/, '')
    // 移除前后空白
    .trim();
}

/**
 * 修复常见的JSON错误
 */
function fixCommonJSONErrors(str: string): string {
  return str
    // 修复尾随逗号
    .replace(/,\s*}/g, '}')
    .replace(/,\s*]/g, ']')
    // 修复单引号
    .replace(/'/g, '"')
    // 修复未转义的换行符（在字符串中）
    .replace(/"([^"]*)\n([^"]*)"/g, (match, p1, p2) => {
      return `"${p1}\\n${p2}"`;
    });
}

/**
 * 解析初始化响应
 */
function parseInitializationResponse(response: string): any {
  return parseJSONWithFallbacks(response, '解析AI初始化响应');
}

/**
 * 解析分析响应
 */
/**
 * 解析预分析响应（Phase 1）- 增强版
 */
function parsePreAnalysisResponse(response: string): import('../types').PreAnalysisResponse {
  const parsed = parseJSONWithFallbacks(response, '解析AI预分析结果');

  return {
    analysis: parsed.analysis || '',
    clickPlan: parsed.clickPlan || [],
    warnings: parsed.warnings || [],
  };
}

/**
 * 解析分析响应（Phase 2）- 增强版
 */
function parseAnalysisResponse(response: string): FillPlan {
  const parsed = parseJSONWithFallbacks(response, '解析AI分析结果');

  return {
    analysis: parsed.analysis || '',
    fillActions: parsed.fillActions || [],
    warnings: parsed.warnings || [],
  };
}

/**
 * 保存最后的 prompt（用于调试）
 */
async function saveLastPrompt(messages: any[], pageStructure: PageStructure): Promise<void> {
  const promptContent = messages.map(m => `${m.role}:\n${m.content}`).join('\n\n---\n\n');

  await chrome.storage.local.set({
    [STORAGE_KEYS.LAST_PROMPT]: {
      content: promptContent,
      size: new Blob([promptContent]).size,
      timestamp: new Date().toISOString(),
      formElementsCount: pageStructure.formElements?.length || 0,
      knowledgeBaseKeys: Object.keys(knowledgeManager.getKnowledgeBase().structuredData || {}),
    },
  });
}
