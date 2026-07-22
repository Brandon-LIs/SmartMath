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

export async function getSubtitle(aid, cid, sessdata, bvid) {
  const hdrs = { ...HEADERS };
  if (sessdata) hdrs.Cookie = `SESSDATA=${sessdata}`;

  let subData = null;
  let subLan = '';
  let subSource = '';

  // 优先使用 bvid+cid 调用 player/v2（最准确）
  if (bvid) {
    try {
      const res = await request(
        `https://api.bilibili.com/x/player/v2?bvid=${bvid}&cid=${cid}`,
        { method: 'GET', headers: hdrs }
      );
      const text = await res.body.text();
      const d = JSON.parse(text);
      const subs = d?.data?.subtitle?.subtitles;
      if (subs?.length) {
        const pick = subs.find(s => s.lan === 'ai-zh') || subs.find(s => s.lan?.startsWith('zh')) || subs[0];
        if (pick?.subtitle_url) {
          subLan = pick.lan;
          subSource = 'player_v2_bvid';
          const subUrl = pick.subtitle_url.startsWith('//') ? `https:${pick.subtitle_url}` : pick.subtitle_url;
          subData = await fetchJSON(subUrl);
          if (subData?.body?.length) {
            subData._source = subSource;
            subData._lan = subLan;
          }
        }
      }
    } catch {}
  }

  // Method 1b: 用 aid 作为回退
  if (!subData?.body?.length) {
    for (const [url, extractFn] of [
      [`https://api.bilibili.com/x/player/v2?aid=${aid}&cid=${cid}`,
       (d) => d?.data?.subtitle?.subtitles],
      [`https://api.bilibili.com/x/web-interface/view?aid=${aid}`,
       (d) => d?.data?.subtitle?.list],
    ]) {
      try {
        const res = await request(url, { method: 'GET', headers: hdrs });
        const text = await res.body.text();
        let d;
        try { d = JSON.parse(text); } catch { continue; }
        const subs = extractFn(d);
        if (subs?.length) {
          const pick = subs.find(s => s.lan === 'ai-zh') || subs.find(s => s.lan?.startsWith('zh')) || subs[0];
          if (pick?.subtitle_url) {
            subLan = pick.lan;
            subSource = 'player_v2_aid';
            const subUrl = pick.subtitle_url.startsWith('//') ? `https:${pick.subtitle_url}` : pick.subtitle_url;
            subData = await fetchJSON(subUrl);
            if (subData?.body?.length) break;
          }
        }
      } catch {}
    }
  }

  // 验证字幕内容合理性
  if (subData?.body?.length) {
    const segments = subData.body
      .filter(b => b.content && b.content.trim().length > 1)
      .map(b => ({ from: b.from, to: b.to, text: b.content.trim() }));
    const totalText = segments.map(s => s.text).join('');
    // 至少 5 条字幕且总文字 >= 50 字
    if (segments.length >= 5 && totalText.length >= 50) {
      return {
        ok: true,
        subtitle: segments,
        lan: subLan,
        preview: segments.slice(0, 3).map(s => s.text).join(' / '),
      };
    }
  }

  // Method 2: 从视频页面 HTML 提取
  if (bvid) {
    try {
      const html = await fetchUrl(`https://www.bilibili.com/video/${bvid}`);
      // 匹配 __INITIAL_STATE__（用更稳健的正则）
      const stateMatch = html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*;\s*\n/);
      if (stateMatch) {
        try {
          const state = JSON.parse(stateMatch[1]);
          const subInfo = state?.videoData?.subtitle?.subtitles;
          if (subInfo?.length) {
            const pick = subInfo.find(s => s.lan === 'ai-zh') || subInfo.find(s => s.lan?.startsWith('zh')) || subInfo[0];
            if (pick?.subtitle_url) {
              const subUrl = pick.subtitle_url.startsWith('//') ? `https:${pick.subtitle_url}` : pick.subtitle_url;
              const data = await fetchJSON(subUrl);
              if (data?.body?.length) {
                const segments = data.body
                  .filter(b => b.content && b.content.trim().length > 1)
                  .map(b => ({ from: b.from, to: b.to, text: b.content.trim() }));
                if (segments.length >= 5) {
                  return { ok: true, subtitle: segments, lan: pick.lan, preview: segments.slice(0, 3).map(s => s.text).join(' / ') };
                }
              }
            }
          }
        } catch {}
      }
    } catch {}
  }

  return { ok: false, reason: 'no_subtitle', aid, cid };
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

