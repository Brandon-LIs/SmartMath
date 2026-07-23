import { chat, streamToTokens, SYSTEM_PROMPT } from './deepseek.js';
import { findPoint, flattenPoints } from './knowledge_graph.js';
import { getVideo } from './bilibili_videos.js';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = join(__dirname, '../data/ai_cache');
mkdirSync(CACHE_DIR, { recursive: true });

const AI_SUMMARY_CACHE_FILE = join(CACHE_DIR, 'video_summaries.json');

function loadCache() {
  try {
    if (existsSync(AI_SUMMARY_CACHE_FILE)) {
      return JSON.parse(readFileSync(AI_SUMMARY_CACHE_FILE, 'utf-8'));
    }
  } catch {}
  return {};
}

function saveCache(cache) {
  writeFileSync(AI_SUMMARY_CACHE_FILE, JSON.stringify(cache, null, 2), 'utf-8');
}

function getCacheKey(bvid, userLevel) {
  return `${bvid}_${userLevel}`;
}

function getCachedSummary(bvid, userLevel) {
  const cache = loadCache();
  const key = getCacheKey(bvid, userLevel);
  const entry = cache[key];
  if (entry && Date.now() - entry.timestamp < 30 * 24 * 60 * 60 * 1000) { // 30天有效期
    return entry.summary;
  }
  return null;
}

function setCachedSummary(bvid, userLevel, summary) {
  const cache = loadCache();
  const key = getCacheKey(bvid, userLevel);
  cache[key] = { summary, timestamp: Date.now() };
  saveCache(cache);
}

/**
 * 从整段字幕中自动识别知识点、生成结构化笔记。
 * 参考 NovaForge 7步结构：
 * ①概念引入 ②核心原理 ③方法技巧 ④典型示例 ⑤实战 ⑥巩固练习 ⑦总结复盘
 */
export async function generateVideoFullNote({ subtitleText, userLevel, onToken, bvid }) {
  // 检查缓存（仅当有 bvid 时）
  if (bvid && !onToken) {
    const cached = getCachedSummary(bvid, userLevel);
    if (cached) {
      console.log(`[Workflows] 命中缓存: ${bvid}`);
      return cached;
    }
  }

  const messages = [
    { role: 'system', content: `${SYSTEM_PROMPT}\n\n特别注意：用户刚刚看完这个视频，你是帮他巩固+整理。输出要实用、可打印、能直接用于复习。` },
    {
      role: 'user',
      content: `以下是一段高中数学教学视频的完整字幕，请你按「7步结构」整理成笔记：

【7步结构要求】
① 概念引入 — 用一句大白话说清"这到底在讲啥"
② 核心原理 — 定义+公式($$包裹)+每个符号含义
③ 方法技巧 — 解题标准步骤(1→2→3编号)
④ 典型示例 — 引用视频中的例题还原
⑤ 实战 — 该知识点在高考/竞赛中的考法
⑥ 巩固练习 — 出3道自测题(基础→进阶→挑战)
⑦ 总结复盘 — 易错点+二级结论+"考场陷阱"

【字幕全文】
${subtitleText.slice(0, 15000)}

【学生水平】${userLevel || 'L2 高考同步'}

输出必须严格 Markdown 格式，公式 $$...$$。`,
    },
  ];
  if (onToken) {
    const stream = await chat('pro', messages, { temperature: 0.55, maxTokens: 5000, stream: true });
    await streamToTokens(stream, onToken);
  } else {
    const result = await chat('pro', messages, { temperature: 0.55, maxTokens: 5000 });
    if (result.usedMiniMax) console.warn('[Workflows] 使用了 MiniMax 兜底');
    const content = result.content;
    // 缓存结果（仅当有 bvid 时）
    if (bvid) setCachedSummary(bvid, userLevel, content);
    return content;
  }
}

/**
 * 视频现场答疑——关键是"不要泛泛讲，要引用视频里在说什么"
 */
export async function streamVideoQA({ question, subtitleSliceText, frameDesc, knowledgeId, userLevel }, onToken) {
  const kp = knowledgeId ? findPoint(knowledgeId) : null;
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `学生正在看教学视频，在某个时间点卡住了。请你基于播放情境精准答疑。

【视频当前状态】
${frameDesc ? `- 视频：${frameDesc.video_title}（UP主：${frameDesc.up}）` : ''}
${kp ? `- 关联知识点：${kp.chapter} / ${kp.name}` : ''}
${kp ? `- 速记：${kp.second_concl || ''}` : ''}
- 学生水平：${userLevel || '高考同步'}

【当前字幕片段（老师刚讲的内容）】
${subtitleSliceText || '(无法获取此时间点的字幕，请基于知识点本身和问题回答)'}

【学生提问】
${question}

【回答要求】
1. **必须引用字幕原文作答**，用「老师在这里说：」开头，不要脱离视频泛讲
2. 把老师刚才说的那步"为什么"讲清楚——大多数学生卡住不是因为听不懂结论，而是不知道"为什么想到这步"
3. 公式必须 $$...$$
4. 最后给出"接下来继续看视频要注意什么"`,
    },
  ];

  const stream = await chat('pro', messages, { temperature: 0.45, maxTokens: 2000, stream: true });
  await streamToTokens(stream, onToken);
}

/**
 * 根据知识点生成深度笔记
 * 参考 NovaForge 7步结构：概念→原理→方法→示例→实战→练习→复盘
 */
