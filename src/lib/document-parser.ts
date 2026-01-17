/**
 * 文档解析器 - 支持 PDF 和 DOCX
 */

// 导入 PDF.js
import * as pdfjsLib from 'pdfjs-dist';

// 配置 PDF.js worker
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  // 使用扩展内的 worker 文件
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf.worker.min.js');
      console.log('✅ PDF.js Worker 路径已配置:', pdfjsLib.GlobalWorkerOptions.workerSrc);
    } else {
      // 如果 chrome.runtime 不可用，使用相对路径（popup 页面）
      pdfjsLib.GlobalWorkerOptions.workerSrc = '../pdf.worker.min.js';
      console.log('✅ PDF.js Worker 路径已配置（相对路径）:', pdfjsLib.GlobalWorkerOptions.workerSrc);
    }
  } catch (error) {
    console.warn('⚠️ 配置 PDF.js Worker 失败，使用相对路径:', error);
    pdfjsLib.GlobalWorkerOptions.workerSrc = '../pdf.worker.min.js';
  }
}

// 导入 Mammoth.js
import * as mammoth from 'mammoth';

/**
 * 清理文本中的无意义空格和格式问题
 * 主要处理PDF转换产生的格式问题
 */
function cleanText(text: string): string {
  return text
    // 1. 移除中文字符间的多余空格（PDF常见问题）
    //    例如："计 算 机 科 学" → "计算机科学"
    .replace(/([\u4e00-\u9fa5])\s+([\u4e00-\u9fa5])/g, '$1$2')

    // 2. 移除中文和英文/数字之间的多余空格（保留一个空格）
    //    例如："姓名 ：  张三" → "姓名：张三"
    .replace(/([\u4e00-\u9fa5])\s{2,}([a-zA-Z0-9])/g, '$1 $2')
    .replace(/([a-zA-Z0-9])\s{2,}([\u4e00-\u9fa5])/g, '$1 $2')

    // 3. 移除标点符号周围的多余空格
    //    例如："姓名 ： 张三" → "姓名：张三"
    .replace(/\s*([：:、，,。.；;！!？?])\s*/g, '$1')

    // 4. 合并连续的多个空格为一个（但保留必要的单个空格）
    //    例如："北京   大学" → "北京 大学"
    .replace(/[ \t]{2,}/g, ' ')

    // 5. 合并过多的换行（超过2个换行合并为2个）
    .replace(/\n{3,}/g, '\n\n')

    // 6. 移除行首行尾的空白
    .split('\n')
    .map(line => line.trim())
    .join('\n')

    // 7. 最后trim整个文本
    .trim();
}

/**
 * 解析PDF文件
 */
export async function parsePDF(file: File): Promise<string> {
  try {
    console.log(`📄 开始解析 PDF: ${file.name}, 大小: ${(file.size / 1024).toFixed(2)} KB`);
    
    console.log('✅ PDF.js 库已加载');
    
    const arrayBuffer = await file.arrayBuffer();
    console.log(`📦 PDF 文件已读取为 ArrayBuffer，大小: ${(arrayBuffer.byteLength / 1024).toFixed(2)} KB`);
    
    const loadingTask = pdfjsLib.getDocument({ 
      data: arrayBuffer,
      useSystemFonts: true,
      verbosity: 0 // 减少日志输出
    });
    const pdf = await loadingTask.promise;
    
    console.log(`📑 PDF 总页数: ${pdf.numPages}`);
    
    let text = '';
    
    // 遍历所有页面
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      
      const pageText = content.items
        .map((item: any) => item.str)
        .join(' ');
      
      console.log(`📄 第 ${i} 页提取的文本长度: ${pageText.length} 字符`);
      console.log(`📄 第 ${i} 页文本预览: ${pageText.substring(0, 200)}...`);
      
      text += pageText + '\n\n';
    }
    
    console.log(`✅ PDF 解析完成！总文本长度: ${text.length} 字符`);
    console.log(`📝 解析后的文本预览（前 500 字符）:\n${text.substring(0, 500)}`);

    if (text.trim().length === 0) {
      console.warn('⚠️ 警告：PDF 解析后文本为空！可能是扫描版 PDF 或加密 PDF');
    }

    // 🧹 清理文本中的无意义空格
    const cleanedText = cleanText(text);
    console.log(`🧹 文本清理完成，清理前: ${text.length} 字符，清理后: ${cleanedText.length} 字符`);

    return cleanedText;
  } catch (error) {
    console.error('❌ PDF 解析失败:', error);
    throw new Error(`PDF 解析失败: ${error}`);
  }
}

