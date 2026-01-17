import type { FormElement, PageStructure, ButtonElement } from '../types';
import { 
  generateUniqueId, 
  isElementVisible, 
  getXPath, 
  getCSSSelector, 
  getElementPosition 
} from '../lib/utils';

/**
 * DOM 深度提取器
 * 提取页面中的所有表单元素和上下文信息
 */
class DOMExtractor {
  /**
   * 提取页面完整结构
   */
  public extractPageStructure(): PageStructure {
    console.log('🔍 开始提取页面结构...');
    
    const formElements = this.findAllFormElements();
    const enrichedElements = formElements.map(el => this.enrichElement(el));
    const buttons = this.findAllButtons();
    
    const structure: PageStructure = {
      url: window.location.href,
      title: document.title,
      formElements: enrichedElements,
      buttons: buttons,
      pageContext: this.extractPageContext(),
      sections: this.identifySections(enrichedElements)
    };
    
    console.log(`✅ 找到 ${enrichedElements.length} 个表单元素，${buttons.length} 个按钮`);
    return structure;
  }
  
  /**
   * 查找所有"添加"按钮（用于展开表单）
   */
  private findAllButtons(): ButtonElement[] {
    const buttons: ButtonElement[] = [];

    // 查找所有按钮元素
    const buttonSelectors = [
      'button',
      'a[role="button"]',
      '[onclick]',
      '[class*="add"]',
      '[class*="btn"]',
      '[class*="button"]'
    ];

    const allButtons = document.querySelectorAll(buttonSelectors.join(','));

    allButtons.forEach((btn, index) => {
      const element = btn as HTMLElement;
      if (!isElementVisible(element)) return;

      const text = (element.textContent || element.innerText || '').trim();
      const lowerText = text.toLowerCase();

      // 识别"添加"按钮
      const addKeywords = ['添加', '新增', 'add', '+', '增加', '创建'];
      const sectionKeywords = ['实习', '工作', '项目', '教育', '学历', '经历', '经验', '技能', '获奖', '荣誉', '证书'];

      const isAddButton = addKeywords.some(keyword => lowerText.includes(keyword));
      const hasSectionKeyword = sectionKeywords.some(keyword => lowerText.includes(keyword));

      if (isAddButton && hasSectionKeyword && text.length < 50) {
        // 确定按钮类型和关联章节
        let buttonType: 'add' | 'expand' | 'other' = 'add';
        let relatedSection = '';

        if (lowerText.includes('实习')) {
          relatedSection = '实习经历';
        } else if (lowerText.includes('工作')) {
          relatedSection = '工作经历';
        } else if (lowerText.includes('项目')) {
          relatedSection = '项目经验';
        } else if (lowerText.includes('教育') || lowerText.includes('学历')) {
          relatedSection = '教育背景';
        } else if (lowerText.includes('技能')) {
          relatedSection = '技能特长';
        } else if (lowerText.includes('获奖') || lowerText.includes('荣誉') || lowerText.includes('证书')) {
          relatedSection = '获奖经历';
        }

        // 始终生成合成ID，即使元素已有原生ID
        // 使用文本+章节生成唯一、稳定的ID，避免重复ID问题
        const syntheticId = `data-auto-btn-${relatedSection}-${index}`;
        element.setAttribute('data-auto-id', syntheticId);

        // 保留原始ID供调试
        const originalId = element.id || '';
        if (originalId) {
          element.setAttribute('data-original-id', originalId);
        }

        buttons.push({
          id: syntheticId,
          text: text,
          xpath: getXPath(element),
          cssSelector: getCSSSelector(element),
          type: buttonType,
          relatedSection: relatedSection || undefined,
          originalId: originalId || undefined
        });
      }
    });

    return buttons;
  }
  
  /**
   * 查找所有表单元素（包括非标准的）
   */
  private findAllFormElements(): HTMLElement[] {
    const elements: HTMLElement[] = [];
    
    // 标准表单元素
    const standardSelectors = [
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"])',
      'textarea',
      'select',
      '[contenteditable="true"]',
      '[role="textbox"]',
      '[role="combobox"]'
    ];
    
    standardSelectors.forEach(selector => {
      const found = document.querySelectorAll(selector);
      elements.push(...Array.from(found) as HTMLElement[]);
    });
    
    // 查找自定义输入框
    const customInputs = this.findCustomInputs();
    elements.push(...customInputs);
    
    // 过滤掉不可见的元素
    return elements.filter(el => isElementVisible(el));
  }
  
