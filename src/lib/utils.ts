/**
 * 延迟执行
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 生成唯一ID
 */
export function generateUniqueId(): string {
  return `auto-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * 提取JSON从文本中
 */
export function extractJSON(text: string): string {
  // 尝试提取 ```json ... ``` 代码块
  const codeBlockMatch = text.match(/```json\s*([\s\S]*?)\s*```/);
  if (codeBlockMatch) {
    return codeBlockMatch[1].trim();
  }
  
  // 尝试提取 JSON 对象
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    return jsonMatch[0];
  }
  
  return text;
}

/**
 * 判断元素是否可见
 */
export function isElementVisible(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  return (
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    style.opacity !== '0' &&
    el.offsetParent !== null
  );
}

/**
 * 获取元素的XPath
 */
export function getXPath(el: HTMLElement): string {
  if (el.id) {
    return `//*[@id="${el.id}"]`;
  }
  
  const parts: string[] = [];
  let current: HTMLElement | null = el;
  
  while (current && current.nodeType === Node.ELEMENT_NODE) {
    let index = 0;
    let sibling: HTMLElement | null = current;
    
    while ((sibling = sibling.previousElementSibling as HTMLElement)) {
      if (sibling.nodeName === current.nodeName) {
        index++;
      }
    }
    
    const tagName = current.nodeName.toLowerCase();
    const pathIndex = index > 0 ? `[${index + 1}]` : '';
    parts.unshift(`${tagName}${pathIndex}`);
    
    current = current.parentElement;
  }
  
  return parts.length ? '/' + parts.join('/') : '';
}

/**
 * 获取元素的CSS选择器
 */
export function getCSSSelector(el: HTMLElement): string {
  if (el.id) {
    return `#${el.id}`;
  }
  
  const parts: string[] = [];
  let current: HTMLElement | null = el;
  
  while (current && current.nodeType === Node.ELEMENT_NODE) {
    let selector = current.nodeName.toLowerCase();
    
    if (current.className) {
      const classes = Array.from(current.classList).join('.');
      if (classes) {
        selector += '.' + classes;
      }
    }
    
    parts.unshift(selector);
    
    if (current.id) break;
    current = current.parentElement;
  }
  
  return parts.join(' > ');
}

/**
 * 获取元素位置
 */
export function getElementPosition(el: HTMLElement): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  return {
    x: rect.left + window.scrollX,
    y: rect.top + window.scrollY
  };
}

/**
 * 简化HTML（移除script、style等）
 */
export function simplifyHTML(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  
  // 移除script和style标签
  doc.querySelectorAll('script, style').forEach(el => el.remove());
  
  // 只保留结构
  return doc.body.innerHTML.substring(0, 5000); // 限制长度
}
