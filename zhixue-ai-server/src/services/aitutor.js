/**
 * AI 自主讲课服务
 * 参考 OpenMAIC: 两阶段生成 (大纲 → 场景)
 * 场景类型: 幻灯片、测验、交互式模拟、PBL
 * TTS: https://tts.oopss.top/ (OpenAI TTS 兼容)
 */
import { chat } from './deepseek.js';
import { flattenPoints, findPoint } from './knowledge_graph.js';
import { SYSTEM_PROMPT } from './deepseek.js';

const TTS_BASE_URL = 'https://tts.oopss.top/v1';

/**
 * TTS 语音合成 (OpenAI TTS 兼容接口)
 */
export async function synthesizeSpeech(text, opts = {}) {
  const apiKey = process.env.TTS_API_KEY || '';
  const baseUrl = process.env.TTS_BASE_URL || TTS_BASE_URL;
  const voice = opts.voice || 'alloy';
  const model = opts.model || 'tts-1';

  if (!apiKey) {
    throw new Error('TTS 未配置，请设置 TTS_API_KEY');
  }

  const res = await fetch(`${baseUrl}/audio/speech`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: text.slice(0, 4096),
      voice,
      response_format: 'mp3',
      speed: opts.speed || 1.0,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`TTS 失败: ${res.status} ${err}`);
  }

  return res.arrayBuffer();
}

/**
 * 生成课程大纲 (Stage 1)
 */
export async function generateLessonOutline({ topic, level = 'L2', track = 'exam', duration = 30, referenceText = '' }) {
  const messages = [
    { role: 'system', content: `${SYSTEM_PROMPT}\n\n你是资深高中数学教师，擅长设计结构化、可落地的教学大纲。` },
    {
      role: 'user',
      content: `请为「${topic}」设计一份 ${duration} 分钟的高中数学教学大纲。

【学生定位】${track === 'competition' ? '数学竞赛' : track === 'strengthen' ? '强基计划' : '高考同步'} | 难度 ${level}
${referenceText ? `【参考资料】\n${referenceText.slice(0, 3000)}` : ''}

【大纲要求】
1. 产出 5-8 个教学环节，每个环节 3-6 分钟
2. 每个环节包含：标题、类型、时长、核心知识点、教学目标
3. 类型必须是以下之一：lecture(讲授)、quiz(测验)、interactive(交互演示)、pbl(项目式学习)
4. 逻辑递进：概念引入 → 核心原理 → 方法技巧 → 典型例题 → 实战演练 → 避坑复盘
5. 标注每个环节对应的知识点 ID（来自知识图谱）

【输出格式】JSON：
{
  "title": "课程标题",
  "topic": "主题",
  "duration": 总时长,
  "level": "L2",
  "track": "exam",
  "outline": [
    {
      "id": "section_1",
      "title": "环节标题",
      "type": "lecture",
      "duration": 5,
      "knowledgeIds": ["knowledge_id_1"],
      "objectives": ["目标1", "目标2"],
      "keyPoints": ["核心点1", "核心点2"]
    }
  ]
}`,
    },
  ];

  const result = await chat('pro', messages, { temperature: 0.5, maxTokens: 4000 });
  const content = result.content || result;
  try {
    return JSON.parse(content);
  } catch {
    return JSON.parse(content.match(/\{[\s\S]*\}/)[0]);
  }
}

/**
 * 生成场景内容 (Stage 2)
 */
export async function generateSceneContent({ outlineItem, userLevel, track, referenceText = '' }) {
  const typePrompts = {
    lecture: `生成讲授型幻灯片内容。要求：
- 5-8 张幻灯片
- 每张包含：标题、内容、备注、LaTeX公式、白板绘制指令
- 幻灯片间要有衔接话术`,
    quiz: `生成 3-5 道练习题。要求：
- 题型：单选/多选/填空
- 每题包含：题干、选项、答案、解析、难度、考点
- 难度梯度：基础 → 进阶 → 挑战`,
    interactive: `生成交互式演示内容。要求：
- 交互类型：函数图像、几何作图、参数调节、流程演示
- 给出：HTML/JS 代码片段、参数配置、预设场景
- 包含引导性提问和探索任务`,
    pbl: `生成项目式学习任务。要求：
- 角色设定、里程碑、交付物
- 每个里程碑包含：目标、任务、评价标准
- AI 同伴人设配置`,
  };

  const messages = [
    { role: 'system', content: `${SYSTEM_PROMPT}\n\n你正在为高中数学课程生成具体的教学场景内容。输出必须是结构化 JSON，便于前端渲染。` },
    {
      role: 'user',
      content: `请为以下教学环节生成详细场景内容：

【环节信息】
- 标题：${outlineItem.title}
- 类型：${outlineItem.type}
- 时长：${outlineItem.duration} 分钟
- 核心知识点：${outlineItem.knowledgeIds?.join(', ') || '无'}
- 教学目标：${outlineItem.objectives?.join('; ') || '无'}

【学生定位】${track} | ${userLevel}
${referenceText ? `【参考资料】\n${referenceText.slice(0, 2000)}` : ''}

【内容要求】
${typePrompts[outlineItem.type] || typePrompts.lecture}

【输出格式】JSON：
{
  "type": "${outlineItem.type}",
  "slides": [...],  // lecture 专用
  "questions": [...], // quiz 专用
  "interactive": {...}, // interactive 专用
  "pbl": {...}, // pbl 专用
  "teacherScript": "教师逐字稿（用于 TTS）"
}`,
    },
  ];

  const result = await chat('pro', messages, { temperature: 0.5, maxTokens: 6000 });
  const content = result.content || result;
  try {
    return JSON.parse(content);
  } catch {
    return JSON.parse(content.match(/\{[\s\S]*\}/)[0]);
  }
}

/**
 * 完整课程生成流水线
 */
export async function generateFullLesson({ topic, level, track, duration, referenceText }, onProgress) {
  onProgress?.({ stage: 'outline', message: '生成教学大纲...' });
  const outline = await generateLessonOutline({ topic, level, track, duration, referenceText });

  const scenes = [];
  for (let i = 0; i < outline.outline.length; i++) {
    const item = outline.outline[i];
    onProgress?.({ stage: 'scene', index: i, total: outline.outline.length, message: `生成场景 ${i + 1}/${outline.outline.length}: ${item.title}` });
    const scene = await generateSceneContent({ outlineItem: item, userLevel: outline.level, track: outline.track, referenceText });
    scenes.push({ ...item, content: scene });
    // 限流
    await new Promise(r => setTimeout(r, 300));
  }

  return { ...outline, scenes };
}

/**
 * 获取可用 TTS 音色
 */
export function getAvailableVoices() {
  return [
    { id: 'alloy', name: 'Alloy (中性)', desc: '平衡、自然' },
    { id: 'echo', name: 'Echo (深沉)', desc: '低沉、有磁性' },
    { id: 'fable', name: 'Fable (讲述)', desc: '温暖、讲故事感' },
    { id: 'onyx', name: 'Onyx (深邃)', desc: '深沉、权威' },
    { id: 'nova', name: 'Nova (明亮)', desc: '清晰、亲切' },
    { id: 'shimmer', name: 'Shimmer (柔和)', desc: '柔和、温柔' },
  ];
}