export const api = {};

const BASE = '/api';

const SESSDATA_KEY = 'zhixue_bili_sessdata';
function getSessdata() { return localStorage.getItem(SESSDATA_KEY) || ''; }

const AUTH_TOKEN_KEY = 'zhixue_auth_token';
function getAuthToken() { return localStorage.getItem(AUTH_TOKEN_KEY) || ''; }

const API_CONFIG_KEY = 'zhixue_api_config';
function getApiConfig() {
  try { return JSON.parse(localStorage.getItem(API_CONFIG_KEY) || '{}'); } catch { return {}; }
}

async function http(path, opts) {
  const headers = { 'Content-Type': 'application/json', ...(opts?.headers || {}) };
  const token = getAuthToken();
  if (token) headers['X-Auth-Token'] = token;
  const sess = getSessdata();
  if (sess) headers['X-Bili-Sessdata'] = sess;
  // 传递用户自定义API配置
  const cfg = getApiConfig();
  if (cfg.vlmKey) headers['X-Api-Vlm-Key'] = cfg.vlmKey;
  if (cfg.vlmBase) headers['X-Api-Vlm-Base'] = cfg.vlmBase;
  if (cfg.vlmModel) headers['X-Api-Vlm-Model'] = cfg.vlmModel;
  if (cfg.textKey) headers['X-Api-Text-Key'] = cfg.textKey;
  if (cfg.textBase) headers['X-Api-Text-Base'] = cfg.textBase;
  if (cfg.textModel) headers['X-Api-Text-Model'] = cfg.textModel;
  const res = await fetch(BASE + path, {
    headers,
    ...opts,
    body: opts?.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) { const t = await res.text(); throw new Error(t); }
  return res.json();
}

async function ssePost(path, body, onDelta, opts = {}) {
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
  const sess = getSessdata();
  if (sess) headers['X-Bili-Sessdata'] = sess;
  const cfg = getApiConfig();
  if (cfg.vlmKey) headers['X-Api-Vlm-Key'] = cfg.vlmKey;
  if (cfg.vlmBase) headers['X-Api-Vlm-Base'] = cfg.vlmBase;
  if (cfg.vlmModel) headers['X-Api-Vlm-Model'] = cfg.vlmModel;
  if (cfg.textKey) headers['X-Api-Text-Key'] = cfg.textKey;
  if (cfg.textBase) headers['X-Api-Text-Base'] = cfg.textBase;
  if (cfg.textModel) headers['X-Api-Text-Model'] = cfg.textModel;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts.timeout || 180000); // 3分钟超时

  try {
    const res = await fetch(BASE + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(await res.text());

    const reader = res.body.getReader();
    const dec = new TextDecoder('utf-8');
    let buf = '';
    let lastHeartbeat = Date.now();
    
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const blocks = buf.split('\n\n');
      buf = blocks.pop() || '';
      
      for (const block of blocks) {
        if (!block.trim()) continue;
        if (block.startsWith(':')) { // heartbeat
          lastHeartbeat = Date.now();
          continue;
        }
        let ds = '';
        for (const l of block.split('\n')) { 
          if (l.startsWith('data:')) ds += l.slice(5).trim(); 
        }
        if (!ds) continue;
        try { 
          const d = JSON.parse(ds); 
          if (d.delta) onDelta(d.delta);
          if (d.done) return; // 服务端发送结束信号
        } catch {}
      }
    }
  } catch (e) {
    clearTimeout(timeout);
    if (e.name === 'AbortError') throw new Error('请求超时，请重试');
    throw e;
  }
}