export async function generateNote({ knowledgeId, userId, videoId, userLevel, videoTranscript }) {
  const kp = findPoint(knowledgeId);
  if (!kp) throw new Error(`知识点不存在: ${knowledgeId}`);
  const video = videoId ? getVideo(videoId) : null;

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `请为高中数学知识点「${kp.chapter} / ${kp.name}」整理一份**7步结构笔记**，可直接打印复习。

【学习上下文】
- 学生难度：${userLevel || 'L2'}
- 该点层级：${kp.level} / ${kp.difficulty}
- 内置速记：${kp.second_concl || '(请补全)'}
${video ? `- 参考视频：${video.up} - ${video.title}` : ''}
${videoTranscript ? `- 视频字幕概要：\n${videoTranscript.slice(0, 3000)}` : ''}

【7步结构——严格按以下格式】
①**一句话直觉**：用最通俗的话说清"这到底在讲什么"
②**核心定义/公式**：定义+公式($$)+每个符号含义
③**解题三步法**：标准步骤(编号1→2→3)，每步写"为什么这样做"
④**经典例题**：题干→思路→解答→"关键一步"→易错点
⑤**高考/竞赛考法**：该知识点的命题角度和常见题型
⑥**自测3题**：基础→进阶→挑战(附答案)
⑦**避坑指南**：3-5个最易犯错误+二级结论/口诀`,
    },
  ];
  return await chat('pro', messages, { temperature: 0.6, maxTokens: 5000 })
  .then(r => r.content || r);
}

/**
 * 智能组卷——核心原则：母题变式 + 难度严格可控
 * 禁止 AI 瞎编题目，要求基于知识点核心模型出变式
 */
export async function generatePaper({ knowledgeIds, level, track, count }) {
  return generatePaperStream({ knowledgeIds, level, track, count });
}

export async function generatePaperStream({ knowledgeIds, level, track, count }, onToken) {
  const kps = (knowledgeIds || []).map(findPoint).filter(Boolean);
  const kidsBrief = kps.length ? kps.map(k =>
    `- ${k.chapter}/${k.name}（${k.level}/${k.difficulty}）核心模型：${k.second_concl || '(待补充)'}`
  ).join('\n') : '- 高中数学综合（自动选取核心考点）';
  const trackName = track === 'competition' ? '数学竞赛（联赛一试~二试）' : track === 'strengthen' ? '强基计划（校考+拓展）' : '高考同步';

  const messages = [
    { role: 'system', content: `${SYSTEM_PROMPT}\n\n你正在为一位高中生命题练习卷。题型、难度、分值必须严格匹配高考/竞赛标准。` },
    {
      role: 'user',
      content: `请基于以下知识点母题模型，出一份个性化练习卷。

【学生定位】${trackName} | 难度等级 ${level}

【母题模型】
${kidsBrief}

【出题铁律】
1. 严禁出大学超纲内容，但允许出该赛道典型"二级结论"应用
2. 题目必须基于知识点内在逻辑"变式"（改数字、改条件、改背景），不允许从零编造
3. 共 ${count || 6} 题，梯度：基础型 x2 → 综合型 x2 → 压轴型 x1~2
4. 每题需包含：题干（$$公式）→ 难度标注 → 完整解析（标出"关键一步"）
5. 压轴题必须是该知识点在 ${trackName} 中的典型考法

【输出格式】
### 第一层·基础巩固
1. ... 
   - 考点：...
   - 难度：L2
   - 解析：...
2. ...

### 第二层·综合进阶
...

### 第三层·压轴突破（符合${trackName}风格）
...

<!-- META: {"summary":"...知识掌握建议","focus":"..."} -->`,
    },
  ];
  const stream = await chat('pro', messages, { temperature: 0.65, maxTokens: 6000, stream: true });
  let full = '';
  await streamToTokens(stream, (t) => { full += t; if (onToken) onToken(t); });
  return full;
}

/**
 * AI 学情分析+推荐下一步
 */
export async function recommendNext({ userId, mastery, track }) {
  const trackName = track === 'competition' ? '竞赛' : track === 'strengthen' ? '强基' : '高考';
  const points = flattenPoints();
  // 找出薄弱项（掌握度低或未学过的）
  const masteryMap = Object.fromEntries(mastery.map(m => [m.knowledge_id, m]));
  const weakPoints = points.filter(p => {
    const m = masteryMap[p.id];
    return !m || m.mastery < 0.5;
  }).slice(0, 5);

  const messages = [
    { role: 'system', content: '你是精准学习规划师，输出要短、有用、具体到下一步。' },
    {
      role: 'user',
      content: `学生正在备战${trackName}数学。已学知识点掌握度：
${mastery.map(m => `- ${m.knowledge_id}: ${Math.round(m.mastery * 100)}%`).join('\n') || '暂无记录'}
薄弱/未学重点：
${weakPoints.map(p => `- ${p.chapter}/${p.name}（${p.level}/${p.difficulty}）`).join('\n')}

请给出：
1. 最应该优先突破的弱项 1-2 个（附理由）
2. 具体怎么做（一句话建议：比如"去B站搜xxx关键词，看完后做3道变式题"）
3. 一句话鼓励`,
    },
  ];
  return await chat('flash', messages, { temperature: 0.5, maxTokens: 600 })
  .then(r => r.content || r);
}
