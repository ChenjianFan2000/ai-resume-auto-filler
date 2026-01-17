import type { FillPlan, FillAction } from '../types';
import { sleep, isElementVisible } from '../lib/utils';
import { FILL_RETRY_CONFIG, DELAY_CONFIG } from '../config/constants';

/**
 * 智能填写器 - 优化版
 * 执行 Gemini 生成的填写计划
 *
 * 优化内容：
 * - 添加填写失败自动重试机制
 * - 优化输入性能（分段输入长文本）
 * - 节流进度更新，减少React re-render
 */
class SmartFiller {
  private lastProgressUpdate: number = 0;
  private readonly PROGRESS_THROTTLE_MS = 500; // 进度更新节流：500ms
  private clickedButtons: Set<string> = new Set(); // 追踪已点击的按钮（通过relatedSection+text）

  /**
   * 执行填写计划
   */
  async executeFillPlan(plan: FillPlan): Promise<void> {
    console.log('🖊️ 开始智能填写...');
    console.log('Gemini 的分析:', plan.analysis);
    console.log('📋 填写计划:', plan.fillActions);

    this.sendProgress('🧠 AI正在分析页面，思考怎么填最合适...');

    let successCount = 0;
    let skipCount = 0;
    let failCount = 0;
    const totalActions = plan.fillActions.length;

    for (let i = 0; i < plan.fillActions.length; i++) {
      const action = plan.fillActions[i];
      const progress = Math.floor(((i + 1) / totalActions) * 100);

      if (action.action === 'skip') {
        console.log(`⏭️ 跳过: ${action.elementId} - ${action.reasoning}`);
        skipCount++;
        continue;
      }

      // 节流更新进度（避免频繁触发React re-render）
      const now = Date.now();
      if (now - this.lastProgressUpdate > this.PROGRESS_THROTTLE_MS) {
        // Extract meaningful field description from reasoning
        let fieldDesc = '字段';
        if (action.reasoning) {
          // Extract patterns like "教育条目1的学校字段" -> "学校"
          const match = action.reasoning.match(/(姓名|邮箱|电话|学校|专业|公司|职位|描述|职责|开始时间|结束时间|项目|获奖)/);
          if (match) {
            fieldDesc = match[1];
          } else if (action.reasoning.includes('教育')) {
            fieldDesc = '教育背景';
          } else if (action.reasoning.includes('实习')) {
            fieldDesc = '实习经历';
          } else if (action.reasoning.includes('项目')) {
            fieldDesc = '项目经验';
          } else if (action.reasoning.includes('获奖')) {
            fieldDesc = '获奖信息';
          }
        }
        this.sendProgress(`✍️ 正在填写${fieldDesc}... (${progress}%)`);
        this.lastProgressUpdate = now;
      }

      // 填写字段（带重试机制）
      const fillSuccess = await this.fillElementWithRetry(action);

      if (fillSuccess) {
        console.log(`✅ 已填写: ${action.elementId} = "${action.value}"`);
        successCount++;
      } else {
        console.error(`❌ 填写失败（已重试${FILL_RETRY_CONFIG.MAX_FIELD_RETRIES}次）: ${action.elementId}`);
        failCount++;
        this.sendProgress(`😅 "${action.elementId}"填写遇到问题... (${progress}%)`);
      }

      // 添加随机延迟，模拟人类操作
      await sleep(
        Math.random() * (DELAY_CONFIG.FORM_FIELD_DELAY_MAX_MS - DELAY_CONFIG.FORM_FIELD_DELAY_MIN_MS) +
        DELAY_CONFIG.FORM_FIELD_DELAY_MIN_MS
      );
    }

    console.log(`✅ 填写完成: 成功 ${successCount}, 跳过 ${skipCount}, 失败 ${failCount}`);

    // 显示警告
    if (plan.warnings.length > 0) {
      this.showWarnings(plan.warnings);
    }

    // 显示完成提示
    this.showCompletionNotice(successCount, skipCount, failCount);
  }

  /**
   * 带重试机制的填写元素
   */
  private async fillElementWithRetry(action: FillAction): Promise<boolean> {
    for (let attempt = 0; attempt < FILL_RETRY_CONFIG.MAX_FIELD_RETRIES; attempt++) {
      try {
        if (attempt > 0) {
          console.log(`🔄 重试填写 (第 ${attempt + 1}/${FILL_RETRY_CONFIG.MAX_FIELD_RETRIES} 次): ${action.elementId}`);
          await sleep(FILL_RETRY_CONFIG.RETRY_DELAY_MS);
        }

        await this.fillElement(action);
        return true; // 成功
      } catch (error: any) {
        console.warn(`⚠️ 填写失败 (尝试 ${attempt + 1}/${FILL_RETRY_CONFIG.MAX_FIELD_RETRIES}):`, error.message);

        // 如果是最后一次尝试，返回失败
        if (attempt === FILL_RETRY_CONFIG.MAX_FIELD_RETRIES - 1) {
          console.error('错误详情:', {
            elementId: action.elementId,
            xpath: action.xpath,
            cssSelector: action.cssSelector,
            error: error.message
          });
          return false; // 失败
        }
      }
    }

    return false; // 不应该到达这里
  }

