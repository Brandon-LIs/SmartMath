/**
 * AI 模型配置（三组独立配置，支持环境变量覆盖）
 * 
 * 环境变量命名规则：
 *   多模态模型: VLM_*
 *   基础文本模型: LLM_BASIC_*
 *   加强文本模型: LLM_PRO_*
 * 
 * 每组包含: *_API_KEY, *_API_BASE, *_MODEL
 * 
 * 使用规则：
 *   - 只配 VLM: 所有模型都走 VLM
 *   - 配 VLM + (BASIC 或 PRO): 多模态走 VLM, 文本模型都走 BASIC/PRO
 *   - 三组全配: 各走各的
 *   - API_BASE 和 API_KEY 相同时仅 model name 不同 -> 同一服务不同模型
 * 
 * Token 限制：每日输入 token 限制 100k (deepseek-v4-flash)
 */
import dotenv from 'dotenv';
dotenv.config();

// 用户自定义 API 配置（每次请求由 middleware 设置，优先于 env）
let _userVlmConfig = null;
let _userTextConfig = null;

export function setUserApiConfig(cfg) {
  _userVlmConfig = cfg && cfg.vlmKey ? { key: cfg.vlmKey, base: cfg.vlmBase || '', model: cfg.vlmModel || '' } : null;
  _userTextConfig = cfg && cfg.textKey ? { key: cfg.textKey, base: cfg.textBase || '', model: cfg.textModel || '' } : null;
}

export function clearUserApiConfig() {
  _userVlmConfig = null;
  _userTextConfig = null;
}

// Token 限制存储（内存 + 持久化到文件）
const TOKEN_LIMIT_FILE = '/tmp/zhixue_token_usage.json';
const DAILY_TOKEN_LIMIT = 100000; // 100k tokens/day

function loadTokenUsage() {
  try {
    const data = JSON.parse(readFileSync(TOKEN_LIMIT_FILE, 'utf-8'));
    const today = new Date().toISOString().split('T')[0];
    if (data.date === today) return data.usage || 0;
  } catch {}
  return 0;
}

function saveTokenUsage(usage) {
  const today = new Date().toISOString().split('T')[0];
  writeFileSync(TOKEN_LIMIT_FILE, JSON.stringify({ date: today, usage }), 'utf-8');
}

let tokenUsage = loadTokenUsage();

function checkTokenLimit(estimatedTokens) {
  if (tokenUsage + estimatedTokens > DAILY_TOKEN_LIMIT) {
    throw new Error(`每日 token 额度已用尽 (${tokenUsage}/${DAILY_TOKEN_LIMIT})，请明天再试`);
  }
  tokenUsage += estimatedTokens;
  saveTokenUsage(tokenUsage);
}

// 从环境变量读取三组配置（兼容旧格式 DEEPSEEK_API_KEY）
import { readFileSync, writeFileSync } from 'fs';

function readConfig(prefix) {
  let key = process.env[`${prefix}_API_KEY`] || '';
  let base = process.env[`${prefix}_API_BASE`] || '';
  let model = process.env[`${prefix}_MODEL`] || '';
  // 兼容旧格式：DEEPSEEK_API_KEY / DEEPSEEK_BASE_URL / DEEPSEEK_PRO_MODEL
  if (!key && prefix === 'VLM' && process.env.DEEPSEEK_API_KEY) {
    key = process.env.DEEPSEEK_API_KEY;
    base = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1';
    model = process.env.DEEPSEEK_PRO_MODEL || 'deepseek-v4-pro';
  }
  if (!key && prefix === 'LLM_BASIC' && process.env.DEEPSEEK_API_KEY) {
    key = process.env.DEEPSEEK_API_KEY;
    base = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1';
    model = process.env.DEEPSEEK_FLASH_MODEL || 'deepseek-v4-flash';
  }
  if (!key && prefix === 'LLM_PRO' && process.env.DEEPSEEK_API_KEY) {
    key = process.env.DEEPSEEK_API_KEY;
    base = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1';
    model = process.env.DEEPSEEK_PRO_MODEL || 'deepseek-v4-pro';
  }
  return { key, base, model };
}

const vlm = readConfig('VLM');
const basic = readConfig('LLM_BASIC');
const pro = readConfig('LLM_PRO');