api.me = () => http('/me');
api.updateMe = (b) => http('/me', { method: 'POST', body: b });
api.knowledgeGraph = () => http('/knowledge/graph');
api.recommendVideos = () => http('/recommend/videos');
api.videos = (q) => http('/videos' + (q ? '?' + new URLSearchParams(q) : ''));
api.searchLocal = (k) => http('/bilibili/search/ai?keyword=' + encodeURIComponent(k));
api.searchBili = (k) => http('/bilibili/search?keyword=' + encodeURIComponent(k));
api.videoInfo = (bv) => http('/bilibili/info', { method: 'POST', body: { bvid: bv } });
api.videoSubtitle = (bv) => http('/bilibili/subtitle', { method: 'POST', body: { bvid: bv } });
api.generateNote = (b) => http('/notes/generate', { method: 'POST', body: b });
api.videoNoteSSE = (b, cb) => ssePost('/notes/video-full', b, cb);
api.qaStream = (b, cb) => ssePost('/qa/stream', b, cb);
api.subtitleSlice = (b) => http('/bilibili/subtitle-slice', { method: 'POST', body: b });
api.generatePaper = (b) => http('/papers/generate', { method: 'POST', body: b });
api.paperStream = (b, cb) => ssePost('/papers/generate-stream', b, cb);
api.importUp = (b) => http('/videos/import-up', { method: 'POST', body: b });
api.listPapers = () => http('/papers');
api.getPaper = (id) => http('/papers/' + id);
api.mastery = () => http('/mastery');
api.updateMastery = (b) => http('/mastery/update', { method: 'POST', body: b });
api.wrong = () => http('/wrong');
api.addWrong = (b) => http('/wrong/add', { method: 'POST', body: b });
api.delWrong = (id) => http('/wrong/' + id, { method: 'DELETE' });
api.recommend = () => http('/recommend');
api.recordWatch = (b) => http('/watch/record', { method: 'POST', body: b });
api.ups = () => http('/videos/up-all');
api.chapters = () => http('/videos/chapters');
api.visionSolve = (b) => http('/vision/solve', { method: 'POST', body: b });
api.featured = () => http('/videos/featured');
api.qrLogin = () => http('/bilibili/qr-login');
api.qrPoll = (key) => http('/bilibili/qr-poll?key=' + encodeURIComponent(key));
api.biliPlayUrl = (bvid, qn) => http('/bilibili/playurl?bvid=' + bvid + '&qn=' + (qn || 80));
api.videosByUp = () => http('/videos/by-up');
api.videosByChapter = () => http('/videos/by-chapter');
api.videosRandom = (count, level) => http('/videos/random?count=' + (count || 12) + (level ? '&level=' + level : ''));

// Auth
api.register = (b) => http('/auth/register', { method: 'POST', body: b });
api.login = (b) => http('/auth/login', { method: 'POST', body: b });

// Watch
api.watchSave = (b) => http('/watch/save', { method: 'POST', body: b });
api.watchHistory = () => http('/watch/history');
api.watchContinue = () => http('/watch/continue');

// Favorites
api.favoriteAdd = (b) => http('/favorite/add', { method: 'POST', body: b });
api.favoriteRemove = (b) => http('/favorite/remove', { method: 'POST', body: b });
api.favoriteList = () => http('/favorite/list');
api.favoriteCheck = (bvid) => http('/favorite/check?bvid=' + bvid);

// Watch Later
api.watchLaterAdd = (b) => http('/watch-later/add', { method: 'POST', body: b });
api.watchLaterRemove = (b) => http('/watch-later/remove', { method: 'POST', body: b });
api.watchLaterList = () => http('/watch-later/list');

// 资料库
api.docsList = () => http('/docs/list');
api.docsUpload = (b) => http('/docs/upload', { method: 'POST', body: b });
api.docsDelete = (b) => http('/docs/delete', { method: 'POST', body: b });

// AI 自主讲课
api.aitutorOutline = (b) => http('/aitutor/generate-outline', { method: 'POST', body: b });
api.aitutorScene = (b) => http('/aitutor/generate-scene', { method: 'POST', body: b });
api.aitutorFull = (b) => http('/aitutor/generate-full', { method: 'POST', body: b });
api.aitutorFullStream = (b, cb) => ssePost('/aitutor/generate-full-stream', b, cb);
api.aitutorTTS = (b) => http('/aitutor/tts', { method: 'POST', body: b });
api.aitutorVoices = () => http('/aitutor/voices');