/**
 * 解析DOCX文件
 */
export async function parseDOCX(file: File): Promise<string> {
  try {
    console.log(`📄 开始解析 DOCX: ${file.name}, 大小: ${(file.size / 1024).toFixed(2)} KB`);
    
    console.log('✅ Mammoth.js 库已加载');
    
    const arrayBuffer = await file.arrayBuffer();
    console.log(`📦 DOCX 文件已读取为 ArrayBuffer，大小: ${(arrayBuffer.byteLength / 1024).toFixed(2)} KB`);
    
    const result = await mammoth.extractRawText({ arrayBuffer });
    
    console.log(`✅ DOCX 解析完成！文本长度: ${result.value.length} 字符`);
    console.log(`📝 解析后的文本预览（前 500 字符）:\n${result.value.substring(0, 500)}`);

    if (result.value.trim().length === 0) {
      console.warn('⚠️ 警告：DOCX 解析后文本为空！');
    }

    // 🧹 清理文本中的无意义空格
    const cleanedText = cleanText(result.value);
    console.log(`🧹 文本清理完成，清理前: ${result.value.length} 字符，清理后: ${cleanedText.length} 字符`);

    return cleanedText;
  } catch (error) {
    console.error('❌ DOCX 解析失败:', error);
    throw new Error(`DOCX 解析失败: ${error}`);
  }
}

/**
 * 解析文本文件
 */
export async function parseTextFile(file: File): Promise<string> {
  const text = await file.text();
  // 🧹 清理文本中的无意义空格
  return cleanText(text);
}

/**
 * 通用文档解析入口
 */
export async function parseDocument(file: File): Promise<{ name: string; type: string; content: string }> {
  let content = '';
  
  try {
    console.log(`🔍 开始解析文档: ${file.name}`);
    console.log(`   - 文件类型: ${file.type || '未知'}`);
    console.log(`   - 文件大小: ${(file.size / 1024).toFixed(2)} KB`);
    
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      console.log('📋 识别为 PDF 文件');
      content = await parsePDF(file);
    } else if (
      file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      file.name.toLowerCase().endsWith('.docx')
    ) {
      console.log('📋 识别为 DOCX 文件');
      content = await parseDOCX(file);
    } else if (file.type.startsWith('text/') || file.name.toLowerCase().endsWith('.txt')) {
      console.log('📋 识别为文本文件');
      content = await parseTextFile(file);
    } else {
      console.log('📋 尝试作为文本文件读取');
      content = await parseTextFile(file);
    }
    
    console.log(`✅ 文档 ${file.name} 解析完成，内容长度: ${content.length} 字符`);
    
    return {
      name: file.name,
      type: file.type,
      content
    };
  } catch (error) {
    console.error(`❌ 解析文件 ${file.name} 失败:`, error);
    throw error;
  }
}

/**
 * 批量解析文档
 */
export async function parseDocuments(files: File[]): Promise<Array<{ name: string; type: string; content: string }>> {
  const results = [];
  
  for (const file of files) {
    try {
      const parsed = await parseDocument(file);
      results.push(parsed);
    } catch (error) {
      console.error(`跳过文件 ${file.name}`);
    }
  }
  
  return results;
}