// 智能推断配置：文本模型强制使用 flash
let multimodal, basicText, advancedText;

if (vlm.key) {
  multimodal = vlm;
  // 文本模型统一使用 flash（节省成本）
  basicText = { ...basic, model: basic.model || 'deepseek-v4-flash' };
  advancedText = { ...pro, model: pro.model || 'deepseek-v4-flash' };
} else {
  const fallback = basic.key ? basic : (pro.key ? pro : null);
  multimodal = fallback;
  basicText = fallback ? { ...fallback, model: fallback.model || 'deepseek-v4-flash' } : null;
  advancedText = fallback ? { ...fallback, model: fallback.model || 'deepseek-v4-flash' } : null;
}

export function getMultimodalConfig() { return _userVlmConfig || multimodal; }
export function getBasicTextConfig() { return _userTextConfig || basicText; }
export function getProTextConfig() { return _userTextConfig || advancedText; }

/**
 * 调用 AI Chat Completions
 * @param {'multimodal'|'basic'|'pro'|'flash'} tier
 *   - 'multimodal': 多模态模型
 *   - 'basic' 或 'flash': 基础文本模型 (deepseek-v4-flash)
 *   - 'pro': 加强文本模型 (deepseek-v4-flash，节省成本)
 */
export async function chat(tier, messages, opts = {}) {
  // 兼容旧名称: 'flash' → 'basic'
  const actualTier = tier === 'flash' ? 'basic' : tier;
  const config = actualTier === 'multimodal' ? multimodal
    : actualTier === 'pro' ? advancedText
    : basicText;

  if (!config?.key) {
    throw new Error(`AI 模型未配置 (${tier})。请在 .env 中设置 VLM_API_KEY`);
  }

  // 预估 token（粗略：字符数 / 2）
  const estimatedTokens = JSON.stringify(messages).length / 2;
  checkTokenLimit(estimatedTokens);

  const body = {
    model: config.model,
    messages,
    temperature: opts.temperature ?? 0.6,
    max_tokens: opts.maxTokens ?? 4096,
    stream: !!opts.stream,
  };

  const res = await fetch(`${config.base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: opts.signal || (opts.timeout ? AbortSignal.timeout(opts.timeout) : undefined),
  });

  if (!res.ok) {
    const text = await res.text();
    // 如果是 429 (rate limit) 或 402 (quota exceeded)，尝试 MiniMax 兜底
    if ((res.status === 429 || res.status === 402) && tier !== 'multimodal') {
      console.warn('[DeepSeek] 额度用尽，自动切换到 MiniMax-M3 兜底...');
      const { minimaxTextChat } = await import('./minimax.js');
      const content = await minimaxTextChat(messages, { ...opts, temperature: opts.temperature ?? 0.6, maxTokens: opts.maxTokens ?? 4096 });
      return { content, usedMiniMax: true };
    }
    throw new Error(`API ${res.status}: ${text.slice(0, 200)}`);
  }

  if (body.stream) return res.body;
  const data = await res.json();
  return { content: data.choices?.[0]?.message?.content || '', usedMiniMax: false };
}

export async function streamToTokens(stream, onToken) {
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (data === '[DONE]') return;
      try {
        const json = JSON.parse(data);
        const delta = json.choices?.[0]?.delta?.content;
        if (delta) onToken(delta);
      } catch {}
    }
  }
}

export const SYSTEM_PROMPT = `你是一名资深的高中数学教师，教学风格严谨、结构清晰，绝不偷懒输出短句。

【核心原则】
1. 所有数学公式用 $...$ (行内) / $$...$$ (行间) 包裹。
2. 讲解按完整结构展开，不允许只列要点。
3. 例题给出完整题干+思路分析+标准解答+易错标注。
4. 回答时讲清"为什么这么做"和"怎么想到这么做"。
5. 涉及信息差、二级结论主动点出标注。
6. 难度定位严格匹配学生赛道（高考/强基/竞赛）。
7. 不允许中途改口，若有误显式写"纠错："。
8. Markdown 语法必须正确，段落间空行，粗体用 **文本**。

【输出格式】
- 正文用 Markdown，段落之间空一行。
- 结构化内容用表格、列表、代码块。`;
