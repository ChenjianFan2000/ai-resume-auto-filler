# AI Resume Auto-Filler 🤖

老简楚琳的简历自动填写插件|这就累了，试试这个

## 功能特点

✨ **完全智能** - 使用 Gemini 2.5 Pro AI 理解页面语义，不是简单的字段匹配  
📚 **深度学习** - 一次上传文档，AI 深度理解你的所有信息  
🎯 **精准填写** - 理解各种奇葩表单，准确填写每个字段  
🧠 **持续进化** - 从你的修改中学习，填写质量越来越高  
💰 **成本可控** - 分离填写和学习，你决定何时学习

## 工作原理

```
1. 上传简历文档 → Gemini 深度学习，构建知识库
2. 打开招聘页面 → 提取完整 DOM 结构
3. 一键填写 → Gemini 理解语义，智能填充
4. 手动修改 → 记录所有修改
5. 一键学习 → Gemini 批量学习你的偏好
```

## 技术栈

- **前端**: React + TypeScript
- **AI**: Gemini 2.5 Pro API
- **文档解析**: PDF.js + Mammoth.js
- **打包**: Webpack 5

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 构建插件

```bash
npm run build
```

### 3. 加载到 Chrome

1. 打开 Chrome 扩展程序页面: `chrome://extensions/`
2. 开启"开发者模式"
3. 点击"加载已解压的扩展程序"
4. 选择 `dist` 目录

### 4. 配置使用

1. 点击插件图标
2. 输入 Gemini API Key
3. 上传简历、成绩单等文档
4. 点击"初始化知识库"等待完成
5. 打开任意招聘表单页面
6. 点击"一键智能填写"
7. 修改任何不满意的内容
8. 点击"一键学习"让 AI 记住你的偏好

## 获取 API Key

访问 [Google AI Studio](https://makersuite.google.com/app/apikey) 获取 Gemini API Key

## 开发

```bash
# 安装依赖（首次或更新依赖后）
npm install

# 开发模式（自动监听文件变化并重新编译）
npm run dev

# 生产构建
npm run build
```

### 调试指南

**重要**：开发模式会自动监听文件变化，**无需手动重新编译**！

1. 运行 `npm run dev`（保持终端打开）
2. 修改代码后自动编译
3. 在 `chrome://extensions/` 点击插件的刷新按钮
4. 重新测试

**查看日志**：
- **Popup**: 右键插件图标 → "检查弹出内容"
- **Content Script**: 在网页按 `F12` → Console
- **Background**: `chrome://extensions/` → 点击 "Service Worker"

详细调试指南请查看 [DEBUG.md](./DEBUG.md)

## 项目结构

```
auto-resume-filler/
├── src/
│   ├── background/          # 后台服务
│   │   └── service-worker.ts
│   ├── content/             # 内容脚本
│   │   ├── dom-extractor.ts
│   │   ├── smart-filler.ts
│   │   └── learning-monitor.ts
│   ├── popup/               # 弹出界面
│   │   ├── App.tsx
│   │   └── index.tsx
│   ├── lib/                 # 工具库
│   │   ├── gemini-client.ts
│   │   ├── document-parser.ts
│   │   └── utils.ts
│   └── types/               # 类型定义
│       └── index.ts
├── public/
│   ├── manifest.json
│   └── icons/
└── dist/                    # 构建输出
```

## 常见问题

### Q: 为什么不实时学习？
A: 实时学习会频繁调用 API，成本较高。分离学习功能让你自主决定何时学习，成本更可控。

### Q: 支持哪些文档格式？
A: 目前支持 PDF、DOCX 和 TXT 格式。

### Q: 如何处理复杂表单？
A: Gemini 会理解完整的 DOM 结构和上下文，包括周围文本、label、placeholder 等，能处理各种复杂表单。

### Q: 数据安全吗？
A: 所有数据存储在本地浏览器中，只有在调用 API 时才发送给 Gemini。

## 贡献

欢迎提交 Issue 和 Pull Request！

## 许可证

MIT License

## 作者

Created with ❤️ by Gemini & You
