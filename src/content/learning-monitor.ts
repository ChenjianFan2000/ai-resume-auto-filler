import type { Correction } from '../types';

/**
 * 学习监听器
 * 记录用户的所有修改，等待"一键学习"触发
 */
class LearningMonitor {
  private corrections: Map<string, Correction> = new Map();
  private isMonitoring = false;
  
  /**
   * 开始监听用户修改
   */
  startMonitoring(): void {
    if (this.isMonitoring) {
      console.log('已在监听中');
      return;
    }
    
    console.log('👂 开始监听用户修改...');
    this.isMonitoring = true;
    
    // 监听失焦事件（用户完成编辑）
    document.addEventListener('blur', (e) => this.handleBlur(e), true);
    
    // 监听 change 事件
    document.addEventListener('change', (e) => this.handleChange(e), true);
    
    // 显示监听指示器
    this.showMonitoringIndicator();
  }
  
  /**
   * 停止监听
   */
  stopMonitoring(): void {
    this.isMonitoring = false;
    console.log('停止监听');
  }
  
  /**
   * 处理失焦事件
   */
  private handleBlur(e: Event): void {
    const element = e.target as HTMLInputElement;
    
    // 只处理自动填写的字段
    if (!element.dataset?.autoFilled) return;
    
    this.checkModification(element);
  }
  
  /**
   * 处理 change 事件
   */
  private handleChange(e: Event): void {
    const element = e.target as HTMLElement;
    
    if ((element as any).dataset?.autoFilled) {
      this.checkModification(element as HTMLInputElement);
    }
  }
  
  /**
   * 检查是否有修改
   */
  private checkModification(element: HTMLInputElement): void {
    const original = element.dataset.autoFilled!;
    const current = this.getCurrentValue(element);
    
    // 没有变化
    if (original === current) {
      // 如果之前记录过修改，现在改回来了，删除记录
      if (this.corrections.has(element.id)) {
        this.corrections.delete(element.id);
        console.log(`↩️ 用户改回原值: ${element.id}`);
      }
      return;
    }
    
    // 记录修改
    const correction: Correction = {
      elementId: element.id,
      fieldContext: {
        id: element.id,
        name: element.name,
        type: element.type,
        label: this.findLabel(element),
        placeholder: element.placeholder,
        surroundingText: this.getSurroundingText(element)
      },
      original,
      corrected: current,
      timestamp: new Date()
    };
    
    this.corrections.set(element.id, correction);
    
    console.log(`📝 记录修改: ${element.id}`, {
      原值: original,
      新值: current
    });
    
    // 视觉反馈
    this.showModificationIndicator(element);
    
    // 更新指示器数量
    this.updateMonitoringIndicator();
  }
  
  /**
   * 获取所有修改记录
   */
  getCorrections(): Correction[] {
    return Array.from(this.corrections.values());
  }
  
  /**
   * 清空修改记录
   */
  clearCorrections(): void {
    this.corrections.clear();
    this.updateMonitoringIndicator();
  }
  
  /**
   * 获取修改数量
   */
  getCorrectionsCount(): number {
    return this.corrections.size;
  }
  
  /**
   * 显示监听指示器
   */
  private showMonitoringIndicator(): void {
    // 移除旧的指示器
    const old = document.getElementById('learning-monitor-indicator');
    if (old) old.remove();
    
    const indicator = document.createElement('div');
    indicator.id = 'learning-monitor-indicator';
    indicator.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: #2196F3;
      color: white;
      padding: 12px 18px;
      border-radius: 25px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.2);
      z-index: 999998;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 14px;
      display: flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      transition: all 0.3s;
    `;
    
    indicator.innerHTML = `
      <span style="font-size: 18px;">👂</span>
      <span>监听中</span>
      <span id="corrections-count" style="
        background: white;
        color: #2196F3;
        border-radius: 12px;
        padding: 2px 8px;
        font-weight: bold;
        min-width: 20px;
        text-align: center;
      ">0</span>
    `;
    
    indicator.addEventListener('mouseenter', () => {
      indicator.style.transform = 'scale(1.05)';
    });
    
    indicator.addEventListener('mouseleave', () => {
      indicator.style.transform = 'scale(1)';
    });
    
    document.body.appendChild(indicator);
  }
  
  /**
   * 更新指示器显示的修改数量
   */
  private updateMonitoringIndicator(): void {
    const countEl = document.getElementById('corrections-count');
    if (countEl) {
      const count = this.corrections.size;
      countEl.textContent = count.toString();
      
      // 如果有修改，改变颜色
      const indicator = document.getElementById('learning-monitor-indicator');
      if (indicator) {
        if (count > 0) {
          indicator.style.background = '#FF9800';
        } else {
          indicator.style.background = '#2196F3';
        }
      }
    }
  }
  
  /**
   * 显示修改指示器
   */
  private showModificationIndicator(element: HTMLElement): void {
    // 临时高亮
    const originalBorder = element.style.border;
    element.style.transition = 'border 0.3s';
    element.style.border = '2px solid #FF9800';
    
    setTimeout(() => {
      element.style.border = originalBorder;
    }, 1000);
  }
  
  /**
   * 辅助方法
   */
  private getCurrentValue(element: HTMLElement): string {
    const input = element as HTMLInputElement;
    
    if (element.tagName === 'SELECT') {
      return (element as HTMLSelectElement).value;
    }
    
    if (input.type === 'checkbox' || input.type === 'radio') {
      return input.checked ? 'true' : 'false';
    }
    
    if (element.isContentEditable) {
      return element.textContent || '';
    }
    
    return input.value || '';
  }
  
  private findLabel(element: HTMLElement): string {
    const input = element as HTMLInputElement;
    
    if (input.id) {
      const label = document.querySelector(`label[for="${input.id}"]`);
      if (label?.textContent) {
        return label.textContent.trim();
      }
    }
    
    let parent = element.parentElement;
    while (parent) {
      if (parent.tagName === 'LABEL') {
        return parent.textContent?.trim() || '';
      }
      parent = parent.parentElement;
    }
    
    return '';
  }
  
  private getSurroundingText(element: HTMLElement): string {
    const parent = element.parentElement;
    if (!parent) return '';
    
    const text = parent.textContent?.trim() || '';
    return text.substring(0, 200);
  }
}

// 创建全局实例
(window as any).__learningMonitor = new LearningMonitor();

// 暴露给 content script 使用
export function startMonitoring(): void {
  (window as any).__learningMonitor.startMonitoring();
}

export function getCorrections(): Correction[] {
  return (window as any).__learningMonitor.getCorrections();
}

export function clearCorrections(): void {
  (window as any).__learningMonitor.clearCorrections();
}

export function getCorrectionsCount(): number {
  return (window as any).__learningMonitor.getCorrectionsCount();
}

// 监听来自 popup 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // 只处理特定的消息，其他消息让其他监听器处理
  if (message.action !== 'getCorrections' && 
      message.action !== 'clearCorrections' && 
      message.action !== 'getCorrectionsCount') {
    return false; // 不处理，让其他监听器处理
  }
  
  const monitor = (window as any).__learningMonitor;
  
  switch (message.action) {
    case 'getCorrections':
      sendResponse({ corrections: monitor.getCorrections() });
      break;
      
    case 'clearCorrections':
      monitor.clearCorrections();
      sendResponse({ success: true });
      break;
      
    case 'getCorrectionsCount':
      sendResponse({ count: monitor.getCorrectionsCount() });
      break;
  }
  
  return true;
});