  /**
   * 查找自定义实现的输入框
   */
  private findCustomInputs(): HTMLElement[] {
    const customInputs: HTMLElement[] = [];
    
    const potentialInputs = document.querySelectorAll([
      '[class*="input"]',
      '[class*="field"]',
      '[class*="form-control"]',
      '[data-input]',
      '[data-field]'
    ].join(','));
    
    potentialInputs.forEach(el => {
      if (this.isInteractiveElement(el as HTMLElement)) {
        customInputs.push(el as HTMLElement);
      }
    });
    
    return customInputs;
  }
  
  /**
   * 判断元素是否可交互
   */
  private isInteractiveElement(el: HTMLElement): boolean {
    const style = window.getComputedStyle(el);
    const isEditable = el.isContentEditable;
    const hasClickHandler = (el as any).onclick !== null;
    const hasCursor = style.cursor === 'text' || style.cursor === 'pointer';
    
    return isEditable || hasClickHandler || hasCursor;
  }
  
  /**
   * 丰富元素信息 - 提取所有上下文
   */
  private enrichElement(el: HTMLElement): FormElement {
    const element = el as any;
    
    // 如果元素没有 ID，生成一个并设置到元素上，以便后续查找
    if (!element.id) {
      const generatedId = generateUniqueId();
      element.id = generatedId;
      // 同时设置 data-id 属性作为备用
      element.setAttribute('data-id', generatedId);
    }
    
    return {
      id: element.id,
      name: element.name || '',
      type: this.getElementType(el),
      tagName: el.tagName.toLowerCase(),
      
      label: this.findLabel(el),
      placeholder: element.placeholder || '',
      ariaLabel: element.getAttribute('aria-label') || '',
      title: element.title || '',
      
      surroundingText: this.getSurroundingText(el, 200),
      parentText: this.getParentText(el),
      siblingText: this.getSiblingText(el),
      
      required: element.required || element.getAttribute('aria-required') === 'true',
      maxLength: element.maxLength || 0,
      pattern: element.pattern || '',
      value: this.getCurrentValue(el),
      
      options: this.getOptions(el),
      
      xpath: getXPath(el),
      cssSelector: getCSSSelector(el),
      
      visible: isElementVisible(el),
      position: getElementPosition(el)
    };
  }
  
  /**
   * 获取元素周围的文本
   */
  private getSurroundingText(el: HTMLElement, chars: number): string {
    try {
      let parent = el.parentElement;
      let textContent = '';
      
      // 向上查找，直到找到有足够文本的容器
      while (parent && textContent.length < chars) {
        textContent = parent.textContent?.trim() || '';
        parent = parent.parentElement;
      }
      
      if (!textContent) return '';
      
      // 获取元素文本在父文本中的位置
      const elementText = el.textContent?.trim() || el.outerText || '';
      const index = textContent.indexOf(elementText);
      
      if (index === -1) {
        return textContent.substring(0, chars);
      }
      
      const start = Math.max(0, index - chars);
      const end = Math.min(textContent.length, index + elementText.length + chars);
      
      return textContent.substring(start, end);
    } catch (error) {
      return '';
    }
  }
  
  /**
   * 查找关联的 label
   */
  private findLabel(el: HTMLElement): string {
    const element = el as HTMLInputElement;
    
    // 方法1: for 属性
    if (element.id) {
      const label = document.querySelector(`label[for="${element.id}"]`);
      if (label?.textContent) {
        return label.textContent.trim();
      }
    }
    
    // 方法2: 祖先 label
    let parent = el.parentElement;
    while (parent) {
      if (parent.tagName === 'LABEL') {
        // 克隆 label，移除 input，获取文本
        const clone = parent.cloneNode(true) as HTMLElement;
        const inputs = clone.querySelectorAll('input, textarea, select');
        inputs.forEach(input => input.remove());
        return clone.textContent?.trim() || '';
      }
      parent = parent.parentElement;
    }
    
    // 方法3: 前一个兄弟元素
    const prev = el.previousElementSibling;
    if (prev && (prev.tagName === 'LABEL' || prev.tagName === 'SPAN' || prev.tagName === 'DIV')) {
      const text = prev.textContent?.trim();
      if (text && text.length < 100) {
        return text;
      }
    }
    
    // 方法4: 父元素的文本
    return this.getParentText(el);
  }
  
