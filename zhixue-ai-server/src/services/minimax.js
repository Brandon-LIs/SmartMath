/**
 * MiniMax-M3 多模态模型服务
 * 既用于图片/音频识别，也用于文本对话（DeepSeek 额度用尽时的兜底）
 * 
 * 配置来源：环境变量 VLM_API_KEY / VLM_API_BASE / VLM_MODEL
 */
import { getMultimodalConfig } from './deepseek.js';

/**
 * 通用 MiniMax Chat Completions（文本对话 + 多模态）
 */
async function minimaxChat(messages, opts = {}) {
  const config = getMultimodalConfig();
  if (!config?.key) {
    throw new Error('多模态模型未配置，请在 .env 中设置 VLM_API_KEY');
  }

  const body = {
    model: config.model,
    messages,
    max_tokens: opts.maxTokens || 4096,
    temperature: opts.temperature ?? 0.6,
    stream: !!opts.stream,
  };

  const res = await fetch(`${config.base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`MiniMax error: ${res.status} ${text.slice(0, 200)}`);
  }
  if (body.stream) return res.body;
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

/**
 * MiniMax 文本对话（DeepSeek 额度用尽时的兜底）
 */
export async function minimaxTextChat(messages, opts = {}) {
  return await minimaxChat(messages, { ...opts, temperature: opts.temperature ?? 0.6, maxTokens: opts.maxTokens || 4096 });
}

/**
 * 多模态图片理解
 */
export async function visionChat(imageUrl, prompt, opts = {}) {
  const messages = [
    {
      role: 'user',
      content: [
        { type: 'image_url', image_url: { url: imageUrl } },
        { type: 'text', text: prompt },
      ],
    },
  ];
  return await minimaxChat(messages, { maxTokens: opts.maxTokens || 2048, temperature: opts.temperature || 0.6, stream: !!opts.stream });
}

/**
 * 识别数学题图片
 */
export async function solveMathImage(imageUrl) {
  const prompt = `请识别这张图片中的数学题目。
1. 先用 LaTeX 还原题目文字（公式用 $$...$$）
2. 然后给出完整解答
3. 标出关键步骤和易错点
如果图片中不是数学题或看不清，请如实告知。`;
  return await visionChat(imageUrl, prompt, { temperature: 0.4, maxTokens: 4096 });
}

/**
 * 语音转文字 + 数学解答
 */
export async function audioMathQuestion(audioBase64, format = 'wav') {
  const config = getMultimodalConfig();
  if (!config?.key) throw new Error('多模态模型未配置');

  const messages = [
    {
      role: 'user',
      content: [
        { type: 'input_audio', input_audio: { data: audioBase64, format } },
        { type: 'text', text: '请识别这段语音中的数学问题，然后用 LaTeX 公式还原题目并解答。' },
      ],
    },
  ];

  const body = { model: config.model, messages, max_tokens: 2048, temperature: 0.4 };
  const res = await fetch(`${config.base}/chat/completions`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${config.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Audio API error: ${res.status}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}
