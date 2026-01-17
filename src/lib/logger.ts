import { LOG_LEVELS, CURRENT_LOG_LEVEL } from '../config/constants';

/**
 * 统一的日志系统
 * 支持日志级别控制，方便生产环境关闭调试日志
 */
export class Logger {
  private context: string;

  constructor(context: string) {
    this.context = context;
  }

  /**
   * 错误日志（总是显示）
   */
  error(message: string, ...args: any[]): void {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.ERROR) {
      console.error(`❌ [${this.context}] ${message}`, ...args);
    }
  }

  /**
   * 警告日志
   */
  warn(message: string, ...args: any[]): void {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.WARN) {
      console.warn(`⚠️ [${this.context}] ${message}`, ...args);
    }
  }

  /**
   * 信息日志
   */
  info(message: string, ...args: any[]): void {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.INFO) {
      console.log(`ℹ️ [${this.context}] ${message}`, ...args);
    }
  }

  /**
   * 调试日志
   */
  debug(message: string, ...args: any[]): void {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.DEBUG) {
      console.log(`🔍 [${this.context}] ${message}`, ...args);
    }
  }

  /**
   * 成功日志
   */
  success(message: string, ...args: any[]): void {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.INFO) {
      console.log(`✅ [${this.context}] ${message}`, ...args);
    }
  }

  /**
   * 性能计时开始
   */
  timeStart(label: string): void {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.DEBUG) {
      console.time(`⏱️ [${this.context}] ${label}`);
    }
  }

  /**
   * 性能计时结束
   */
  timeEnd(label: string): void {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.DEBUG) {
      console.timeEnd(`⏱️ [${this.context}] ${label}`);
    }
  }

  /**
   * 分组日志开始
   */
  groupStart(label: string): void {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.DEBUG) {
      console.group(`📁 [${this.context}] ${label}`);
    }
  }

  /**
   * 分组日志结束
   */
  groupEnd(): void {
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.DEBUG) {
      console.groupEnd();
    }
  }
}

/**
 * 创建 Logger 实例
 */
export function createLogger(context: string): Logger {
  return new Logger(context);
}
