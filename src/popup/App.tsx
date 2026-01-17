import React, { useState, useEffect } from 'react';
import { parseDocuments } from '../lib/document-parser';

type Status = 'idle' | 'initializing' | 'ready' | 'filling' | 'learning';

function App() {
  const [status, setStatus] = useState<Status>('idle');
  const [apiKey, setApiKey] = useState('');
  const [files, setFiles] = useState<FileList | null>(null);
  const [error, setError] = useState('');
  const [correctionsCount, setCorrectionsCount] = useState(0);
  const [showDebug, setShowDebug] = useState(false);
  const [knowledgeBaseInfo, setKnowledgeBaseInfo] = useState<any>(null);
  const [apiTestResult, setApiTestResult] = useState<string>('');
  const [showKnowledgeBaseModal, setShowKnowledgeBaseModal] = useState(false);
  const [knowledgeBaseData, setKnowledgeBaseData] = useState<any>(null);
  const [parsedDocsPreview, setParsedDocsPreview] = useState<Array<{ name: string; type: string; content: string }> | null>(null);
  const [showParsedPreview, setShowParsedPreview] = useState(false);
  const [fileInputKey, setFileInputKey] = useState(0); // 用于重置文件输入
  const [errorModal, setErrorModal] = useState<{ show: boolean; message: string }>({ show: false, message: '' });

  // 自动隐藏错误弹窗（5秒后）
  useEffect(() => {
    if (errorModal.show) {
      const timer = setTimeout(() => {
        setErrorModal({ show: false, message: '' });
      }, 5000); // 5秒后自动隐藏
      return () => clearTimeout(timer);
    }
  }, [errorModal.show]);
  const [apiUpdatePrompt, setApiUpdatePrompt] = useState('');
  const [isUpdatingViaAPI, setIsUpdatingViaAPI] = useState(false);
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string; timestamp: Date }>>([]);
  const [chatInput, setChatInput] = useState('');
  const [isChatting, setIsChatting] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const chatMessagesEndRef = React.useRef<HTMLDivElement>(null);
  const [lastPromptInfo, setLastPromptInfo] = useState<any>(null);
  const [fillProgress, setFillProgress] = useState<string>('');
  const [useFlashFirst, setUseFlashFirst] = useState<boolean>(true); // 默认开启，优先使用flash
  
  // 加载设置
  useEffect(() => {
    chrome.storage.local.get(['useFlashFirst'], (result) => {
      if (result.useFlashFirst !== undefined) {
        setUseFlashFirst(result.useFlashFirst);
      } else {
        // 默认开启
        setUseFlashFirst(true);
        chrome.storage.local.set({ useFlashFirst: true });
      }
    });
  }, []);
  
  // 保存设置
  const handleToggleFlashFirst = async (checked: boolean) => {
    setUseFlashFirst(checked);
    await chrome.storage.local.set({ useFlashFirst: checked });
  };
  
  // 监听进度消息
  useEffect(() => {
    const handleProgressMessage = (message: any) => {
      if (message.action === 'fillProgress') {
        setFillProgress(message.message);
      }
    };
    
    chrome.runtime.onMessage.addListener(handleProgressMessage);
    return () => {
      chrome.runtime.onMessage.removeListener(handleProgressMessage);
    };
  }, []);
  
  // 自动滚动到底部
  useEffect(() => {
    if (chatMessagesEndRef.current) {
      chatMessagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, isChatting]);
  
  // 检查初始化状态
  useEffect(() => {
    console.log('🎯 Popup 组件已加载');
    checkStatus();
    loadApiKey();
  }, []);
  
  // 定时检查修改数量
  useEffect(() => {
    if (status === 'ready') {
      const timer = setInterval(checkCorrectionsCount, 1000);
      return () => clearInterval(timer);
    }
  }, [status]);
  
  const checkStatus = async () => {
    try {
      console.log('🔍 检查初始化状态...');
      const response = await chrome.runtime.sendMessage({ action: 'status' });
      console.log('📥 状态响应:', response);
      if (response && response.success && response.initialized) {
        console.log('✅ 知识库已初始化');
        setStatus('ready');
        setKnowledgeBaseInfo(response.knowledgeBasePreview);
      } else {
        console.log('ℹ️ 知识库未初始化');
        setKnowledgeBaseInfo(null);
      }
    } catch (error) {
      console.error('❌ 检查状态失败:', error);
      setError(`检查状态失败: ${error}`);
    }
  };
  
  const handleTestAPI = async () => {
    if (!apiKey.trim()) {
      setError('请输入 API Key');
      return;
    }
    
    setApiTestResult('测试中...');
    setError('');
    
    try {
      console.log('🧪 测试 API 连接...');
      const response = await chrome.runtime.sendMessage({ 
        action: 'testAPI',
        apiKey: apiKey.trim()
      });
      
      console.log('📥 API 测试响应:', response);
      
      if (response && response.success) {
        setApiTestResult(`✅ 成功！\n响应: ${response.response}`);
      } else {
        setApiTestResult(`❌ 失败: ${response?.error || '未知错误'}`);
      }
    } catch (error: any) {
      console.error('❌ API 测试异常:', error);
      setApiTestResult(`❌ 异常: ${error.message || String(error)}`);
    }
  };
  
  const handleViewKnowledgeBase = async () => {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'getKnowledgeBase' });
      if (response && response.success) {
        console.log('📚 知识库内容:', response.knowledgeBase);
        setKnowledgeBaseData(response.knowledgeBase);
        setShowKnowledgeBaseModal(true);
      }
    } catch (error: any) {
      setError(`获取知识库失败: ${error.message}`);
    }
  };
  
  const handleDownloadPrompt = async () => {
    try {
      const result = await chrome.storage.local.get(['lastPrompt']);
      if (result.lastPrompt) {
        const promptData = result.lastPrompt;
        const blob = new Blob([promptData.content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `prompt-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setError('✅ Prompt已下载');
        setTimeout(() => setError(''), 3000);
      } else {
        setError('❌ 没有找到保存的prompt');
      }
    } catch (error: any) {
      setError(`下载失败: ${error.message}`);
    }
  };
  
  const handleCheckPrompt = async () => {
    try {
      const result = await chrome.storage.local.get(['lastPrompt']);
      if (result.lastPrompt) {
        setLastPromptInfo(result.lastPrompt);
      } else {
        setLastPromptInfo(null);
        setError('没有找到保存的prompt');
      }
    } catch (error: any) {
      setError(`检查失败: ${error.message}`);
    }
  };
  
  const handleChatWithAI = async () => {
    if (!chatInput.trim()) {
      return;
    }
    
    const userMessage = chatInput.trim();
    setChatInput('');
    setIsChatting(true);
    
    // 添加用户消息到对话历史
    const newUserMessage = { role: 'user' as const, content: userMessage, timestamp: new Date() };
    setChatMessages(prev => [...prev, newUserMessage]);
    
    try {
      console.log('🤖 与AI对话:', userMessage);
      
      // 获取当前标签页信息
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      const response = await chrome.runtime.sendMessage({
        action: 'chatWithAI',
        message: userMessage,
        tabId: tab?.id
      });
      
      if (!response || !response.success) {
        throw new Error(response?.error || '对话失败');
      }
      
      console.log('✅ AI响应:', response.response);
      
      // 添加AI响应到对话历史
      const aiMessage = { 
        role: 'assistant' as const, 
        content: response.response, 
        timestamp: new Date() 
      };
      setChatMessages(prev => [...prev, aiMessage]);
      
      // 如果知识库被更新，刷新状态
      if (response.knowledgeBaseUpdated) {
        await checkStatus();
        if (showKnowledgeBaseModal) {
          await handleViewKnowledgeBase();
        }
      }
      
      // 如果AI建议了页面操作，显示提示
      if (response.suggestedActions) {
        console.log('💡 AI建议的操作:', response.suggestedActions);
      }
      
    } catch (error: any) {
      console.error('❌ AI对话失败:', error);
      const errorMessage = { 
        role: 'assistant' as const, 
        content: `❌ 错误: ${error.message || String(error)}`, 
        timestamp: new Date() 
      };
      setChatMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsChatting(false);
    }
  };
  
  const handleShowLearningResult = async (learningSummary: string) => {
    // 显示学习结果并允许进一步对话
    setShowChat(true);
    setChatMessages([{
      role: 'assistant',
      content: `🎓 学习完成！\n\n${learningSummary}\n\n你可以继续与我对话，询问更多信息或进行其他操作。`,
      timestamp: new Date()
    }]);
  };
  
  const handleSaveKnowledgeBase = async () => {
    try {
      const response = await chrome.runtime.sendMessage({ 
        action: 'saveKnowledgeBase',
        knowledgeBase: knowledgeBaseData
      });
      
      if (response && response.success) {
        alert('✅ 知识库已保存！');
        setShowKnowledgeBaseModal(false);
        // 刷新状态
        checkStatus();
      } else {
        throw new Error(response?.error || '保存失败');
      }
    } catch (error: any) {
      setError(`保存知识库失败: ${error.message}`);
    }
  };
  
  const loadApiKey = async () => {
    const result = await chrome.storage.local.get(['apiKey']);
    if (result.apiKey) {
      setApiKey(result.apiKey);
    }
  };
  
  const checkCorrectionsCount = async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab.id) return;
      
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'getCorrectionsCount' });
      if (response?.count !== undefined) {
        setCorrectionsCount(response.count);
      }
    } catch (error) {
      // 忽略错误（页面可能未加载content script）
    }
  };
  
  const handleInit = async () => {
    if (!apiKey.trim()) {
      setError('请输入 API Key');
      return;
    }
    
    if (!files || files.length === 0) {
      setError('请上传至少一个文档');
      return;
    }
    
    setStatus('initializing');
    setError('');
    
    try {
      console.log('🚀 开始初始化...');
      console.log('📁 文件数量:', files.length);
      
      // 解析文档
      const fileArray = Array.from(files);
      console.log('📄 开始解析文档...');
      const parsedDocs = await parseDocuments(fileArray);
      console.log('✅ 文档解析完成，成功解析:', parsedDocs.length, '个文件');
      
      if (parsedDocs.length === 0) {
        throw new Error('没有成功解析的文档');
      }
      
      // 保存解析结果供预览
      setParsedDocsPreview(parsedDocs);
      
      // 显示解析预览（让用户确认后再初始化）
      setShowParsedPreview(true);
      setStatus('idle'); // 保持 idle 状态，等待用户确认
      
      // 注意：不再自动初始化，而是等待用户在预览弹窗中点击"确认并初始化"
    } catch (error: any) {
      console.error('❌ 初始化异常:', error);
      setStatus('idle');
      setError(error.message || '初始化失败: ' + String(error));
    }
  };
  
  const handleAutoFill = async () => {
    setStatus('filling');
    setError('');
    setFillProgress('🔍 正在扫描页面，看看有什么好填的...');
    
    try {
      // 先检查知识库是否已初始化
      setFillProgress('📚 检查知识库状态...');
      const statusResponse = await chrome.runtime.sendMessage({ action: 'status' });
      if (!statusResponse || !statusResponse.success || !statusResponse.initialized) {
        throw new Error('请先初始化知识库！请上传简历文档并点击"初始化知识库"按钮。');
      }
      
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      if (!tab.id) {
        throw new Error('无法获取当前标签页');
      }
      
      // 检查是否是特殊页面（无法注入 content script）
      if (tab.url?.startsWith('chrome://') || 
          tab.url?.startsWith('edge://') || 
          tab.url?.startsWith('about:') ||
          tab.url?.startsWith('chrome-extension://')) {
        throw new Error('当前页面不支持自动填写功能，请打开普通网页');
      }
      
      console.log('🚀 开始智能填写流程...');
      console.log('📄 当前页面:', tab.url);
      setFillProgress('🌐 连接页面中，准备大展身手...');
      
      // 先尝试发送消息（content scripts 可能已经通过 manifest 加载）
      let response: any = null;
      let lastError: any = null;
      let needsInjection = false;
      
      try {
        console.log('📤 尝试发送消息...');
        setFillProgress('💬 正在和页面打招呼...');
        response = await chrome.tabs.sendMessage(tab.id, {
          action: 'autoFill'
        });
        console.log('✅ 消息发送成功');
      } catch (error: any) {
        lastError = error;
        console.warn('⚠️ 消息发送失败，尝试注入 content scripts:', error.message);
        needsInjection = true;
      }
      
      // 如果消息发送失败，尝试注入 content scripts
      if (needsInjection) {
        try {
          console.log('📦 正在注入 content scripts...');
          setFillProgress('🔧 正在安装小助手到页面...');
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: [
              'content/dom-extractor.js',
              'content/smart-filler.js',
              'content/learning-monitor.js'
            ]
          });
          console.log('✅ Content scripts 已注入');
          setFillProgress('⏳ 等待小助手就位...');
          
          // 等待 scripts 加载完成并初始化
          await new Promise(resolve => setTimeout(resolve, 1000));
          
          // 重试发送消息
          console.log('📤 重试发送消息...');
          try {
            response = await chrome.tabs.sendMessage(tab.id, {
              action: 'autoFill'
            });
            console.log('✅ 消息发送成功，响应:', response);
          } catch (retryError: any) {
            console.error('❌ 重试发送消息失败:', retryError);
            throw new Error(`无法连接到页面脚本: ${retryError.message || '未知错误'}`);
          }
        } catch (injectError: any) {
          console.error('❌ 注入失败:', injectError);
          throw new Error(`无法注入页面脚本: ${injectError.message || '未知错误'}`);
        }
      }
      
      if (!response) {
        throw new Error(`无法连接到页面脚本: ${lastError?.message || '未知错误'}`);
      }
      
      console.log('📥 填写响应:', response);
      
      if (!response || !response.success) {
        const errorMsg = response?.error || '填写失败，请检查控制台日志';
        console.error('❌ 填写失败:', errorMsg);
        setFillProgress('');
        throw new Error(errorMsg);
      }
      
      console.log('✅ 填写完成！');
      setFillProgress('🎉 搞定！所有字段都填好啦～');
      setTimeout(() => {
        setFillProgress('');
      }, 2000);
      setStatus('ready');
    } catch (error: any) {
      console.error('❌ 填写异常:', error);
      setStatus('ready');
      setFillProgress('');
      const errorMessage = error.message || String(error);
      setError(errorMessage);
      
      // 显示错误弹窗（显示原始错误信息）
      setErrorModal({
        show: true,
        message: errorMessage
      });
    }
  };
  
  const handleLearn = async () => {
    setStatus('learning');
    setError('');
    setFillProgress('🧠 开始学习过程...');

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      if (!tab.id) {
        throw new Error('无法获取当前标签页');
      }

      let learnResponse: any;
      let summary: string;

      // 如果有修改记录，优先从修改记录学习
      if (correctionsCount > 0) {
        setFillProgress(`📝 发现 ${correctionsCount} 个修改，正在学习...`);

        // 获取所有修改记录
        const correctionsResponse = await chrome.tabs.sendMessage(tab.id, {
          action: 'getCorrections'
        });

        if (!correctionsResponse?.corrections) {
          throw new Error('无法获取修改记录');
        }

        setFillProgress('🤖 AI正在分析你的修改模式...');

        // 发送给后台学习
        learnResponse = await chrome.runtime.sendMessage({
          action: 'learn',
          corrections: correctionsResponse.corrections
        });

        if (!learnResponse.success) {
          throw new Error(learnResponse.error || '学习失败');
        }

        setFillProgress('💾 正在保存学习结果到知识库...');

        // 清空修改记录
        await chrome.tabs.sendMessage(tab.id, { action: 'clearCorrections' });
        setCorrectionsCount(0);

        summary = learnResponse.learning?.summary || '已学习你的修改偏好';
      } else {
        setFillProgress('🔍 正在提取页面表单内容...');

        // 没有修改记录，从页面表单直接学习
        // 确保 content script 已加载
        let retries = 3;
        let pageStructure: any = null;
        
        while (retries > 0 && !pageStructure) {
          try {
            const structureResponse = await chrome.tabs.sendMessage(tab.id, { 
              action: 'extractPageStructure' 
            });
            
            if (structureResponse?.pageStructure) {
              pageStructure = structureResponse.pageStructure;
            } else {
              throw new Error('无法获取页面结构');
            }
          } catch (error: any) {
            console.log(`⚠️ 获取页面结构失败，尝试注入 content script... (剩余 ${retries} 次)`);
            
            // 尝试注入 content script
            try {
              await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                files: ['content/dom-extractor.js']
              });
              await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                files: ['content/learning-monitor.js']
              });
              
              // 等待一下让脚本加载
              await new Promise(resolve => setTimeout(resolve, 500));
            } catch (injectError) {
              console.error('❌ 注入 content script 失败:', injectError);
            }
            
            retries--;
            if (retries > 0) {
              await new Promise(resolve => setTimeout(resolve, 1000));
            } else {
              throw new Error('无法连接到页面脚本，请刷新页面后重试');
            }
          }
        }
        
        if (!pageStructure) {
          throw new Error('无法获取页面结构');
        }

        setFillProgress('🤖 AI正在智能提取表单中的信息...');

        // 发送给后台学习
        learnResponse = await chrome.runtime.sendMessage({
          action: 'learnFromPage',
          pageStructure: pageStructure
        });

        if (!learnResponse.success) {
          throw new Error(learnResponse.error || '学习失败');
        }

        setFillProgress('💾 正在保存新发现的信息到知识库...');
        summary = learnResponse.learning?.summary || '已学习页面表单信息';
      }
      
      // 显示学习结果并允许进一步对话
      await handleShowLearningResult(summary);
      
      // 同时在页面上显示通知
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (summary: string) => {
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
            font-family: sans-serif;
            max-width: 350px;
          `;
          notice.innerHTML = `
            <div style="font-size: 16px; font-weight: bold; margin-bottom: 8px;">🎓 学习完成</div>
            <div style="font-size: 14px;">${summary}</div>
          `;
          document.body.appendChild(notice);
          setTimeout(() => notice.remove(), 5000);
        },
        args: [summary]
      });
      
      setStatus('ready');
    } catch (error: any) {
      setStatus('ready');
      setError(error.message || '学习失败');
    }
  };
  
  // 重新上传文档
  const handleReupload = () => {
    setFiles(null);
    setFileInputKey(prev => prev + 1); // 重置文件输入
    setParsedDocsPreview(null);
    setShowParsedPreview(false);
    setStatus('idle');
    setError('');
  };
  
  // 确认使用当前解析结果
  const handleConfirmParsedDocs = async () => {
    if (!parsedDocsPreview || parsedDocsPreview.length === 0) {
      setError('没有可用的解析结果');
      return;
    }

    if (!apiKey.trim()) {
      setError('请输入 API Key');
      return;
    }

    setStatus('initializing');
    setError('');
    setShowParsedPreview(false);
    setFillProgress('📤 正在发送文档给AI进行学习...');

    try {
      console.log('📤 使用解析结果重新初始化...');

      setFillProgress('🤖 AI正在理解你的简历内容...');

      const response = await chrome.runtime.sendMessage({
        action: 'init',
        apiKey,
        fileContents: parsedDocsPreview
      });

      console.log('📥 初始化响应:', response);

      setFillProgress('💾 正在保存知识库...');

      if (response && response.success) {
        console.log('✅ 初始化成功！');
        setStatus('ready');
        setFillProgress('✅ 知识库初始化完成！');
        await chrome.storage.local.set({ apiKey });
        await checkStatus();

        // 3秒后清空进度消息
        setTimeout(() => setFillProgress(''), 3000);
      } else {
        const errorMsg = response?.error || '初始化失败';
        console.error('❌ 初始化失败:', errorMsg);
        throw new Error(errorMsg);
      }
    } catch (error: any) {
      console.error('❌ 初始化异常:', error);
      setStatus('idle');
      setError(error.message || '初始化失败: ' + String(error));
    }
  };
  
  return (
    <div style={{
      padding: '0',
      background: 'linear-gradient(135deg, #0f0c29, #302b63, #24243e)',
      minHeight: '500px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    }}>
      <div style={{
        background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        color: 'white',
        padding: '24px 20px',
        position: 'relative',
        overflow: 'hidden',
        borderBottom: '3px solid rgba(102, 126, 234, 0.3)',
        boxShadow: '0 4px 20px rgba(0,0,0,0.3)'
      }}>
        {/* Animated background effect */}
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'linear-gradient(45deg, transparent 30%, rgba(255,255,255,0.1) 50%, transparent 70%)',
          backgroundSize: '200% 200%',
          animation: 'gradient-shift 3s ease infinite',
          pointerEvents: 'none'
        }} />

        <div style={{ position: 'relative', zIndex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '8px' }}>
            <div style={{
              fontSize: '32px',
              marginRight: '12px',
              filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.3))'
            }}>🤖</div>
            <h1 style={{
              fontSize: '26px',
              margin: 0,
              fontWeight: 'bold',
              textShadow: '0 2px 10px rgba(0,0,0,0.3)',
              letterSpacing: '0.5px'
            }}>
              AI 简历填写助手
            </h1>
          </div>
          <p style={{
            fontSize: '13px',
            opacity: 0.95,
            margin: 0,
            fontWeight: '400',
            letterSpacing: '0.3px',
            textShadow: '0 1px 3px rgba(0,0,0,0.2)'
          }}>
            ⚡ Powered by Gemini 2.5 Pro - 智能自动填写
          </p>
        </div>
      </div>

      {status === 'idle' && (
        <div style={{ padding: '20px' }}>
          <div style={{ marginBottom: '18px' }}>
            <label style={{
              display: 'block',
              marginBottom: '10px',
              fontSize: '14px',
              fontWeight: '600',
              color: '#e0e0e0',
              letterSpacing: '0.5px',
              textTransform: 'uppercase'
            }}>
              🔑 Gemini API Key
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIza..."
              style={{
                width: '100%',
                padding: '12px 16px',
                border: '2px solid rgba(102, 126, 234, 0.3)',
                borderRadius: '10px',
                fontSize: '14px',
                background: 'rgba(255, 255, 255, 0.05)',
                color: '#ffffff',
                backdropFilter: 'blur(10px)',
                transition: 'all 0.3s ease',
                boxShadow: '0 4px 15px rgba(0,0,0,0.2)'
              }}
              onFocus={(e) => {
                e.currentTarget.style.border = '2px solid rgba(102, 126, 234, 0.8)';
                e.currentTarget.style.boxShadow = '0 0 20px rgba(102, 126, 234, 0.4)';
              }}
              onBlur={(e) => {
                e.currentTarget.style.border = '2px solid rgba(102, 126, 234, 0.3)';
                e.currentTarget.style.boxShadow = '0 4px 15px rgba(0,0,0,0.2)';
              }}
            />
          </div>

          <div style={{ marginBottom: '18px' }}>
            <label style={{
              display: 'block',
              marginBottom: '10px',
              fontSize: '14px',
              fontWeight: '600',
              color: '#e0e0e0',
              letterSpacing: '0.5px',
              textTransform: 'uppercase'
            }}>
              📄 上传文档 (PDF/DOCX/TXT)
            </label>
            <input
              key={fileInputKey}
              type="file"
              multiple
              accept=".pdf,.docx,.txt"
              onChange={(e) => setFiles(e.target.files)}
              style={{
                width: '100%',
                padding: '12px 16px',
                border: '2px solid rgba(102, 126, 234, 0.3)',
                borderRadius: '10px',
                fontSize: '14px',
                background: 'rgba(255, 255, 255, 0.05)',
                color: '#ffffff',
                backdropFilter: 'blur(10px)',
                cursor: 'pointer',
                transition: 'all 0.3s ease',
                boxShadow: '0 4px 15px rgba(0,0,0,0.2)'
              }}
            />
            {files && (
              <p style={{
                fontSize: '12px',
                color: '#a0a0a0',
                marginTop: '8px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <span style={{ color: '#667eea' }}>✓</span>
                已选择 {files.length} 个文件
              </p>
            )}
          </div>

          <button
            onClick={handleInit}
            style={{
              width: '100%',
              padding: '14px',
              background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
              color: 'white',
              border: 'none',
              borderRadius: '12px',
              fontSize: '16px',
              fontWeight: 'bold',
              cursor: 'pointer',
              transition: 'all 0.3s ease',
              boxShadow: '0 6px 20px rgba(102, 126, 234, 0.4)',
              textTransform: 'uppercase',
              letterSpacing: '1px',
              position: 'relative',
              overflow: 'hidden'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = 'translateY(-2px)';
              e.currentTarget.style.boxShadow = '0 8px 25px rgba(102, 126, 234, 0.6)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 6px 20px rgba(102, 126, 234, 0.4)';
            }}
          >
            <span style={{ position: 'relative', zIndex: 1 }}>🚀 初始化知识库</span>
          </button>
        </div>
      )}

      {status === 'initializing' && (
        <div style={{ textAlign: 'center', padding: '50px 20px' }}>
          <div style={{
            width: '60px',
            height: '60px',
            border: '4px solid rgba(102, 126, 234, 0.2)',
            borderTop: '4px solid #667eea',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            margin: '0 auto 20px',
            boxShadow: '0 0 30px rgba(102, 126, 234, 0.5)',
            position: 'relative'
          }}>
            <div style={{
              position: 'absolute',
              width: '50px',
              height: '50px',
              border: '3px solid rgba(118, 75, 162, 0.2)',
              borderBottom: '3px solid #764ba2',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite reverse',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)'
            }} />
          </div>
          <p style={{
            fontSize: '16px',
            color: '#e0e0e0',
            fontWeight: '600',
            marginBottom: '8px',
            letterSpacing: '0.5px'
          }}>
            🧠 Gemini 正在学习你的文档...
          </p>
          <p style={{
            fontSize: '13px',
            color: '#a0a0a0',
            marginTop: '8px',
            letterSpacing: '0.3px'
          }}>
            ⏱️ 这可能需要 10-30 秒
          </p>
        </div>
      )}

      {status === 'ready' && (
        <div style={{ padding: '20px' }}>
          <div style={{
            background: 'linear-gradient(135deg, rgba(102, 255, 178, 0.15), rgba(76, 209, 55, 0.15))',
            border: '2px solid rgba(76, 209, 55, 0.4)',
            padding: '18px',
            borderRadius: '12px',
            marginBottom: '18px',
            boxShadow: '0 4px 15px rgba(76, 209, 55, 0.2)',
            backdropFilter: 'blur(10px)'
          }}>
            <div style={{
              fontSize: '16px',
              color: '#66ffb2',
              fontWeight: 'bold',
              marginBottom: '10px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <span>✅</span>
              <span>知识库已就绪</span>
            </div>
            {knowledgeBaseInfo && (
              <div style={{
                fontSize: '12px',
                color: '#a0e0c0',
                opacity: 0.9,
                display: 'flex',
                gap: '12px',
                flexWrap: 'wrap'
              }}>
                <span>📄 文档数: {knowledgeBaseInfo.documentsCount}</span>
                <span>|</span>
                <span>📚 结构化数据: {knowledgeBaseInfo.hasStructuredData ? '✅' : '❌'}</span>
                <span>|</span>
                <span>🎓 学习记录: {knowledgeBaseInfo.learningHistoryCount}</span>
              </div>
            )}
          </div>

          <button
            onClick={handleReupload}
            style={{
              width: '100%',
              padding: '12px',
              background: 'rgba(108, 117, 125, 0.2)',
              color: '#e0e0e0',
              border: '2px solid rgba(108, 117, 125, 0.3)',
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: '600',
              cursor: 'pointer',
              marginBottom: '15px',
              transition: 'all 0.3s',
              backdropFilter: 'blur(10px)',
              boxShadow: '0 4px 15px rgba(0,0,0,0.2)'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(108, 117, 125, 0.3)';
              e.currentTarget.style.border = '2px solid rgba(108, 117, 125, 0.5)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(108, 117, 125, 0.2)';
              e.currentTarget.style.border = '2px solid rgba(108, 117, 125, 0.3)';
            }}
          >
            📄 重新上传文档
          </button>

          <div style={{
            marginBottom: '15px',
            padding: '12px',
            background: 'rgba(102, 126, 234, 0.1)',
            border: '2px solid rgba(102, 126, 234, 0.3)',
            borderRadius: '10px',
            backdropFilter: 'blur(10px)'
          }}>
            <button
              onClick={() => setShowDebug(!showDebug)}
              style={{
                width: '100%',
                padding: '10px',
                background: showDebug ? 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' : 'rgba(255, 255, 255, 0.05)',
                color: showDebug ? 'white' : '#e0e0e0',
                border: showDebug ? 'none' : '2px solid rgba(102, 126, 234, 0.3)',
                borderRadius: '8px',
                fontSize: '14px',
                cursor: 'pointer',
                fontWeight: 'bold',
                transition: 'all 0.3s ease',
                boxShadow: showDebug ? '0 4px 15px rgba(102, 126, 234, 0.4)' : 'none'
              }}
            >
              🔧 {showDebug ? '隐藏' : '显示'}调试面板
            </button>
          </div>

          {showDebug && (
            <div style={{
              marginBottom: '15px',
              padding: '15px',
              background: 'rgba(255, 255, 255, 0.03)',
              border: '2px solid rgba(102, 126, 234, 0.3)',
              borderRadius: '10px',
              backdropFilter: 'blur(10px)',
              boxShadow: '0 4px 15px rgba(0,0,0,0.2)'
            }}>
              <h3 style={{
                fontSize: '14px',
                marginBottom: '15px',
                color: '#667eea',
                marginTop: 0,
                fontWeight: 'bold',
                letterSpacing: '0.5px'
              }}>
                🧪 调试工具
              </h3>
              
              {/* 模型选择开关 */}
              <div style={{ 
                marginBottom: '15px', 
                padding: '10px', 
                background: '#f8f9fa', 
                borderRadius: '6px',
                border: '1px solid #dee2e6'
              }}>
                <label style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: '500'
                }}>
                  <input
                    type="checkbox"
                    checked={useFlashFirst}
                    onChange={(e) => handleToggleFlashFirst(e.target.checked)}
                    style={{
                      marginRight: '8px',
                      width: '18px',
                      height: '18px',
                      cursor: 'pointer'
                    }}
                  />
                  <span>⚡ 优先使用 Flash 模型（更快，跳过 2.5-pro）</span>
                </label>
                <div style={{ 
                  marginTop: '5px', 
                  fontSize: '12px', 
                  color: '#6c757d',
                  marginLeft: '26px'
                }}>
                  {useFlashFirst 
                    ? '✅ 将直接从 gemini-2.5-flash 开始，速度更快' 
                    : '⚠️ 将从 gemini-2.5-pro 开始，速度较慢'}
                </div>
              </div>
              
              <div style={{ marginBottom: '10px' }}>
                <button
                  onClick={handleTestAPI}
                  style={{
                    width: '100%',
                    padding: '10px',
                    background: '#28a745',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    fontSize: '14px',
                    cursor: 'pointer',
                    marginBottom: '8px'
                  }}
                >
                  🧪 测试 API 连接
                </button>
                {apiTestResult && (
                  <div style={{
                    padding: '10px',
                    background: '#f8f9fa',
                    border: '1px solid #dee2e6',
                    borderRadius: '6px',
                    fontSize: '12px',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    maxHeight: '150px',
                    overflow: 'auto'
                  }}>
                    {apiTestResult}
                  </div>
                )}
              </div>
              
              <div style={{ marginBottom: '10px' }}>
                <button
                  onClick={handleViewKnowledgeBase}
                  style={{
                    width: '100%',
                    padding: '10px',
                    background: '#17a2b8',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    fontSize: '14px',
                    cursor: 'pointer',
                    marginBottom: '8px'
                  }}
                >
                  📚 查看/编辑知识库
                </button>
              </div>
              
              <div style={{ marginBottom: '10px' }}>
                <button
                  onClick={handleCheckPrompt}
                  style={{
                    width: '100%',
                    padding: '10px',
                    background: '#ff9800',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    fontSize: '14px',
                    cursor: 'pointer',
                    marginBottom: '8px'
                  }}
                >
                  📋 检查最后Prompt
                </button>
                {lastPromptInfo && (
                  <div style={{
                    padding: '10px',
                    background: '#fff3cd',
                    border: '1px solid #ffc107',
                    borderRadius: '6px',
                    fontSize: '12px',
                    marginBottom: '8px'
                  }}>
                    <div><strong>大小:</strong> {(lastPromptInfo.size / 1024).toFixed(2)} KB ({lastPromptInfo.size} 字节)</div>
                    <div><strong>表单字段:</strong> {lastPromptInfo.formElementsCount}</div>
                    <div><strong>知识库字段:</strong> {lastPromptInfo.knowledgeBaseKeys?.join(', ')}</div>
                    <div><strong>时间:</strong> {new Date(lastPromptInfo.timestamp).toLocaleString()}</div>
                    <button
                      onClick={handleDownloadPrompt}
                      style={{
                        width: '100%',
                        padding: '8px',
                        background: '#28a745',
                        color: 'white',
                        border: 'none',
                        borderRadius: '4px',
                        fontSize: '12px',
                        cursor: 'pointer',
                        marginTop: '8px'
                      }}
                    >
                      ⬇️ 下载Prompt文件
                    </button>
                  </div>
                )}
              </div>
              
              <div>
                <button
                  onClick={() => setShowChat(!showChat)}
                  style={{
                    width: '100%',
                    padding: '10px',
                    background: '#9c27b0',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    fontSize: '14px',
                    cursor: 'pointer',
                    fontWeight: 'bold',
                    marginBottom: '8px'
                  }}
                >
                  {showChat ? '💬 隐藏对话' : '💬 与 AI 对话'}
                </button>
              </div>
            </div>
          )}
          
          {showChat && (
            <div style={{
              marginBottom: '15px',
              padding: '15px',
              background: '#fff',
              border: '2px solid #9c27b0',
              borderRadius: '8px',
              maxHeight: '500px',
              display: 'flex',
              flexDirection: 'column'
            }}>
              <h3 style={{ fontSize: '14px', marginBottom: '10px', color: '#9c27b0', marginTop: 0 }}>
                💬 与 AI 对话
              </h3>
              
              <div style={{
                flex: 1,
                overflowY: 'auto',
                marginBottom: '10px',
                padding: '10px',
                background: '#f8f9fa',
                borderRadius: '6px',
                minHeight: '200px',
                maxHeight: '300px',
                border: '1px solid #dee2e6'
              }}>
                {chatMessages.length === 0 ? (
                  <div style={{ color: '#666', fontSize: '12px', textAlign: 'center', padding: '20px' }}>
                    开始对话吧！你可以：
                    <br />• 询问知识库信息
                    <br />• 更新个人信息
                    <br />• 指导当前页面填写
                    <br />• 查看学习历史
                  </div>
                ) : (
                  <>
                    {chatMessages.map((msg, idx) => (
                      <div
                        key={idx}
                        style={{
                          marginBottom: '12px',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start'
                        }}
                      >
                        <div style={{
                          padding: '8px 12px',
                          borderRadius: '8px',
                          maxWidth: '85%',
                          background: msg.role === 'user' ? '#9c27b0' : '#e9ecef',
                          color: msg.role === 'user' ? 'white' : '#333',
                          fontSize: '12px',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          lineHeight: '1.5'
                        }}>
                          {msg.content}
                        </div>
                        <div style={{
                          fontSize: '10px',
                          color: '#999',
                          marginTop: '4px',
                          paddingLeft: msg.role === 'user' ? '0' : '4px',
                          paddingRight: msg.role === 'user' ? '4px' : '0'
                        }}>
                          {msg.timestamp.toLocaleTimeString()}
                        </div>
                      </div>
                    ))}
                    <div ref={chatMessagesEndRef} />
                  </>
                )}
                {isChatting && (
                  <div style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#e9ecef',
                    color: '#666',
                    fontSize: '12px',
                    display: 'inline-block',
                    marginBottom: '12px'
                  }}>
                    AI 正在思考...
                  </div>
                )}
              </div>
              
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyPress={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !isChatting) {
                      e.preventDefault();
                      handleChatWithAI();
                    }
                  }}
                  placeholder="输入消息... (Enter发送)"
                  disabled={isChatting}
                  style={{
                    flex: 1,
                    padding: '8px',
                    border: '1px solid #ddd',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'inherit'
                  }}
                />
                <button
                  onClick={handleChatWithAI}
                  disabled={!chatInput.trim() || isChatting}
                  style={{
                    padding: '8px 16px',
                    background: chatInput.trim() && !isChatting ? '#9c27b0' : '#ccc',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    fontSize: '12px',
                    cursor: chatInput.trim() && !isChatting ? 'pointer' : 'not-allowed',
                    fontWeight: 'bold'
                  }}
                >
                  {isChatting ? '⏳' : '发送'}
                </button>
              </div>
            </div>
          )}
          
          <button
            onClick={handleAutoFill}
            style={{
              width: '100%',
              padding: '15px',
              background: '#28a745',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              fontSize: '16px',
              fontWeight: 'bold',
              cursor: 'pointer',
              marginBottom: '12px',
              transition: 'all 0.3s'
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = '#218838'}
            onMouseLeave={(e) => e.currentTarget.style.background = '#28a745'}
          >
            🚀 一键智能填写
          </button>
          
          <button
            onClick={handleLearn}
            disabled={status !== 'ready'}
            style={{
              width: '100%',
              padding: '15px',
              background: status === 'ready' ? '#FF9800' : '#ccc',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              fontSize: '16px',
              fontWeight: 'bold',
              cursor: status === 'ready' ? 'pointer' : 'not-allowed',
              transition: 'all 0.3s',
              position: 'relative'
            }}
            onMouseEnter={(e) => {
              if (status === 'ready') {
                e.currentTarget.style.background = '#F57C00';
              }
            }}
            onMouseLeave={(e) => {
              if (status === 'ready') {
                e.currentTarget.style.background = '#FF9800';
              }
            }}
          >
            🎓 一键学习
            {correctionsCount > 0 && (
              <span style={{
                position: 'absolute',
                right: '15px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'white',
                color: '#FF9800',
                borderRadius: '12px',
                padding: '2px 8px',
                fontSize: '14px',
                fontWeight: 'bold'
              }}>
                {correctionsCount}
              </span>
            )}
          </button>
          
          <div style={{
            marginTop: '20px',
            padding: '15px',
            background: 'white',
            borderRadius: '8px',
            border: '1px solid #e0e0e0'
          }}>
            <div style={{ fontSize: '12px', color: '#666', lineHeight: '1.6' }}>
              <p><strong>💡 使用提示:</strong></p>
              <ul style={{ paddingLeft: '20px', marginTop: '8px' }}>
                <li>点击"一键智能填写"自动填充表单</li>
                <li>手动修改任何不满意的内容</li>
                <li>修改完成后点击"一键学习"</li>
                <li>AI 会记住你的偏好，下次更准确</li>
              </ul>
            </div>
          </div>
        </div>
      )}
      
      {(status === 'filling' || status === 'learning') && (
        <div style={{ textAlign: 'center', padding: '40px 20px' }}>
          <div style={{
            width: '50px',
            height: '50px',
            border: '4px solid #f3f3f3',
            borderTop: '4px solid #667eea',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            margin: '0 auto 20px'
          }} />
          <p style={{ 
            fontSize: fillProgress ? '14px' : '16px', 
            color: '#666', 
            fontWeight: fillProgress ? 'normal' : 'bold',
            minHeight: '40px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            lineHeight: '1.5',
            padding: '0 10px'
          }}>
            {fillProgress || (status === 'filling' ? '正在智能填写...' : '正在学习你的修改...')}
          </p>
        </div>
      )}
      
      {error && (
        <div style={{
          marginTop: '15px',
          padding: '12px',
          background: '#f8d7da',
          border: '1px solid #f5c6cb',
          borderRadius: '6px',
          color: '#721c24',
          fontSize: '14px'
        }}>
          ❌ {error}
        </div>
      )}
      
      {/* 知识库查看/编辑弹窗 */}
      {showKnowledgeBaseModal && knowledgeBaseData && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.5)',
          zIndex: 10000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px'
        }} onClick={() => setShowKnowledgeBaseModal(false)}>
          <div style={{
            background: 'white',
            borderRadius: '12px',
            padding: '20px',
            maxWidth: '800px',
            maxHeight: '90vh',
            width: '100%',
            overflow: 'auto',
            boxShadow: '0 4px 20px rgba(0,0,0,0.3)'
          }} onClick={(e) => e.stopPropagation()}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '20px',
              borderBottom: '2px solid #667eea',
              paddingBottom: '10px'
            }}>
              <h2 style={{ margin: 0, color: '#667eea', fontSize: '18px' }}>
                📚 知识库内容
              </h2>
              <button
                onClick={() => setShowKnowledgeBaseModal(false)}
                style={{
                  background: '#f0f0f0',
                  border: 'none',
                  borderRadius: '50%',
                  width: '30px',
                  height: '30px',
                  cursor: 'pointer',
                  fontSize: '18px',
                  lineHeight: '1'
                }}
              >
                ×
              </button>
            </div>
            
            <div style={{ marginBottom: '20px' }}>
              <h3 style={{ fontSize: '14px', marginBottom: '10px', color: '#333' }}>
                📄 文档信息
              </h3>
              <div style={{
                padding: '10px',
                background: '#f8f9fa',
                borderRadius: '6px',
                fontSize: '12px'
              }}>
                <div>文档数量: {knowledgeBaseData.documents?.length || 0}</div>
                {knowledgeBaseData.documents?.map((doc: any, idx: number) => (
                  <div key={idx} style={{ marginTop: '5px', color: '#666' }}>
                    {idx + 1}. {doc.name} ({doc.type})
                  </div>
                ))}
              </div>
            </div>
            
            {knowledgeBaseData.structuredData && (
              <div>
                <h3 style={{ fontSize: '14px', marginBottom: '10px', color: '#333' }}>
                  📊 结构化数据
                </h3>
                
                {/* 基础信息 */}
                {knowledgeBaseData.structuredData.基础信息 && (
                  <div style={{ marginBottom: '15px' }}>
                    <h4 style={{ fontSize: '13px', fontWeight: 'bold', marginBottom: '8px' }}>
                      基础信息
                    </h4>
                    <div style={{
                      padding: '10px',
                      background: '#f8f9fa',
                      borderRadius: '6px',
                      fontSize: '12px'
                    }}>
                      {Object.entries(knowledgeBaseData.structuredData.基础信息).map(([key, value]: [string, any]) => (
                        <div key={key} style={{ marginBottom: '5px' }}>
                          <strong>{key}:</strong> 
                          <input
                            type="text"
                            value={value || ''}
                            onChange={(e) => {
                              setKnowledgeBaseData({
                                ...knowledgeBaseData,
                                structuredData: {
                                  ...knowledgeBaseData.structuredData,
                                  基础信息: {
                                    ...knowledgeBaseData.structuredData.基础信息,
                                    [key]: e.target.value
                                  }
                                }
                              });
                            }}
                            style={{
                              width: '100%',
                              padding: '4px 8px',
                              border: '1px solid #ddd',
                              borderRadius: '4px',
                              fontSize: '12px',
                              marginTop: '2px'
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                
                {/* 教育背景 */}
                {knowledgeBaseData.structuredData.教育背景 && (
                  <div style={{ marginBottom: '15px' }}>
                    <h4 style={{ fontSize: '13px', fontWeight: 'bold', marginBottom: '8px' }}>
                      教育背景 ({knowledgeBaseData.structuredData.教育背景.length} 条)
                    </h4>
                    <div style={{
                      padding: '10px',
                      background: '#f8f9fa',
                      borderRadius: '6px',
                      fontSize: '12px',
                      maxHeight: '200px',
                      overflow: 'auto'
                    }}>
                      <pre style={{
                        margin: 0,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        fontSize: '11px',
                        fontFamily: 'monospace'
                      }}>
                        {JSON.stringify(knowledgeBaseData.structuredData.教育背景, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
                
                {/* 工作经历 */}
                {knowledgeBaseData.structuredData.工作经历 && (
                  <div style={{ marginBottom: '15px' }}>
                    <h4 style={{ fontSize: '13px', fontWeight: 'bold', marginBottom: '8px' }}>
                      工作经历 ({knowledgeBaseData.structuredData.工作经历.length} 条)
                    </h4>
                    <div style={{
                      padding: '10px',
                      background: '#f8f9fa',
                      borderRadius: '6px',
                      fontSize: '12px',
                      maxHeight: '200px',
                      overflow: 'auto'
                    }}>
                      <pre style={{
                        margin: 0,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        fontSize: '11px',
                        fontFamily: 'monospace'
                      }}>
                        {JSON.stringify(knowledgeBaseData.structuredData.工作经历, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
                
                {/* 项目经验 */}
                {knowledgeBaseData.structuredData.项目经验 && (
                  <div style={{ marginBottom: '15px' }}>
                    <h4 style={{ fontSize: '13px', fontWeight: 'bold', marginBottom: '8px' }}>
                      项目经验 ({knowledgeBaseData.structuredData.项目经验.length} 条)
                    </h4>
                    <div style={{
                      padding: '10px',
                      background: '#f8f9fa',
                      borderRadius: '6px',
                      fontSize: '12px',
                      maxHeight: '200px',
                      overflow: 'auto'
                    }}>
                      <pre style={{
                        margin: 0,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        fontSize: '11px',
                        fontFamily: 'monospace'
                      }}>
                        {JSON.stringify(knowledgeBaseData.structuredData.项目经验, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
                
                {/* 技能特长 */}
                {knowledgeBaseData.structuredData.技能特长 && (
                  <div style={{ marginBottom: '15px' }}>
                    <h4 style={{ fontSize: '13px', fontWeight: 'bold', marginBottom: '8px' }}>
                      技能特长 ({knowledgeBaseData.structuredData.技能特长.length} 条)
                    </h4>
                    <div style={{
                      padding: '10px',
                      background: '#f8f9fa',
                      borderRadius: '6px',
                      fontSize: '12px',
                      maxHeight: '200px',
                      overflow: 'auto'
                    }}>
                      <pre style={{
                        margin: 0,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        fontSize: '11px',
                        fontFamily: 'monospace'
                      }}>
                        {JSON.stringify(knowledgeBaseData.structuredData.技能特长, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
                
                {/* 常用回答 */}
                {knowledgeBaseData.structuredData.常用回答 && (
                  <div style={{ marginBottom: '15px' }}>
                    <h4 style={{ fontSize: '13px', fontWeight: 'bold', marginBottom: '8px' }}>
                      常用回答
                    </h4>
                    <div style={{
                      padding: '10px',
                      background: '#f8f9fa',
                      borderRadius: '6px',
                      fontSize: '12px'
                    }}>
                      {Object.entries(knowledgeBaseData.structuredData.常用回答).map(([key, value]: [string, any]) => (
                        <div key={key} style={{ marginBottom: '10px' }}>
                          <strong style={{ display: 'block', marginBottom: '4px' }}>{key}:</strong>
                          <textarea
                            value={value || ''}
                            onChange={(e) => {
                              setKnowledgeBaseData({
                                ...knowledgeBaseData,
                                structuredData: {
                                  ...knowledgeBaseData.structuredData,
                                  常用回答: {
                                    ...knowledgeBaseData.structuredData.常用回答,
                                    [key]: e.target.value
                                  }
                                }
                              });
                            }}
                            style={{
                              width: '100%',
                              padding: '6px',
                              border: '1px solid #ddd',
                              borderRadius: '4px',
                              fontSize: '12px',
                              minHeight: '60px',
                              resize: 'vertical',
                              fontFamily: 'inherit'
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            
            <div style={{
              marginTop: '20px',
              paddingTop: '15px',
              borderTop: '2px solid #e0e0e0',
              display: 'flex',
              gap: '10px'
            }}>
              <button
                onClick={handleSaveKnowledgeBase}
                style={{
                  flex: 1,
                  padding: '12px',
                  background: '#28a745',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '14px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                💾 保存修改
              </button>
              <button
                onClick={() => setShowKnowledgeBaseModal(false)}
                style={{
                  flex: 1,
                  padding: '12px',
                  background: '#6c757d',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '14px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* 解析预览弹窗 */}
      {showParsedPreview && parsedDocsPreview && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.7)',
          zIndex: 10000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px'
        }}
        onClick={() => setShowParsedPreview(false)}
        >
          <div style={{
            background: 'white',
            borderRadius: '12px',
            width: '100%',
            maxWidth: '800px',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
          }}
          onClick={(e) => e.stopPropagation()}
          >
            <div style={{
              padding: '20px',
              borderBottom: '1px solid #eee',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <h2 style={{ fontSize: '18px', fontWeight: 'bold', margin: 0 }}>
                📄 文档解析预览
              </h2>
              <button
                onClick={() => setShowParsedPreview(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '24px',
                  cursor: 'pointer',
                  color: '#999',
                  padding: '0',
                  width: '30px',
                  height: '30px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                ×
              </button>
            </div>
            
            <div style={{
              padding: '20px',
              overflow: 'auto',
              flex: 1
            }}>
              <div style={{
                background: '#fff3cd',
                border: '1px solid #ffc107',
                padding: '12px',
                borderRadius: '6px',
                marginBottom: '15px',
                fontSize: '13px',
                color: '#856404'
              }}>
                ⚠️ <strong>重要：</strong>请仔细检查解析后的内容是否正确。如果内容不正确，请点击"重新上传"按钮重新选择文档。
              </div>
              
              {parsedDocsPreview.map((doc, index) => (
                <div key={index} style={{
                  marginBottom: '20px',
                  border: '1px solid #ddd',
                  borderRadius: '8px',
                  overflow: 'hidden'
                }}>
                  <div style={{
                    background: '#f8f9fa',
                    padding: '12px',
                    borderBottom: '1px solid #ddd',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}>
                    <div>
                      <strong style={{ fontSize: '14px' }}>{doc.name}</strong>
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
                        类型: {doc.type || '未知'} | 内容长度: {doc.content.length} 字符
                      </div>
                    </div>
                  </div>
                  <div style={{
                    padding: '15px',
                    background: '#f8f9fa',
                    maxHeight: '300px',
                    overflow: 'auto'
                  }}>
                    <pre style={{
                      margin: 0,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontSize: '12px',
                      fontFamily: 'monospace',
                      lineHeight: '1.5',
                      color: '#333'
                    }}>
                      {doc.content || '(空内容)'}
                    </pre>
                  </div>
                </div>
              ))}
            </div>
            
            <div style={{
              padding: '20px',
              borderTop: '1px solid #eee',
              display: 'flex',
              gap: '10px'
            }}>
              <button
                onClick={handleReupload}
                style={{
                  flex: 1,
                  padding: '12px',
                  background: '#6c757d',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '14px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                📄 重新上传
              </button>
              <button
                onClick={handleConfirmParsedDocs}
                style={{
                  flex: 1,
                  padding: '12px',
                  background: '#28a745',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '14px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                ✅ 确认并初始化
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* 错误弹窗 */}
      {errorModal.show && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.7)',
          zIndex: 10001,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px'
        }}
        onClick={() => setErrorModal({ show: false, message: '' })}
        >
          <div style={{
            background: 'white',
            borderRadius: '12px',
            width: '100%',
            maxWidth: '500px',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
          }}
          onClick={(e) => e.stopPropagation()}
          >
            <div style={{
              padding: '20px',
              borderBottom: '1px solid #eee',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <h2 style={{ fontSize: '18px', fontWeight: 'bold', margin: 0, color: '#dc3545' }}>
                ❌ 错误
              </h2>
              <button
                onClick={() => setErrorModal({ show: false, message: '' })}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '24px',
                  cursor: 'pointer',
                  color: '#999',
                  padding: '0',
                  width: '30px',
                  height: '30px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                ×
              </button>
            </div>
            
            <div style={{
              padding: '20px',
              overflow: 'auto',
              maxHeight: '400px'
            }}>
              <pre style={{
                margin: 0,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontSize: '13px',
                fontFamily: 'monospace',
                lineHeight: '1.6',
                color: '#333',
                background: '#f8f9fa',
                padding: '15px',
                borderRadius: '6px',
                border: '1px solid #dee2e6'
              }}>
                {errorModal.message}
              </pre>
            </div>
            
            <div style={{
              padding: '20px',
              borderTop: '1px solid #eee',
              display: 'flex',
              justifyContent: 'flex-end'
            }}>
              <button
                onClick={() => setErrorModal({ show: false, message: '' })}
                style={{
                  padding: '10px 20px',
                  background: '#6c757d',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '14px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{__html: `
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }

        @keyframes gradient-shift {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }

        @keyframes pulse-glow {
          0%, 100% { box-shadow: 0 0 20px rgba(102, 126, 234, 0.4); }
          50% { box-shadow: 0 0 30px rgba(102, 126, 234, 0.8); }
        }
      `}} />
    </div>
  );
}

export default App;
