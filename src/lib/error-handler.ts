import { ERROR_CODES } from '../config/constants';

/**
 * 自定义错误类
 */
export class AppError extends Error {
  code: string;
  details?: any;
  isFatal: boolean;

  constructor(
    code: string,
    message: string,
    details?: any,
    isFatal: boolean = false
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
    this.isFatal = isFatal;
  }
}

/**
 * 统一的错误处理系统
 */
export class ErrorHandler {
  /**
   * 判断是否是429配额错误
   */
  static is429QuotaError(error: any): boolean {
    const errorMsg = error.message || String(error);
    return errorMsg.includes('exhausted') ||
           errorMsg.includes('quota') ||
           errorMsg.includes('capacity');
  }

  /**
   * 判断是否是429冷却错误
   */
  static is429CooldownError(error: any): boolean {
    const errorMsg = error.message || String(error);
    return errorMsg.includes('cooldown') ||
           errorMsg.includes('cooling down') ||
           errorMsg.includes('model_cooldown');
  }

  /**
   * 判断是否是网络错误
   */
  static isNetworkError(error: any): boolean {
    return error.message === 'Failed to fetch' ||
           error.name === 'TypeError' ||
           error.name === 'AbortError';
  }

  /**
   * 判断是否是服务器错误（可重试）
   */
  static isServerError(error: any): boolean {
    const errorMsg = error.message || String(error);
    return errorMsg.includes('服务器错误') ||
           errorMsg.includes('API错误 (5');
  }

  /**
   * 判断错误是否应该重试
   */
  static shouldRetry(error: any): boolean {
    return this.isNetworkError(error) || this.isServerError(error);
  }

  /**
   * 判断错误是否需要降级模型
   */
  static shouldDegradeModel(error: any): boolean {
    return error.is429Degrade === true ||
           this.is429QuotaError(error) ||
           this.is429CooldownError(error);
  }

  /**
   * 创建用户友好的错误消息
   */
  static createUserFriendlyError(error: any, context: string): AppError {
    // API Key 错误
    if (error.code === ERROR_CODES.API_KEY_MISSING || error.message?.includes('API Key 未设置')) {
      return new AppError(
        ERROR_CODES.API_KEY_MISSING,
        'API Key 未设置。请在扩展设置中输入您的 Gemini API Key。',
        { originalError: error },
        true
      );
    }

    if (error.code === ERROR_CODES.API_KEY_INVALID || error.message?.includes('401')) {
      return new AppError(
        ERROR_CODES.API_KEY_INVALID,
        'API Key 无效或已过期。请检查您的 API Key 是否正确。',
        { originalError: error },
        true
      );
    }

    // 配额错误
    if (this.is429QuotaError(error)) {
      return new AppError(
        ERROR_CODES.API_QUOTA_EXHAUSTED,
        '当前模型配额已用完，正在尝试降级到备用模型...',
        { originalError: error },
        false
      );
    }

    // 冷却错误
    if (this.is429CooldownError(error)) {
      return new AppError(
        ERROR_CODES.API_COOLDOWN,
        '当前模型正在冷却中，正在尝试使用备用模型...',
        { originalError: error },
        false
      );
    }

    // 超时错误
    if (error.name === 'AbortError' || error.message?.includes('超时')) {
      return new AppError(
        ERROR_CODES.API_TIMEOUT,
        '请求超时。可能是网络连接较慢或服务器响应慢，请稍后重试。',
        { originalError: error },
        false
      );
    }

    // 网络错误
    if (this.isNetworkError(error)) {
      return new AppError(
        ERROR_CODES.API_NETWORK_ERROR,
        '网络连接失败。请检查网络连接后重试。',
        { originalError: error },
        false
      );
    }

    // 知识库错误
    if (error.code === ERROR_CODES.KB_NOT_INITIALIZED) {
      return new AppError(
        ERROR_CODES.KB_NOT_INITIALIZED,
        '知识库未初始化。请先上传简历文档并初始化知识库。',
        { originalError: error },
        true
      );
    }

    // 元素未找到错误
    if (error.message?.includes('元素未找到')) {
      return new AppError(
        ERROR_CODES.ELEMENT_NOT_FOUND,
        `填写失败：${error.message}。请尝试刷新页面后重试。`,
        { originalError: error },
        false
      );
    }

    // 通用错误
    return new AppError(
      ERROR_CODES.UNKNOWN_ERROR,
      `${context}失败：${error.message || String(error)}`,
      { originalError: error },
      false
    );
  }

  /**
   * 格式化错误用于显示
   */
  static formatErrorForDisplay(error: AppError): string {
    let message = error.message;

    if (error.details?.originalError?.message) {
      message += `\n\n详细信息：${error.details.originalError.message}`;
    }

    return message;
  }
}
