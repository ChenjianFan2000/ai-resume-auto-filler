/**
 * 性能测试脚本
 * 测试不同模型和策略的实际表现
 */

import { GeminiService } from '../src/lib/api/gemini-service';
import type { GeminiMessage } from '../src/types';

// ========== 测试配置 ==========

const TEST_API_KEY = ''; // 需要填入实际API key

const TEST_MODELS = [
  'gemini-2.5-pro-exp-03-12-04-09',
  'gemini-2.0-flash-exp',
  'gemini-2.0-flash-thinking-exp-01-21',
  'gemini-1.5-flash',
];

// 简单测试prompt（模拟5个字段的分析）
const SIMPLE_TEST_PROMPT: GeminiMessage[] = [
  {
    role: 'user',
    content: `你是一个表单填写助手。请分析以下5个字段应该填什么值，返回JSON格式。

【知识库】
{
  "姓名": "张三",
  "邮箱": "zhangsan@example.com",
  "电话": "13800138000",
  "学校": "复旦大学",
  "专业": "计算机科学与技术"
}

【表单字段】
1. elementId: "field-1", label: "姓名", type: "text"
2. elementId: "field-2", label: "电子邮箱", type: "email"
3. elementId: "field-3", label: "联系电话", type: "tel"
4. elementId: "field-4", label: "毕业院校", type: "text"
5. elementId: "field-5", label: "所学专业", type: "text"

请返回JSON格式：
\`\`\`json
{
  "fillActions": [
    {"elementId": "field-1", "value": "...", "confidence": 0.95},
    ...
  ]
}
\`\`\`

只返回JSON，不要有额外文字。`
  }
];

// 中等复杂度prompt（模拟15个字段）
const MEDIUM_TEST_PROMPT: GeminiMessage[] = [
  {
    role: 'user',
    content: `你是一个表单填写助手。请分析以下15个字段应该填什么值。

【知识库】
{
  "基础信息": {
    "姓名": "张三",
    "邮箱": "zhangsan@example.com",
    "电话": "13800138000",
    "性别": "男",
    "出生日期": "1998-05-15"
  },
  "教育背景": [{
    "学校": "复旦大学",
    "专业": "计算机科学与技术",
    "学位": "本科",
    "开始时间": "2020-09",
    "结束时间": "2024-06"
  }],
  "常用回答": {
    "期望薪资": "10-15K",
    "到岗时间": "一个月内"
  }
}

【表单字段】（15个字段）
1. label: "姓名"
2. label: "性别"
3. label: "出生日期"
4. label: "电话"
5. label: "邮箱"
6. label: "学校"
7. label: "专业"
8. label: "学历"
9. label: "入学时间"
10. label: "毕业时间"
11. label: "期望薪资"
12. label: "到岗时间"
13. label: "自我介绍"
14. label: "职业规划"
15. label: "特长爱好"

返回JSON格式的填写方案，只返回JSON。`
  }
];

// ========== 测试函数 ==========

interface TestResult {
  model: string;
  testType: string;
  totalTime: number;
  requestTime: number;
  responseTime: number;
  dataSize: number;
  success: boolean;
  error?: string;
}

/**
 * 测试1：单模型响应速度
 */
async function testModelSpeed(
  apiKey: string,
  model: string,
  prompt: GeminiMessage[],
  testName: string
): Promise<TestResult> {
  console.log(`\n🧪 测试模型: ${model} (${testName})`);

  const result: TestResult = {
    model,
    testType: testName,
    totalTime: 0,
    requestTime: 0,
    responseTime: 0,
    dataSize: 0,
    success: false
  };

  try {
    const geminiService = new GeminiService(apiKey);
    (geminiService as any).model = model; // 临时修改模型

    const startTime = performance.now();

    // 测量请求发送时间
    const requestStartTime = performance.now();
    const response = await geminiService.sendMessage(prompt);
    const requestEndTime = performance.now();

    const endTime = performance.now();

    result.totalTime = endTime - startTime;
    result.requestTime = requestEndTime - requestStartTime;
    result.dataSize = response.length;
    result.success = true;

    console.log(`  ✅ 成功`);
    console.log(`  ⏱️  总耗时: ${result.totalTime.toFixed(0)}ms`);
    console.log(`  📦 响应大小: ${result.dataSize} 字符`);

  } catch (error: any) {
    result.error = error.message;
    result.success = false;
    console.log(`  ❌ 失败: ${error.message}`);
  }

  return result;
}

