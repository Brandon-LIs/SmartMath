import { request } from 'undici';
import crypto from 'crypto';
import dotenv from 'dotenv';
dotenv.config();

// 参考 BiliGPT：使用 SESSDATA 提升API配额
// 从环境变量读取，用户可在 .env 中配置
const SESSDATA = process.env.BILIBILI_SESSDATA || '';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const HEADERS = {
  'User-Agent': UA,
  'Referer': 'https://www.bilibili.com/',
  'Origin': 'https://www.bilibili.com',
  ...(SESSDATA ? { 'Cookie': `SESSDATA=${SESSDATA}` } : {}),
};

const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
  27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
  37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];

let _wbiKeys = null;
let _wbiKeyExpires = 0;

async function fetchUrl(url) {
  const res = await request(url, { method: 'GET', headers: HEADERS });
  const text = await res.body.text();
  return text;
}

async function fetchJSON(url) {
  const text = await fetchUrl(url);
  try { return JSON.parse(text); } catch { return null; }
}

/** 获取 WBI 签名密钥 */
export async function getWbiKeys(forceRefresh = false) {
  if (!forceRefresh && _wbiKeys && Date.now() < _wbiKeyExpires) return _wbiKeys;
  const data = await fetchJSON('https://api.bilibili.com/x/web-interface/nav');
  if (!data || data.code !== 0 || !data.data?.wbi_img) return null;
  const img = data.data.wbi_img;
  const imgKey = img.img_url.split('/').pop().split('.')[0];
  const subKey = img.sub_url.split('/').pop().split('.')[0];
  _wbiKeys = { imgKey, subKey, mixinKey: getMixinKey(imgKey + subKey) };
  _wbiKeyExpires = Date.now() + 3600000; // 1h cache
  return _wbiKeys;
}

function getMixinKey(orig) {
  let s = '';
  for (const i of MIXIN_KEY_ENC_TAB) s += orig[i] || '';
  return s.slice(0, 32);
}