import QRCode from 'qrcode';

// B站 passport 登录需要保持 Cookie 状态（跨请求）
let _passportCookies = '';

async function passportFetch(url) {
  const hdrs = {
    'User-Agent': UA,
    'Referer': 'https://www.bilibili.com/',
    'Origin': 'https://passport.bilibili.com',
  };
  if (_passportCookies) hdrs['Cookie'] = _passportCookies;
  const res = await request(url, { method: 'GET', headers: hdrs });
  // 捕获 Set-Cookie 用于后续请求
  const setCookie = res.headers['set-cookie'];
  if (setCookie) {
    const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
    for (const c of cookies) {
      const nameVal = c.split(';')[0];
      const parts = nameVal.split('=');
      if (parts.length >= 2 && !nameVal.includes('DELETED')) {
        const existing = _passportCookies ? _passportCookies.split('; ').filter(s => !s.startsWith(parts[0] + '=')) : [];
        existing.push(nameVal);
        _passportCookies = existing.join('; ');
      }
    }
  }
  const text = await res.body.text();
  try { return JSON.parse(text); } catch { return null; }
}

/**
 * B站扫码登录（服务端生成二维码，无需外部QR API）
 */
export async function getQRCode() {
  _passportCookies = ''; // 重置
  const data = await passportFetch('https://passport.bilibili.com/x/passport-login/web/qrcode/generate');
  if (!data || data.code !== 0) throw new Error('获取二维码失败');
  const qrUrl = data.data.url;
  const qrcodeKey = data.data.qrcode_key;
  const qrImage = await QRCode.toDataURL(qrUrl, { width: 280, margin: 3, errorCorrectionLevel: 'H', color: { dark: '#000', light: '#fff' } });
  return { url: qrUrl, qrcodeKey, qrImage };
}

/** 轮询扫码状态 */
export async function pollQRCode(qrcodeKey) {
  const data = await passportFetch(`https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=${encodeURIComponent(qrcodeKey)}`);
  if (!data || data.code !== 0) return { status: 'error', message: '轮询失败' };
  const code = data.data?.code;
  if (code === 0) {
    const cookies = data.data?.cookie_info?.cookies || [];
    let sessdata = cookies.find(c => c.name === 'SESSDATA')?.value || '';
    // 部分新版 B站 API 可能将 SESSDATA 放在 URL 参数中
    if (!sessdata && data.data?.url) {
      const u = new URL(data.data.url);
      sessdata = u.searchParams.get('SESSDATA') || u.searchParams.get('sessdata') || '';
    }
    return { status: 'ok', sessdata, refreshToken: data.data.refresh_token || '' };
  }
  if (code === 86038) return { status: 'expired', message: '二维码已过期，请刷新重试' };
  if (code === 86090) return { status: 'scanned', message: '已扫码，请在手机上确认' };
  return { status: 'waiting', message: '等待扫码...' };
}

/**
 * 获取 B 站视频播放地址（支持 1080P+）
 * 需要有效 SESSDATA 才能获取高清画质
 */
export async function getPlayUrl(bvid, qn = 80, sessdata = '') {
  const hdrs = { ...HEADERS };
  if (sessdata) hdrs.Cookie = `SESSDATA=${sessdata}`;

  const info = await getVideoInfo(bvid);
  const cid = info.pages[0]?.cid;
  if (!cid) throw new Error('无法获取视频 cid');

  const data = await fetchJSON(
    `https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=${qn}&fourk=1&fnver=0&fnval=0&platform=html5`,
    hdrs,
  );
  if (!data || data.code !== 0) throw new Error(`获取播放地址失败: ${data?.message}`);
  const d = data.data;
  return {
    quality: d.quality,
    acceptQuality: d.accept_quality || [],
    acceptDescription: d.accept_description || [],
    videoUrls: (d.durl || []).map(u => ({ url: u.url, backupUrl: u.backup_url?.[0], size: u.size })),
    dash: null,
  };
}