  /**
   * 填写单个元素
   */
  private async fillElement(action: FillAction): Promise<void> {
    // 查找元素（使用多种方式）
    const element = this.findElement(action.elementId, action.xpath, action.cssSelector);

    if (!element) {
      throw new Error(`元素未找到: ${action.elementId}`);
    }

    console.log(`✅ 找到元素: ${action.elementId}`, {
      tagName: element.tagName,
      type: (element as HTMLInputElement).type,
      name: (element as HTMLInputElement).name
    });

    // 标记为自动填写（用于后续学习）
    (element as any).dataset.autoFilled = action.value;
    (element as any).dataset.confidence = action.confidence.toString();
    (element as any).dataset.reasoning = action.reasoning;

    // 根据不同操作类型执行填写
    switch (action.action) {
      case 'fill':
        await this.fillInput(element as HTMLInputElement, action.value);
        break;
      case 'select':
        await this.selectOption(element as HTMLSelectElement, action.value);
        break;
      case 'check':
        await this.checkBox(element as HTMLInputElement, action.value === 'true');
        break;
      case 'click':
        await this.clickButton(element as HTMLElement);
        break;
    }

    // 触发变化事件
    this.triggerChangeEvents(element);

    // 视觉反馈
    this.highlightElement(element);
  }

  /**
   * 查找元素（支持多种查找方式）
   */
  private findElement(elementId: string, xpath?: string, cssSelector?: string): HTMLElement | null {
    // 方法1: 优先使用 data-auto-id（合成ID）
    let element: HTMLElement | null = document.querySelector(`[data-auto-id="${elementId}"]`);
    if (element) return element;

    // 方法2: 使用原生 ID
    element = document.getElementById(elementId);
    if (element) return element;

    // 方法3: 使用 data-id
    element = document.querySelector(`[data-id="${elementId}"]`);
    if (element) return element as HTMLElement;

    // 方法4: 使用 CSS 选择器
    if (cssSelector) {
      try {
        element = document.querySelector(cssSelector) as HTMLElement;
        if (element) return element;
      } catch (e) {
        console.warn(`⚠️ CSS 选择器无效: ${cssSelector}`);
      }
    }

    // 方法5: 使用 XPath
    if (xpath) {
      try {
        const result = document.evaluate(
          xpath,
          document,
          null,
          XPathResult.FIRST_ORDERED_NODE_TYPE,
          null
        );
        element = result.singleNodeValue as HTMLElement;
        if (element) return element;
      } catch (e) {
        console.warn(`⚠️ XPath 无效: ${xpath}`);
      }
    }

    // 方法6: 尝试通过 name 属性查找
    element = document.querySelector(`[name="${elementId}"]`) as HTMLElement;
    if (element) return element;

    return null;
  }

  /**
   * 填写输入框（优化版：分段输入长文本）
   */
  private async fillInput(element: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
    console.log(`📝 填写输入框:`, {
      tagName: element.tagName,
      type: element.type,
      valueLength: value.length
    });

    // 聚焦元素
    element.focus();
    await sleep(50);

    // 清空现有值
    element.value = '';
    element.dispatchEvent(new Event('input', { bubbles: true }));

    // 优化：对于长文本，分段输入
    if (value.length > 50) {
      // 长文本：每10个字符模拟一次输入
      const chunkSize = 10;
      for (let i = 0; i < value.length; i += chunkSize) {
        const chunk = value.substring(i, i + chunkSize);
        element.value += chunk;

        // 触发 input 事件
        element.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText'
        }));