/**
 * 测试2：并发请求测试
 */
async function testConcurrentRequests(
  apiKey: string,
  model: string
): Promise<{
  success: boolean;
  concurrentTime: number;
  sequentialTime: number;
  speedup: number;
  error?: string;
}> {
  console.log(`\n🧪 测试并发请求 (${model})`);

  const geminiService = new GeminiService(apiKey);
  (geminiService as any).model = model;

  // 准备3个小任务
  const task1 = [{ role: 'user' as const, content: '分析字段1-5，返回JSON' }];
  const task2 = [{ role: 'user' as const, content: '分析字段6-10，返回JSON' }];
  const task3 = [{ role: 'user' as const, content: '分析字段11-15，返回JSON' }];

  try {
    // 并发执行
    console.log('  🚀 并发执行3个请求...');
    const concurrentStart = performance.now();
    await Promise.all([
      geminiService.sendMessage(task1),
      geminiService.sendMessage(task2),
      geminiService.sendMessage(task3)
    ]);
    const concurrentEnd = performance.now();
    const concurrentTime = concurrentEnd - concurrentStart;

    // 顺序执行
    console.log('  🐌 顺序执行3个请求...');
    const sequentialStart = performance.now();
    await geminiService.sendMessage(task1);
    await geminiService.sendMessage(task2);
    await geminiService.sendMessage(task3);
    const sequentialEnd = performance.now();
    const sequentialTime = sequentialEnd - sequentialStart;

    const speedup = (sequentialTime / concurrentTime);

    console.log(`  ✅ 并发耗时: ${concurrentTime.toFixed(0)}ms`);
    console.log(`  ✅ 顺序耗时: ${sequentialTime.toFixed(0)}ms`);
    console.log(`  ⚡ 加速比: ${speedup.toFixed(2)}x`);

    return {
      success: true,
      concurrentTime,
      sequentialTime,
      speedup
    };

  } catch (error: any) {
    console.log(`  ❌ 失败: ${error.message}`);
    return {
      success: false,
      concurrentTime: 0,
      sequentialTime: 0,
      speedup: 0,
      error: error.message
    };
  }
}

/**
 * 测试3：分批vs单次
 */
async function testBatchVsSingle(
  apiKey: string,
  model: string
): Promise<{
  singleTime: number;
  batchTime: number;
  firstBatchTime: number; // 第一批完成时间（用户体感）
}> {
  console.log(`\n🧪 测试分批处理 vs 单次处理 (${model})`);

  const geminiService = new GeminiService(apiKey);
  (geminiService as any).model = model;

  // 单次处理（30个字段）
  console.log('  📦 单次处理30个字段...');
  const singleStart = performance.now();
  await geminiService.sendMessage(MEDIUM_TEST_PROMPT);
  const singleEnd = performance.now();
  const singleTime = singleEnd - singleStart;

  // 分批处理（3批 × 10个字段）
  console.log('  📦 分批处理（3批 × 10字段）...');
  const batchStart = performance.now();

  const batch1Start = performance.now();
  await geminiService.sendMessage([{
    role: 'user',
    content: '分析字段1-10，返回JSON'
  }]);
  const batch1End = performance.now();
  const firstBatchTime = batch1End - batch1Start;

  await geminiService.sendMessage([{
    role: 'user',
    content: '分析字段11-20，返回JSON'
  }]);

  await geminiService.sendMessage([{
    role: 'user',
    content: '分析字段21-30，返回JSON'
  }]);

  const batchEnd = performance.now();
  const batchTime = batchEnd - batchStart;

  console.log(`  ✅ 单次处理: ${singleTime.toFixed(0)}ms`);
  console.log(`  ✅ 分批处理总耗时: ${batchTime.toFixed(0)}ms`);
  console.log(`  ⚡ 首批完成时间: ${firstBatchTime.toFixed(0)}ms （用户体感开始时间）`);

  return {
    singleTime,
    batchTime,
    firstBatchTime
  };
}