/** 对参数进行 WBI 签名 */
function signParams(params, mixinKey) {
  params.wts = Math.floor(Date.now() / 1000);
  const sorted = Object.keys(params).sort();
  const parts = [];
  for (const k of sorted) {
    const v = String(params[k]).replace(/[!'()*]/g, '');
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  }
  const query = parts.join('&');
  params.w_rid = crypto.createHash('md5').update(query + mixinKey).digest('hex');
  return params;
}

/** 带 WBI 签名的 API 请求 */
async function wbiFetch(apiPath, params = {}) {
  const keys = await getWbiKeys();
  if (keys) {
    try {
      const signed = signParams({ ...params }, keys.mixinKey);
      const qs = new URLSearchParams(signed).toString();
      const data = await fetchJSON(`https://api.bilibili.com${apiPath}?${qs}`);
      if (data && data.code === 0) return data;
    } catch {}
  }
  // Fallback: without WBI
  const qs = new URLSearchParams(params).toString();
  return await fetchJSON(`https://api.bilibili.com${apiPath}${qs ? '?' + qs : ''}`);
}

export function parseBvid(input) {
  if (!input) return null;
  const m1 = String(input).match(/BV[0-9A-Za-z]{10}/);
  if (m1) return m1[0];
  const m2 = String(input).match(/av(\d+)/i);
  return m2 ? m2[1] : null;
}

export async function getVideoInfo(bvid) {
  const data = await wbiFetch('/x/web-interface/view', { bvid });
  if (!data || data.code !== 0) throw new Error(`getVideoInfo 失败: ${data?.message || 'unknown'}`);
  const d = data.data;
  return {
    bvid: d.bvid, aid: d.aid, title: d.title, desc: d.desc, pic: d.pic,
    duration: d.duration, owner: d.owner,
    pages: (d.pages || []).map(p => ({ cid: p.cid, page: p.page, part: p.part, duration: p.duration })),
  };
}

export async function getSubtitle(aid, cid, sessdata) {
  const hdrs = { ...HEADERS };
  if (sessdata) hdrs.Cookie = `SESSDATA=${sessdata}`;
  const res = await request(`https://api.bilibili.com/x/player/wbi/v2?aid=${aid}&cid=${cid}`, {
    method: 'GET', headers: hdrs,
  });
  const text = await res.body.text();
  let playerInfo;
  try { playerInfo = JSON.parse(text); } catch { return { ok: false, reason: 'parse_error' }; }
  const subs = playerInfo?.data?.subtitle?.subtitles || [];
  if (!subs.length) return { ok: false, reason: 'no_subtitle', player: playerInfo?.data };
  const pick = subs.find(s => s.lan === 'ai-zh') || subs.find(s => s.lan?.startsWith('zh')) || subs[0];
  const subUrl = pick.subtitle_url.startsWith('//') ? `https:${pick.subtitle_url}` : pick.subtitle_url;
  const subData = await fetchJSON(subUrl);
  if (!subData?.body) return { ok: false, reason: 'subtitle_empty' };
  const lines = subData.body.map(b => ({ from: b.from, to: b.to, text: b.content }));
  return { ok: true, subtitle: lines, lan: pick.lan };
}

export function sliceSubtitleAround(subtitle, seconds, windowSec = 15) {
  const from = Math.max(0, seconds - windowSec);
  const to = seconds + windowSec;
  return subtitle.filter(s => s.from <= to && s.to >= from);
}

export function subtitleToText(subtitleSlice) {
  if (!subtitleSlice?.length) return '(该时间点附近没有可用字幕)';
  return subtitleSlice.map(s => `[${s.from.toFixed(1)}-${s.to.toFixed(1)}s] ${s.text}`).join('\n');
}

export function describeFrame(seconds, videoInfo) {
  return {
    note: `当前播放时间约 ${seconds.toFixed(1)} 秒`,
    video_title: videoInfo?.title || '', up: videoInfo?.owner?.name || '', pic: videoInfo?.pic || '',
  };
}

/** UP 主的视频列表（用 WBI 签名） */
export async function getUpVideos(mid, page = 1, pageSize = 50) {
  const data = await wbiFetch('/x/space/wbi/arc/search', { mid: String(mid), ps: String(pageSize), pn: String(page), order: 'pubdate' });
  if (!data?.data?.list?.vmedias) return [];
  return data.data.list.vmedias.map(v => ({
    bvid: v.bvid, title: v.title, pic: v.cover || '',
    duration: v.length || 0, play: v.stat?.view || 0, pubdate: v.pubdate || 0,
  }));
}

/** B 站搜索（带 WBI 尝试） */
export async function searchBilibili(keyword, page = 1, order = 'click') {
  let data;
  // Try with WBI first
  const keys = await getWbiKeys();
  if (keys) {
    const params = signParams({ search_type: 'video', keyword, page: String(page), order }, keys.mixinKey);
    const qs = new URLSearchParams(params).toString();
    data = await fetchJSON(`https://api.bilibili.com/x/web-interface/search/type?${qs}`);
  }
  if (!data || data.code !== 0) {
    const qs = `search_type=video&keyword=${encodeURIComponent(keyword)}&page=${page}&order=${order}`;
    data = await fetchJSON(`https://api.bilibili.com/x/web-interface/search/type?${qs}`);
  }
  if (!data?.data?.result) return [];
  return data.data.result.map(v => ({
    bvid: v.bvid, aid: v.aid,
    title: (v.title || '').replace(/<[^>]+>/g, '').trim(),
    author: v.author, mid: v.mid, play: v.play,
    duration: v.duration, pic: v.pic,
    description: (v.description || '').replace(/<[^>]+>/g, '').trim().slice(0, 200),
    tag: v.tag,
  }));
}

/** 从 HTML 页面中提取视频列表（终极 fallback，当 API 全被限流时） */
export async function getUpVideosFromHtml(mid) {
  try {
    const html = await fetchUrl(`https://space.bilibili.com/${mid}/video`);
    const matches = html.match(/BV[0-9A-Za-z]{10}/g) || [];
    const unique = [...new Set(matches)];
    const results = [];
    for (const bvid of unique.slice(0, 100)) {
      try {
        const info = await getVideoInfo(bvid);
        results.push({
          bvid, title: info.title, pic: info.pic,
          duration: info.duration, play: 0, pubdate: 0,
        });
        await new Promise(r => setTimeout(r, 500));
      } catch {}
    }
    return results;
  } catch { return []; }
}

/**
 * B站扫码登录
 */

/** 获取登录二维码 */
export async function getQRCode() {
  const data = await fetchJSON('https://passport.bilibili.com/x/passport-login/web/qrcode/generate');
  if (!data || data.code !== 0) throw new Error('获取二维码失败');
  return {
    url: data.data.url,
    qrcodeKey: data.data.qrcode_key,
  };
}

/** 轮询扫码状态 */
export async function pollQRCode(qrcodeKey) {
  const data = await fetchJSON(`https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=${qrcodeKey}`);
  if (!data || data.code !== 0) return { status: 'error', message: '轮询失败' };
  const statusCode = data.data?.code;
  // 0=已登录, 86101=未扫码, 86090=已扫码未确认, 86038=过期
  if (statusCode === 0) {
    // 登录成功，从 cookie_info 提取 SESSDATA
    const cookies = data.data?.cookie_info?.cookies || [];
    const sessdataCookie = cookies.find(c => c.name === 'SESSDATA');
    const sessdata = sessdataCookie?.value || '';
    // 如果 cookie_info 中没有，尝试从 setCookie 头找（备用）
    return { status: 'ok', sessdata: sessdata || '', refreshToken: data.data.refresh_token || '' };
  }
  if (statusCode === 86038) return { status: 'expired', message: '二维码已过期' };
  if (statusCode === 86090) return { status: 'scanned', message: '已扫码，请在手机上确认' };
  return { status: 'waiting', message: '等待扫码...' };
}
