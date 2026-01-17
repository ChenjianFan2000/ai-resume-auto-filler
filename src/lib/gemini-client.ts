import type { GeminiMessage } from '../types';
import { API_CONFIG } from '../config/constants';

/**
 * Gemini API 客户端 - 简化版
 * 特点：
 * - 只使用 gemini-2.5-pro
 * - 流式响应，实时输出
 * - 无重试、无超时、无降级
 * - 报错直接返回
 */
export class GeminiClient {
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  /**
   * 发送消息并流式接收响应
   */
  async *sendMessageStream(
    messages: GeminiMessage[]
  ): AsyncGenerator<string, void, unknown> {
    console.log(`📤 发送流式请求 (模型: ${API_CONFIG.MODEL})`);
    console.log(`📊 消息数量: ${messages.length}`);

    // 构建请求
    const requestBody = {
      model: API_CONFIG.MODEL,
      messages: messages.map(msg => ({
        role: msg.role,
        content: msg.content,
      })),
      max_tokens: 20000,
      temperature: 0.7,
      stream: true, // 启用流式响应
    };

    console.log(`📤 请求URL: ${API_CONFIG.BASE_URL}/chat/completions`);

    // 发送请求（添加详细的错误捕获）
    let response: Response;
    try {
      console.log('🔌 开始fetch请求...');
      console.log('📦 请求体大小:', JSON.stringify(requestBody).length, '字节');

      response = await fetch(`${API_CONFIG.BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(requestBody),
        // 注意：不使用keepalive，因为有64KB大小限制
      });

      console.log('✅ fetch请求返回');
    } catch (fetchError: any) {
      console.error('❌ fetch请求失败:', fetchError);
      console.error('错误类型:', fetchError.constructor.name);
      console.error('错误消息:', fetchError.message);
      console.error('错误堆栈:', fetchError.stack);

      // 提供更有用的错误信息
      if (fetchError.message.includes('Failed to fetch')) {
        throw new Error(`网络连接失败，请检查：
1. 网络连接是否正常
2. API服务器 ${API_CONFIG.BASE_URL} 是否可访问
3. Chrome扩展是否有正确的host_permissions
原始错误: ${fetchError.message}`);
      }

      throw new Error(`网络请求失败: ${fetchError.message}`);
    }

    // 检查响应状态
    if (!response.ok) {
      const errorText = await response.text();
      console.error(`❌ API错误 (${response.status}):`, errorText);
      throw new Error(`API请求失败 (${response.status}): ${errorText}`);
    }

    console.log('📥 响应状态:', response.status, response.statusText);
    console.log('📋 Content-Type:', response.headers.get('content-type'));
    console.log('📋 Transfer-Encoding:', response.headers.get('transfer-encoding'));
    console.log('✅ 开始接收流式响应...');

    // 读取流式响应
    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('无法读取响应流');
    }

    const decoder = new TextDecoder();
    let buffer = '';
    let chunkCount = 0;
    let totalYielded = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          console.log(`✅ 流式响应接收完成 (收到${chunkCount}个数据块，输出${totalYielded}个内容块)`);
          if (totalYielded === 0) {
            console.warn('⚠️ 警告：收到数据但没有输出任何内容！最后buffer:', buffer);
          }
          break;
        }

        chunkCount++;
        const rawChunk = decoder.decode(value, { stream: true });
        console.log(`📦 收到原始数据块 #${chunkCount} (${rawChunk.length}字节):`, rawChunk.substring(0, 200));

        buffer += rawChunk;
        const lines = buffer.split('\n'); // 修复：使用 \n 而不是 \\n
        buffer = lines.pop() || '';

        console.log(`📝 分割出${lines.length}行，剩余buffer: ${buffer.length}字节`);

        for (const line of lines) {
          if (line.trim() === '') continue;

          console.log('📄 处理行:', line.substring(0, 100));

          if (!line.startsWith('data: ')) {
            console.log('⏭️ 跳过非data行');
            continue;
          }

          const data = line.slice(6); // 移除 "data: " 前缀
          if (data === '[DONE]') {
            console.log('🏁 收到[DONE]标记');
            continue;
          }

          try {
            const parsed = JSON.parse(data);
            console.log('📊 解析的JSON:', parsed);

            const content = parsed.choices?.[0]?.delta?.content;
            if (content) {
              totalYielded++;
              console.log(`🌊 收到chunk #${totalYielded}:`, content);
              yield content;
            } else {
              console.log('⚠️ JSON有效但没有content字段');
            }
          } catch (e) {
            console.warn('⚠️ 解析JSON失败:', data.substring(0, 100), 'Error:', e);
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  /**
   * 发送消息并获取完整响应（非流式，用于兼容）
   */
  async sendMessage(messages: GeminiMessage[]): Promise<string> {
    console.log(`📤 发送请求 (模型: ${API_CONFIG.MODEL})`);
    console.log(`📊 消息数量: ${messages.length}`);

    const requestBody = {
      model: API_CONFIG.MODEL,
      messages: messages.map(msg => ({
        role: msg.role,
        content: msg.content,
      })),
      max_tokens: 20000,
      temperature: 0.7,
      stream: false, // 非流式
    };

    console.log(`📤 请求URL: ${API_CONFIG.BASE_URL}/chat/completions`);

    let response: Response;
    try {
      console.log('🔌 开始fetch请求（非流式）...');

      response = await fetch(`${API_CONFIG.BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(requestBody),
      });

      console.log('✅ fetch请求返回');
    } catch (fetchError: any) {
      console.error('❌ fetch请求失败:', fetchError);

      if (fetchError.message.includes('Failed to fetch')) {
        throw new Error(`网络连接失败，请检查网络和API服务器。原始错误: ${fetchError.message}`);
      }

      throw new Error(`网络请求失败: ${fetchError.message}`);
    }

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`❌ API错误 (${response.status}):`, errorText);
      throw new Error(`API请求失败 (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      throw new Error('API返回空内容');
    }

    console.log('✅ 请求成功');
    return content;
  }
}