/**
 * 测试4：数据量影响
 */
async function testDataSizeImpact(
  apiKey: string,
  model: string
): Promise<void> {
  console.log(`\n🧪 测试数据量对响应速度的影响 (${model})`);

  const geminiService = new GeminiService(apiKey);
  (geminiService as any).model = model;

  const sizes = [
    { name: '小数据(1KB)', content: 'A'.repeat(1000) },
    { name: '中数据(10KB)', content: 'A'.repeat(10000) },
    { name: '大数据(50KB)', content: 'A'.repeat(50000) },
  ];

  for (const size of sizes) {
    const start = performance.now();
    await geminiService.sendMessage([{
      role: 'user',
      content: `分析这段数据并返回JSON：${size.content.substring(0, 100)}...`
    }]);
    const end = performance.now();

    console.log(`  ${size.name}: ${(end - start).toFixed(0)}ms`);
  }
}

// ========== 主测试流程 ==========

async function runAllTests() {
  console.log('🚀 开始性能测试...\n');

  if (!TEST_API_KEY) {
    console.error('❌ 请先设置 TEST_API_KEY');
    return;
  }

  const results: TestResult[] = [];

  // 测试1：各模型速度对比（简单任务）
  console.log('\n========== 测试1: 模型速度对比（5字段） ==========');
  for (const model of TEST_MODELS) {
    const result = await testModelSpeed(TEST_API_KEY, model, SIMPLE_TEST_PROMPT, '简单任务');
    results.push(result);
    await new Promise(resolve => setTimeout(resolve, 1000)); // 避免频率限制
  }

  // 测试2：各模型速度对比（中等任务）
  console.log('\n========== 测试2: 模型速度对比（15字段） ==========');
  for (const model of TEST_MODELS) {
    const result = await testModelSpeed(TEST_API_KEY, model, MEDIUM_TEST_PROMPT, '中等任务');
    results.push(result);
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  // 测试3：并发请求（使用最快的模型）
  console.log('\n========== 测试3: 并发请求测试 ==========');
  const fastestModel = results
    .filter(r => r.success)
    .sort((a, b) => a.totalTime - b.totalTime)[0]?.model || TEST_MODELS[0];

  await testConcurrentRequests(TEST_API_KEY, fastestModel);

  // 测试4：分批vs单次
  console.log('\n========== 测试4: 分批处理 vs 单次处理 ==========');
  await testBatchVsSingle(TEST_API_KEY, fastestModel);

  // 测试5：数据量影响
  console.log('\n========== 测试5: 数据量影响 ==========');
  await testDataSizeImpact(TEST_API_KEY, fastestModel);

  // 汇总报告
  console.log('\n========== 📊 测试结果汇总 ==========\n');

  const successResults = results.filter(r => r.success);

  console.log('模型响应速度排名（简单任务）:');
  successResults
    .filter(r => r.testType === '简单任务')
    .sort((a, b) => a.totalTime - b.totalTime)
    .forEach((r, i) => {
      console.log(`  ${i + 1}. ${r.model}: ${r.totalTime.toFixed(0)}ms`);
    });

  console.log('\n模型响应速度排名（中等任务）:');
  successResults
    .filter(r => r.testType === '中等任务')
    .sort((a, b) => a.totalTime - b.totalTime)
    .forEach((r, i) => {
      console.log(`  ${i + 1}. ${r.model}: ${r.totalTime.toFixed(0)}ms`);
    });

  // 保存详细结果
  const reportPath = './test-results.json';
  const fs = require('fs');
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
  console.log(`\n✅ 详细结果已保存到: ${reportPath}`);
}

// 导出供外部调用
export {
  testModelSpeed,
  testConcurrentRequests,
  testBatchVsSingle,
  testDataSizeImpact,
  runAllTests
};

// 如果直接运行此文件
if (require.main === module) {
  runAllTests().catch(console.error);
}
