import { GeminiClient } from '../gemini-client';
import type { GeminiMessage } from '../../types';
import { API_CONFIG } from '../../config/constants';
import { createLogger } from '../logger';

const logger = createLogger('GeminiService');

/**
 * Gemini API 服务层 - 简化版
 * 特点：
 * - 只使用 gemini-2.5-pro
 * - 支持流式响应
 * - 简单的错误处理
 */
export class GeminiService {
  private client: GeminiClient;

  constructor(apiKey: string) {
    this.client = new GeminiClient(apiKey);
  }

  /**
   * 发送消息并流式接收响应
   */
  async *sendMessageStream(
    messages: GeminiMessage[]
  ): AsyncGenerator<string, void, unknown> {
    logger.info('开始流式请求...');

    try {
      for await (const chunk of this.client.sendMessageStream(messages)) {
        yield chunk;
      }
      logger.success('流式请求完成');
    } catch (error: any) {
      logger.error('流式请求失败', error);
      throw new Error(error.message || '流式请求失败');
    }
  }

  /**
   * 发送消息并获取完整响应
   */
  async sendMessage(messages: GeminiMessage[]): Promise<string> {
    logger.timeStart('API调用');

    try {
      const response = await this.client.sendMessage(messages);
      logger.timeEnd('API调用');
      logger.success('API调用成功');
      return response;
    } catch (error: any) {
      logger.timeEnd('API调用');
      logger.error('API调用失败', error);
      throw new Error(error.message || 'API调用失败');
    }
  }

  /**
   * 测试 API 连接
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    logger.info('测试 API 连接...');

    try {
      const response = await this.client.sendMessage([
        { role: 'user', content: '测试连接，请回复"OK"' },
      ]);

      logger.success('API 连接测试成功');
      return {
        success: true,
        message: `连接成功！响应：${response}`,
      };
    } catch (error: any) {
      logger.error('API 连接测试失败', error);
      return {
        success: false,
        message: error.message || '连接失败',
      };
    }
  }
}

/**
 * 创建 GeminiService 实例
 */
export async function createGeminiService(): Promise<GeminiService> {
  const result = await chrome.storage.local.get(['apiKey']);

  if (!result.apiKey) {
    throw new Error('API Key 未设置');
  }

  return new GeminiService(result.apiKey);
}