        // 短暂延迟（模拟打字但不会太慢）
        await sleep(
          Math.random() * (DELAY_CONFIG.HUMAN_INPUT_DELAY_MAX_MS - DELAY_CONFIG.HUMAN_INPUT_DELAY_MIN_MS) +
          DELAY_CONFIG.HUMAN_INPUT_DELAY_MIN_MS
        );
      }
    } else {
      // 短文本：逐字符输入（保持原有体验）
      for (const char of value) {
        element.value += char;

        element.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          data: char,
          inputType: 'insertText'
        }));

        await sleep(
          Math.random() * (DELAY_CONFIG.HUMAN_INPUT_DELAY_MAX_MS - DELAY_CONFIG.HUMAN_INPUT_DELAY_MIN_MS) +
          DELAY_CONFIG.HUMAN_INPUT_DELAY_MIN_MS
        );
      }
    }

    // 确保值已设置
    if (element.value !== value) {
      console.warn(`⚠️ 值不匹配，强制设置: ${element.value} -> ${value}`);
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // 失焦
    element.blur();
    await sleep(50);
  }

  /**
   * 选择下拉选项（增强版 - 支持自定义下拉框）
   */
  private async selectOption(element: HTMLSelectElement | HTMLElement, value: string): Promise<void> {
    console.log(`🔽 选择下拉选项: "${value}"`);

    // 处理原生select元素
    if (element.tagName === 'SELECT') {
      await this.selectNativeOption(element as HTMLSelectElement, value);
      return;
    }

    // 处理自定义下拉框（React Select, Ant Design, 等）
    await this.selectCustomDropdown(element, value);
  }

  /**
   * 选择原生下拉选项
   */
  private async selectNativeOption(element: HTMLSelectElement, value: string): Promise<void> {
    // 策略1: 精确匹配value
    let option = Array.from(element.options).find(opt => opt.value === value);

    // 策略2: 精确匹配text
    if (!option) {
      option = Array.from(element.options).find(opt => opt.text === value);
    }

    // 策略3: 模糊匹配text（忽略大小写和空白）
    if (!option) {
      const normalizedValue = value.toLowerCase().trim();
      option = Array.from(element.options).find(opt =>
        opt.text.toLowerCase().trim() === normalizedValue
      );
    }

    // 策略4: 包含匹配
    if (!option) {
      option = Array.from(element.options).find(opt =>
        opt.text.toLowerCase().includes(value.toLowerCase()) ||
        value.toLowerCase().includes(opt.text.toLowerCase())
      );
    }

    // 策略5: 关键词匹配
    if (!option) {
      const keywords = value.toLowerCase().split(/\s+/);
      option = Array.from(element.options).find(opt => {
        const optText = opt.text.toLowerCase();
        return keywords.some(kw => optText.includes(kw));
      });
    }

    if (option) {
      // 聚焦元素
      element.focus();
      await sleep(50);

      // 设置选中
      element.value = option.value;
      option.selected = true;

      // 触发多种事件确保兼容性
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      element.dispatchEvent(new Event('blur', { bubbles: true }));

      console.log(`✅ 已选择: ${option.text} (value: ${option.value})`);
    } else {
      console.warn(`⚠️ 未找到匹配的选项: ${value}`, {
        availableOptions: Array.from(element.options).map(opt => ({
          value: opt.value,
          text: opt.text
        }))
      });
    }
  }

  /**
   * 选择自定义下拉框选项（支持React Select、Ant Design等）
   */
  private async selectCustomDropdown(element: HTMLElement, value: string): Promise<void> {
    console.log(`🎨 检测到自定义下拉框，尝试智能填写...`);

    // 策略1: 查找输入框（可搜索的下拉框）
    let input = element.querySelector('input') as HTMLInputElement;
    if (!input && element.tagName === 'INPUT') {
      input = element as HTMLInputElement;
    }

    if (input) {
      // 聚焦并展开下拉框
      input.focus();
      await sleep(100);

      // 清空并输入搜索值
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(50);

      // 逐字符输入（触发搜索）
      for (const char of value) {
        input.value += char;
        input.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          data: char,
          inputType: 'insertText'
        }));
        await sleep(30);
      }

      await sleep(200); // 等待下拉选项渲染

      // 策略2: 查找并点击匹配的选项
      const options = this.findDropdownOptions(value);
      if (options.length > 0) {
        console.log(`找到 ${options.length} 个匹配选项，点击第一个`);
        const option = options[0];

        // 鼠标悬停
        option.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        await sleep(50);

        // 点击选项
        option.click();
        await sleep(100);

        console.log(`✅ 已选择自定义下拉选项: ${option.textContent?.trim()}`);
        return;
      }

      // 策略3: 模拟回车键选择第一个选项
      input.dispatchEvent(new KeyboardEvent('keydown', {
        bubbles: true,
        key: 'Enter',
        code: 'Enter',
        keyCode: 13
      }));
      await sleep(100);

      console.log(`✅ 已通过回车键选择选项`);
    } else {
      // 策略4: 直接点击元素展开下拉框
      element.click();
      await sleep(200);

      const options = this.findDropdownOptions(value);
      if (options.length > 0) {
        options[0].click();
        console.log(`✅ 已点击下拉选项`);
      } else {
        console.warn(`⚠️ 无法在自定义下拉框中找到选项: ${value}`);
      }
    }
  }

  /**
   * 查找下拉框选项（支持多种选择器）
   */
  private findDropdownOptions(searchValue: string): HTMLElement[] {
    const normalizedSearch = searchValue.toLowerCase().trim();

    // 常见的下拉选项选择器
    const optionSelectors = [
      '.ant-select-item-option',           // Ant Design
      '.el-select-dropdown__item',         // Element UI
      '[role="option"]',                   // ARIA标准
      '.select-option',                    // 通用class
      '.dropdown-item',                    // Bootstrap
      '.rc-select-item',                   // rc-select
      '.option',                           // 通用class
      'li[data-value]',                    // 通用列表项
      '[class*="option"]',                 // 包含option的class
      '[class*="item"]'                    // 包含item的class
    ];

    const allOptions: HTMLElement[] = [];

    for (const selector of optionSelectors) {
      try {
        const elements = document.querySelectorAll(selector);
        elements.forEach(el => {
          if (isElementVisible(el as HTMLElement)) {
            allOptions.push(el as HTMLElement);
          }
        });
      } catch (e) {
        // 忽略无效选择器
      }
    }

    // 过滤匹配的选项
    return allOptions.filter(option => {
      const text = option.textContent?.toLowerCase().trim() || '';
      const dataValue = option.getAttribute('data-value')?.toLowerCase() || '';

      return text.includes(normalizedSearch) ||
             normalizedSearch.includes(text) ||
             dataValue === normalizedSearch ||
             text === normalizedSearch;
    });
  }

  /**
   * 勾选复选框/单选框
   */
  private async checkBox(element: HTMLInputElement, checked: boolean): Promise<void> {
    if (element.checked !== checked) {
      // 使用 click 而不是直接设置 checked
      element.click();
      await sleep(50);
    }
  }

  /**
   * 点击按钮（用于展开表单等）
   */
  private async clickButton(element: HTMLElement): Promise<void> {
    const buttonText = element.textContent?.trim() || '';
    const syntheticId = element.getAttribute('data-auto-id') || element.id;

    console.log(`🖱️ 点击按钮: ${syntheticId}`, {
      tagName: element.tagName,
      text: buttonText,
      originalId: element.getAttribute('data-original-id') || element.id
    });

    // 检查按钮文本是否匹配预期（防止点击错误按钮）
    const expectedSection = this.extractSectionFromId(syntheticId);
    if (expectedSection && buttonText) {
      const buttonKey = `${expectedSection}-${buttonText}`;

      // 检查是否已点击过此按钮
      if (this.clickedButtons.has(buttonKey)) {
        console.warn(`⚠️ 按钮已点击过，跳过: ${buttonKey}`);
        return;
      }

      // 验证按钮文本是否匹配章节
      if (!this.isButtonTextMatchingSection(buttonText, expectedSection)) {
        console.warn(`⚠️ 按钮文本不匹配预期章节: "${buttonText}" vs "${expectedSection}"`);
        console.log(`🔍 尝试查找匹配的按钮...`);

        // 尝试通过文本和章节查找正确的按钮
        const correctButton = this.findButtonByTextAndSection(buttonText, expectedSection);
        if (correctButton && correctButton !== element) {
          console.log(`✅ 找到匹配的按钮，使用正确的按钮`);
          element = correctButton;
        } else {
          console.warn(`⚠️ 未找到匹配的按钮，继续使用当前按钮`);
        }
      }

      // 记录已点击
      this.clickedButtons.add(buttonKey);
    }

    // 聚焦元素
    element.focus();
    await sleep(50);

    // 点击按钮
    element.click();

    // 等待表单展开
    await sleep(DELAY_CONFIG.BUTTON_CLICK_WAIT_MS);

    console.log(`✅ 按钮点击完成: ${syntheticId} - "${buttonText}"`);
  }

  /**
   * 从合成ID中提取章节信息
   */
  private extractSectionFromId(id: string): string | null {
    const match = id.match(/data-auto-btn-(.+?)-\d+$/);
    return match ? match[1] : null;
  }

  /**
   * 检查按钮文本是否匹配章节
   */
  private isButtonTextMatchingSection(buttonText: string, section: string): boolean {
    const lowerText = buttonText.toLowerCase();
    const lowerSection = section.toLowerCase();

    // 章节关键词映射
    const sectionKeywords: Record<string, string[]> = {
      '实习经历': ['实习', 'internship'],
      '工作经历': ['工作', 'work', '职位'],
      '项目经验': ['项目', 'project'],
      '教育背景': ['教育', '学历', 'education'],
      '技能特长': ['技能', 'skill'],
      '获奖经历': ['获奖', '荣誉', '证书', 'award', 'honor']
    };

    const keywords = sectionKeywords[section] || [lowerSection];
    return keywords.some(kw => lowerText.includes(kw));
  }

  /**
   * 通过文本和章节查找正确的按钮
   */
  private findButtonByTextAndSection(expectedText: string, section: string): HTMLElement | null {
    // 从页面提取按钮信息（需要重新获取，因为可能是旧数据）
    const pageStructure = (window as any).__domExtractor?.extractPageStructure();
    if (!pageStructure || !pageStructure.buttons) {
      return null;
    }

    // 查找匹配relatedSection和文本的按钮
    for (const btn of pageStructure.buttons) {
      if (btn.relatedSection === section) {
        // 尝试通过合成ID查找元素
        const element = document.querySelector(`[data-auto-id="${btn.id}"]`) as HTMLElement;
        if (element) {
          const actualText = element.textContent?.trim() || '';
          if (this.isButtonTextMatchingSection(actualText, section)) {
            return element;
          }
        }
      }
    }

    return null;
  }

  /**
   * 触发各种事件
   */
  private triggerChangeEvents(element: Element): void {
    // 标准事件
    const events = ['input', 'change', 'blur'];

    events.forEach(eventType => {
      element.dispatchEvent(new Event(eventType, {
        bubbles: true,
        cancelable: true
      }));
    });

    // 触发前端框架事件
    this.triggerFrameworkEvents(element);
  }

  /**
   * 触发前端框架的事件（React/Vue）
   */
  private triggerFrameworkEvents(element: Element): void {
    // React
    const reactKey = Object.keys(element).find(key =>
      key.startsWith('__reactProps') || key.startsWith('__reactInternalInstance')
    );

    if (reactKey) {
      const props = (element as any)[reactKey];
      if (props?.onChange) {
        props.onChange({ target: element });
      }
    }

    // Vue 2
    if ((element as any).__vue__) {
      const vue = (element as any).__vue__;
      if (vue.$emit) {
        vue.$emit('input', (element as HTMLInputElement).value);
        vue.$emit('change', (element as HTMLInputElement).value);
      }
    }

    // Vue 3
    if ((element as any)._vei) {
      const vei = (element as any)._vei;
      if (vei.input) {
        vei.input[0]({ target: element });
      }
      if (vei.change) {
        vei.change[0]({ target: element });
      }
    }
  }

  /**
   * 高亮元素（视觉反馈）
   */
  private highlightElement(element: HTMLElement): void {
    const originalStyle = element.style.cssText;

    element.style.transition = 'box-shadow 0.3s, background-color 0.3s';
    element.style.boxShadow = '0 0 10px 2px #4CAF50';
    element.style.backgroundColor = '#e8f5e9';

    setTimeout(() => {
      element.style.cssText = originalStyle;
    }, 1000);
  }

  /**
   * 发送进度消息（节流）
   */
  private sendProgress(message: string): void {
    try {
      chrome.runtime.sendMessage({
        action: 'fillProgress',
        message: message
      });
    } catch (e) {
      // 忽略发送失败
    }
  }

  /**
   * 显示警告提示（修复XSS风险）
   */
  private showWarnings(warnings: string[]): void {
    const warningBox = document.createElement('div');
    warningBox.style.cssText = `
      position: fixed;
      top: 80px;
      right: 20px;
      background: #fff3cd;
      border: 2px solid #ffc107;
      padding: 15px 20px;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
      z-index: 999999;
      max-width: 350px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      animation: slideIn 0.3s ease-out;
    `;

    const title = document.createElement('h4');
    title.style.cssText = 'margin: 0 0 10px 0; color: #856404; font-size: 16px;';
    title.textContent = '⚠️ 需要注意';

    const ul = document.createElement('ul');
    ul.style.cssText = 'margin: 0; padding-left: 20px; color: #856404;';

    // 修复XSS：使用 textContent 而不是 innerHTML
    warnings.forEach(warning => {
      const li = document.createElement('li');
      li.style.margin = '5px 0';
      li.textContent = warning; // 安全：使用 textContent
      ul.appendChild(li);
    });

    warningBox.appendChild(title);
    warningBox.appendChild(ul);
    document.body.appendChild(warningBox);

    setTimeout(() => {
      warningBox.style.animation = 'slideOut 0.3s ease-in';
      setTimeout(() => warningBox.remove(), 300);
    }, 10000);
  }

  /**
   * 显示完成提示
   */
  private showCompletionNotice(success: number, skip: number, fail: number): void {
    const notice = document.createElement('div');
    notice.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: #4CAF50;
      color: white;
      padding: 15px 20px;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.2);
      z-index: 999999;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      animation: slideIn 0.3s ease-out;
    `;

    const titleDiv = document.createElement('div');
    titleDiv.style.cssText = 'font-size: 16px; font-weight: bold; margin-bottom: 8px;';
    titleDiv.textContent = '✅ 填写完成';

    const statsDiv = document.createElement('div');
    statsDiv.style.fontSize = '14px';
    statsDiv.textContent = `成功: ${success} | 跳过: ${skip}${fail > 0 ? ` | 失败: ${fail}` : ''}`;

    const tipDiv = document.createElement('div');
    tipDiv.style.cssText = 'font-size: 12px; margin-top: 8px; opacity: 0.9;';
    tipDiv.textContent = '请检查并修改需要调整的内容';

    notice.appendChild(titleDiv);
    notice.appendChild(statsDiv);
    notice.appendChild(tipDiv);
    document.body.appendChild(notice);

    setTimeout(() => {
      notice.style.animation = 'slideOut 0.3s ease-in';
      setTimeout(() => notice.remove(), 300);
    }, 5000);
  }
}

// 添加动画样式
const style = document.createElement('style');
style.textContent = `
  @keyframes slideIn {
    from {
      transform: translateX(400px);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }

  @keyframes slideOut {
    from {
      transform: translateX(0);
      opacity: 1;
    }
    to {
      transform: translateX(400px);
      opacity: 0;
    }
  }
`;
document.head.appendChild(style);

// 创建全局实例
(window as any).__smartFiller = new SmartFiller();

// 暴露给 content script 使用
export async function executeFillPlan(plan: FillPlan): Promise<void> {
  return (window as any).__smartFiller.executeFillPlan(plan);
}

// 监听来自 popup 的消息 - 处理自动填写（两阶段架构）
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'autoFill') {
    // 使用立即返回 true 来保持消息通道开放
    (async () => {
      try {
        console.log('📨 收到自动填写请求（两阶段架构）');

        // 发送进度消息
        const sendProgress = (msg: string) => {
          try {
            chrome.runtime.sendMessage({
              action: 'fillProgress',
              message: msg
            });
          } catch (e) {
            // 忽略
          }
        };

        // ========== Phase 1: 预展开阶段（智能跳过优化） ==========
        console.log('\n========== 🎯 Phase 1: 预展开阶段 ==========');

        // 1.1 提取初始页面结构
        const initialPageStructure = (window as any).__domExtractor.extractPageStructure();
        console.log('📋 初始页面结构:', {
          fields: initialPageStructure.formElements?.length || 0,
          buttons: initialPageStructure.buttons?.length || 0,
        });

        // 🚀 优化：智能判断是否需要Phase 1
        const needsPhase1 = initialPageStructure.buttons &&
                            initialPageStructure.buttons.length > 0 &&
                            initialPageStructure.buttons.some((btn: any) =>
                              btn.type === 'add' || btn.type === 'expand'
                            );

        if (!needsPhase1) {
          console.log('✨ 智能跳过Phase 1：页面没有需要点击的"添加"按钮，或已经展开');
          sendProgress('✨ 页面已就绪，直接开始填写...');
        }

        let preAnalysis: any = null;

        if (needsPhase1) {
          sendProgress('🎯 Phase 1: 分析需要展开多少个条目...');

          // 1.2 调用AI预分析
          sendProgress('🤖 AI正在计算需要点击多少次"添加"按钮...');
          const preAnalyzeResponse = await chrome.runtime.sendMessage({
            action: 'preAnalyze',
            pageStructure: initialPageStructure,
          });

          if (!preAnalyzeResponse || !preAnalyzeResponse.success) {
            throw new Error(preAnalyzeResponse?.error || 'Pre分析失败');
          }

          preAnalysis = preAnalyzeResponse.preAnalysis;
          console.log('✅ PreAnalysis完成:', {
            clickPlans: preAnalysis.clickPlan.length,
            analysis: preAnalysis.analysis,
          });
        }

        // 1.3 执行所有点击操作
        if (preAnalysis && preAnalysis.clickPlan && preAnalysis.clickPlan.length > 0) {
          const totalClicks = preAnalysis.clickPlan.reduce(
            (sum: number, plan: any) => sum + plan.clickCount,
            0
          );
          console.log(`🖱️ 开始点击按钮，总共需要点击 ${totalClicks} 次`);
          sendProgress(`🖱️ 正在展开所有条目（需要点击 ${totalClicks} 次）...`);

          for (const clickPlan of preAnalysis.clickPlan) {
            console.log(`🎯 处理章节: ${clickPlan.section}`, {
              buttonId: clickPlan.buttonId,
              clickCount: clickPlan.clickCount,
              reasoning: clickPlan.reasoning,
            });

            // Send progress for this section
            sendProgress(`🖱️ 正在展开${clickPlan.section}...`);

            // 点击指定次数
            for (let i = 0; i < clickPlan.clickCount; i++) {
              console.log(`  点击 ${i + 1}/${clickPlan.clickCount}: ${clickPlan.buttonId}`);

              // 查找按钮元素
              const button = document.querySelector(`[data-auto-id="${clickPlan.buttonId}"]`) as HTMLElement;

              if (!button) {
                console.error(`❌ 按钮未找到: ${clickPlan.buttonId}`);
                continue;
              }

              // 点击按钮
              button.click();
              console.log(`  ✅ 点击完成`);

              // 等待DOM更新
              await sleep(DELAY_CONFIG.BUTTON_CLICK_WAIT_MS);
            }
          }

          // 等待所有DOM变化完成
          console.log('⏳ 等待所有DOM变化完成...');
          await sleep(1000);
        } else {
          console.log('ℹ️ 无需点击按钮（页面已有足够的条目）');
        }

        // ========== Phase 2: 智能填写阶段（缓存优先+分批处理） ==========
        console.log('\n========== ✍️ Phase 2: 智能填写阶段 ==========');

        // 添加短暂延迟，避免API请求过快导致网络错误
        console.log('⏳ 等待2秒后开始Phase 2（避免API限流）...');
        await sleep(2000);

        // 2.1 重新提取完整页面结构
        const fullPageStructure = (window as any).__domExtractor.extractPageStructure();
        console.log('📋 完整页面结构:', {
          fields: fullPageStructure.formElements?.length || 0,
          buttons: fullPageStructure.buttons?.length || 0,
        });

        // 🚀 2.2 优先尝试缓存
        sendProgress('⚡ 检查是否有缓存可用...');
        const cacheResponse = await chrome.runtime.sendMessage({
          action: 'tryCache',
          url: window.location.href,
          pageStructure: fullPageStructure
        });

        let cachedActions: any[] = [];
        let unmatchedFields: any[] = fullPageStructure.formElements;

        if (cacheResponse && cacheResponse.cacheHit && cacheResponse.similarity > 50) {
          cachedActions = cacheResponse.matched || [];
          unmatchedFields = cacheResponse.unmatched || [];

          console.log(`✅ 缓存命中！相似度: ${cacheResponse.similarity.toFixed(1)}%`, {
            cached: cachedActions.length,
            unmatched: unmatchedFields.length
          });

          sendProgress(`⚡ 缓存命中（${cacheResponse.similarity.toFixed(0)}%）！快速填写${cachedActions.length}个字段...`);

          // 立即填写缓存匹配的字段
          if (cachedActions.length > 0) {
            const cachePlan = {
              analysis: `缓存匹配了${cachedActions.length}个字段`,
              fillActions: cachedActions
            };
            await (window as any).__smartFiller.executeFillPlan(cachePlan);
            console.log(`✅ 缓存字段填写完成 (${cachedActions.length}个)`);
          }
        } else {
          console.log('ℹ️ 缓存未命中，将使用AI分析');
        }

        // 🚀 2.3 对未匹配字段进行分批AI分析（如果有）
        let allFillActions: any[] = [...cachedActions];

        if (unmatchedFields.length > 0) {
          console.log(`🤖 需要AI分析的字段: ${unmatchedFields.length}个`);

          // 分批策略：每批10个字段
          const BATCH_SIZE = 10;
          const batches: any[][] = [];

          for (let i = 0; i < unmatchedFields.length; i += BATCH_SIZE) {
            batches.push(unmatchedFields.slice(i, i + BATCH_SIZE));
          }

          console.log(`📦 分为 ${batches.length} 批处理`);

          for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
            const batch = batches[batchIndex];
            const batchNum = batchIndex + 1;

            sendProgress(`🤖 AI分析第${batchNum}/${batches.length}批字段（${batch.length}个）...`);

            // 调用AI分析这批字段
            let analyzeResponse;
            let retryCount = 0;
            const maxRetries = 3;

            while (retryCount < maxRetries) {
              try {
                analyzeResponse = await chrome.runtime.sendMessage({
                  action: 'analyzeBatch',
                  fields: batch,
                  pageStructure: fullPageStructure,
                  batchInfo: {
                    current: batchNum,
                    total: batches.length
                  }
                });

                // 成功，跳出重试循环
                break;
              } catch (error: any) {
                retryCount++;
                console.warn(`⚠️ 批次${batchNum} API调用失败 (尝试 ${retryCount}/${maxRetries}):`, error.message);

                if (retryCount >= maxRetries) {
                  throw new Error(`批次${batchNum} 多次重试失败: ${error.message}`);
                }

                // 等待后重试
                const waitTime = retryCount * 2000;
                console.log(`⏳ 等待 ${waitTime}ms 后重试...`);
                sendProgress(`⏳ 网络不稳定，${waitTime / 1000}秒后重试批次${batchNum}...`);
                await sleep(waitTime);
              }
            }

            if (!analyzeResponse || !analyzeResponse.success) {
              console.error(`❌ 批次${batchNum}分析失败:`, analyzeResponse?.error);
              continue; // 跳过这批，继续处理下一批
            }

            const batchActions = analyzeResponse.fillActions || [];
            console.log(`✅ 批次${batchNum}分析完成，获得 ${batchActions.length} 个填写操作`);

            // 🚀 立即填写这批字段（渐进式填写）
            if (batchActions.length > 0) {
              sendProgress(`✍️ 填写第${batchNum}批字段...`);
              const batchPlan = {
                analysis: `批次${batchNum}/${batches.length}`,
                fillActions: batchActions
              };
              await (window as any).__smartFiller.executeFillPlan(batchPlan);
              allFillActions.push(...batchActions);
            }

            // 短暂延迟避免过快请求
            if (batchIndex < batches.length - 1) {
              await sleep(500);
            }
          }
        }

        // 🚀 2.4 保存填写结果到缓存（如果有新的AI分析）
        if (unmatchedFields.length > 0 && allFillActions.length > cachedActions.length) {
          console.log('💾 保存AI分析结果到缓存...');
          await chrome.runtime.sendMessage({
            action: 'saveToCache',
            url: window.location.href,
            pageStructure: fullPageStructure,
            fillActions: allFillActions.filter(a => !cachedActions.includes(a)) // 只保存新的分析结果
          });
        }

        console.log('🎉 两阶段填写完成！');
        sendProgress('🎉 所有内容已填写完成！');

        // 开始监听用户修改
        (window as any).__learningMonitor.startMonitoring();
        console.log('✅ 学习监听已启动');

        sendResponse({ success: true });
      } catch (error: any) {
        console.error('❌ 自动填写失败:', error);
        sendResponse({
          success: false,
          error: error.message || String(error)
        });
      }
    })();

    return true; // 保持消息通道开放以支持异步响应
  }

  // 处理执行填写计划消息
  if (message.action === 'executeFillPlan') {
    (async () => {
      try {
        await (window as any).__smartFiller.executeFillPlan(message.plan);
        sendResponse({ success: true });
      } catch (error: any) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  }

  // 处理流式进度消息
  if (message.action === 'streamingProgress') {
    console.log('🌊 AI输出:', message.chunk);
    // 可以在这里实时显示到页面上
    return false; // 不需要响应
  }

  if (message.action === 'modifyContent') {
    (async () => {
      try {
        // 查找元素
        let element: HTMLElement | null = null;

        if (message.cssSelector) {
          element = document.querySelector(message.cssSelector);
        } else if (message.xpath) {
          const result = document.evaluate(message.xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
          element = result.singleNodeValue as HTMLElement;
        } else if (message.elementId) {
          element = document.getElementById(message.elementId) ||
                   document.querySelector(`[data-id="${message.elementId}"]`) ||
                   document.querySelector(`[name="${message.elementId}"]`);
        }

        if (!element) {
          throw new Error(`元素未找到: ${message.elementId || message.cssSelector || message.xpath}`);
        }

        // 执行操作（使用operation字段，如果没有则使用action）
        const operation = (message as any).operation || (message.action === 'modifyContent' ? 'fill' : message.action);
        if (operation === 'fill' || operation === 'modifyContent') {
          if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
            const input = element as HTMLInputElement | HTMLTextAreaElement;
            input.value = message.value;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
          } else {
            element.textContent = message.value;
            element.dispatchEvent(new Event('input', { bubbles: true }));
            element.dispatchEvent(new Event('change', { bubbles: true }));
          }
        } else if (operation === 'click') {
          (element as HTMLElement).click();
        }

        sendResponse({ success: true });
      } catch (error: any) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  }
});