  /**
   * 获取父元素文本（排除该元素）
   */
  private getParentText(el: HTMLElement): string {
    const parent = el.parentElement;
    if (!parent) return '';
    
    const clone = parent.cloneNode(true) as HTMLElement;
    
    // 找到对应的子元素并移除
    const children = Array.from(clone.children);
    const index = Array.from(parent.children).indexOf(el);
    if (index >= 0 && index < children.length) {
      children[index].remove();
    }
    
    const text = clone.textContent?.trim() || '';
    return text.length < 200 ? text : text.substring(0, 200);
  }
  
  /**
   * 获取兄弟元素文本
   */
  private getSiblingText(el: HTMLElement): string {
    const siblings = Array.from(el.parentElement?.children || [])
      .filter(s => s !== el)
      .map(s => s.textContent?.trim())
      .filter(Boolean);
    
    return siblings.join(' ').substring(0, 200);
  }
  
  /**
   * 获取选择项
   */
  private getOptions(el: HTMLElement): FormElement['options'] {
    if (el.tagName === 'SELECT') {
      const select = el as HTMLSelectElement;
      return Array.from(select.options).map(opt => ({
        value: opt.value,
        text: opt.text,
        selected: opt.selected
      }));
    }
    
    if ((el as HTMLInputElement).type === 'radio') {
      const name = (el as HTMLInputElement).name;
      if (!name) return undefined;
      
      const radios = document.querySelectorAll(`input[type="radio"][name="${name}"]`);
      return Array.from(radios).map(radio => {
        const r = radio as HTMLInputElement;
        return {
          value: r.value,
          text: this.findLabel(r),
          selected: r.checked
        };
      });
    }
    
    return undefined;
  }
  
  /**
   * 识别页面分区
   */
  private identifySections(elements: FormElement[]): PageStructure['sections'] {
    const sections: PageStructure['sections'] = [];
    
    const headings = document.querySelectorAll('h1, h2, h3, h4, .section-title, [class*="heading"]');
    
    headings.forEach(heading => {
      const sectionElements = this.findElementsInSection(heading as HTMLElement, elements);
      if (sectionElements.length > 0) {
        sections.push({
          title: heading.textContent?.trim() || '',
          elements: sectionElements.map(e => e.id)
        });
      }
    });
    
    return sections;
  }
  
  /**
   * 查找标题下的元素
   */
  private findElementsInSection(heading: HTMLElement, allElements: FormElement[]): FormElement[] {
    const headingY = heading.getBoundingClientRect().top;
    const nextHeading = this.findNextHeading(heading);
    const nextY = nextHeading ? nextHeading.getBoundingClientRect().top : Infinity;
    
    return allElements.filter(el => {
      const y = el.position.y;
      return y > headingY && y < nextY;
    });
  }
  
  /**
   * 查找下一个标题
   */
  private findNextHeading(current: HTMLElement): HTMLElement | null {
    let next: Element | null = current;
    
    while ((next = next.nextElementSibling)) {
      if (next.matches('h1, h2, h3, h4, .section-title, [class*="heading"]')) {
        return next as HTMLElement;
      }
    }
    
    return null;
  }
  
  /**
   * 提取页面整体上下文
   */
  private extractPageContext() {
    const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
      .map(h => h.textContent?.trim() || '')
      .filter(Boolean);
    
    const keywordsMeta = document.querySelector('meta[name="keywords"]') as HTMLMetaElement;
    const keywords = keywordsMeta?.content?.split(',').map(k => k.trim()) || [];
    
    const visibleText = document.body.innerText.substring(0, 2000);
    
    return {
      headings,
      keywords,
      visibleText
    };
  }
  
  /**
   * 辅助方法
   */
  private getElementType(el: HTMLElement): string {
    const input = el as HTMLInputElement;
    return input.type || el.tagName.toLowerCase();
  }
  
  private getCurrentValue(el: HTMLElement): string {
    const input = el as HTMLInputElement;
    
    if (el.tagName === 'SELECT') {
      return (el as HTMLSelectElement).value;
    }
    
    if (input.type === 'checkbox' || input.type === 'radio') {
      return input.checked ? 'true' : 'false';
    }
    
    if (el.isContentEditable) {
      return el.textContent || '';
    }
    
    return input.value || '';
  }
}

// 创建全局实例
(window as any).__domExtractor = new DOMExtractor();

// 暴露给 content script 使用
export function extractPageStructure(): PageStructure {
  return (window as any).__domExtractor.extractPageStructure();
}

// 监听来自 popup 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'extractPageStructure') {
    try {
      const structure = (window as any).__domExtractor.extractPageStructure();
      sendResponse({ success: true, pageStructure: structure });
    } catch (error: any) {
      sendResponse({ success: false, error: error.message });
    }
    return true;
  }
});
