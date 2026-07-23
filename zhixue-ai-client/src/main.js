import { api } from './api.js';
import { renderMarkdown, appendDelta, parseMd } from './md.js';

// B站 SESSDATA（存储在localStorage，可用户自填）
const SESSDATA_KEY = 'zhixue_bili_sessdata';
const AUTH_TOKEN_KEY = 'zhixue_auth_token';

function getAuthToken() { return localStorage.getItem(AUTH_TOKEN_KEY) || ''; }
function setAuthToken(val) { localStorage.setItem(AUTH_TOKEN_KEY, val); }

const API_CONFIG_KEY = 'zhixue_api_config';
function getApiConfig() {
  try { return JSON.parse(localStorage.getItem(API_CONFIG_KEY) || '{}'); } catch { return {}; }
}
function setApiConfig(val) { localStorage.setItem(API_CONFIG_KEY, JSON.stringify(val)); }

function getSessdata() { return localStorage.getItem(SESSDATA_KEY) || ''; }
function setSessdata(val) { localStorage.setItem(SESSDATA_KEY, val); }

const $$ = s => document.querySelector(s);
const el = id => document.getElementById(id);

let state = { user: null, pages: {} };
let currentPage = 'home';
let qrPollTimer = null;
let pageCleanup = null;

// Toast 通知系统
function showToast(msg, type = 'info', duration = 4000) {
  const container = document.getElementById('toast-container') || (() => {
    const c = document.createElement('div');
    c.id = 'toast-container';
    c.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:9999;display:flex;flex-direction:column;gap:8px;pointer-events:none;';
    document.body.appendChild(c);
    return c;
  })();
  const toast = document.createElement('div');
  const colors = { info: '#2563eb', success: '#16a34a', warning: '#f59e0b', error: '#ef4444' };
  toast.style.cssText = `background:${colors[type]};color:#fff;padding:12px 16px;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.15);font-size:13px;max-width:320px;animation:slideIn .3s ease;pointer-events:auto;`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => { toast.style.animation = 'slideOut .3s ease'; setTimeout(() => toast.remove(), 300); }, duration);
}

// 添加 toast 动画样式
const style = document.createElement('style');
style.textContent = '@keyframes slideIn{from{opacity:0;transform:translateX(100px)}to{opacity:1;transform:translateX(0)}}@keyframes slideOut{from{opacity:1;transform:translateX(0)}to{opacity:0;transform:translateX(100px)}}';
document.head.appendChild(style);

function showSettings() {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.3);z-index:100;display:flex;align-items:center;justify-content:center;';
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  overlay.innerHTML = `
    <div class="card card-pad" style="width:420px;max-width:90vw;">
      <div style="display:flex;justify-content:space-between;margin-bottom:12px;">
        <h3 style="font-size:16px;">⚙️ 设置</h3>
        <button class="btn" id="settings-close" style="padding:4px 10px;">✕</button>
      </div>
      
      <div style="margin-bottom:12px;padding:10px;background:#f8fafc;border-radius:8px;">
        <div style="font-size:13px;font-weight:600;margin-bottom:6px;">👤 账号</div>
        <div id="auth-area">
          ${getAuthToken() ? '<div style="font-size:12px;color:#16a34a;">✅ 已登录 <button class="btn" id="logout-btn" style="font-size:10px;padding:2px 8px;">退出</button></div>' : `
            <div style="display:flex;gap:6px;margin-bottom:4px;">
              <input id="login-name" class="input" placeholder="用户名" style="flex:1;">
              <input id="login-pass" class="input" type="password" placeholder="密码" style="flex:1;">
            </div>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-primary" id="login-btn" style="flex:1;">登录</button>
              <button class="btn" id="register-btn" style="flex:1;">注册</button>
            </div>
            <div id="auth-msg" style="font-size:11px;color:#64748b;margin-top:4px;"></div>
          `}
        </div>
      </div>
      
      <div style="margin-bottom:14px;">
        <div style="font-size:13px;font-weight:600;margin-bottom:6px;">🔑 B站登录（可选 · 提升画质和API配额）</div>
        <div id="qr-area" style="text-align:center;padding:12px;background:#f8fafc;border-radius:8px;min-height:140px;display:flex;flex-direction:column;align-items:center;justify-content:center;">
          <button class="btn btn-primary" id="qr-start">📱 扫码登录 B站</button>
          <div style="font-size:11px;color:#64748b;margin-top:6px;">使用 B站 App 扫码</div>
        </div>
        <div style="display:flex;gap:6px;margin-top:8px;">
          <input id="sd-input" class="input" placeholder="或手动粘贴 SESSDATA..." value="${getSessdata()}" style="flex:1;">
          <button class="btn btn-primary" id="sd-save">保存</button>
        </div>
        ${getSessdata() ? '<div style="font-size:11px;color:#16a34a;margin-top:4px;">✅ 已配置 SESSDATA</div>' : ''}
      </div>

      <div style="border-top:1px solid #e2e8f0;padding-top:10px;">
        <div style="font-size:13px;font-weight:600;margin-bottom:6px;">🧠 AI 模型配置（可选）</div>
        <div style="font-size:11px;color:#64748b;margin-bottom:8px;">留空则使用服务器默认的 DeepSeek</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <div><label style="font-size:11px;color:#64748b;">VLM Key</label><input id="cfg-vlm-key" class="input" placeholder="sk-..." style="font-size:12px;"></div>
          <div><label style="font-size:11px;color:#64748b;">VLM Base URL</label><input id="cfg-vlm-base" class="input" placeholder="https://api.openai.com/v1" style="font-size:12px;"></div>
          <div><label style="font-size:11px;color:#64748b;">VLM Model</label><input id="cfg-vlm-model" class="input" placeholder="gpt-4o" style="font-size:12px;"></div>
          <div><label style="font-size:11px;color:#64748b;">Text Key</label><input id="cfg-text-key" class="input" placeholder="sk-..." style="font-size:12px;"></div>
          <div><label style="font-size:11px;color:#64748b;">Text Base URL</label><input id="cfg-text-base" class="input" placeholder="https://api.openai.com/v1" style="font-size:12px;"></div>
          <div><label style="font-size:11px;color:#64748b;">Text Model</label><input id="cfg-text-model" class="input" placeholder="gpt-4o" style="font-size:12px;"></div>
        </div>
        <div style="display:flex;gap:6px;margin-top:8px;align-items:center;">
          <button class="btn btn-primary" id="cfg-save">保存配置</button>
          <span id="cfg-status" style="font-size:11px;color:#64748b;"></span>
        </div>
      </div>
      <div style="border-top:1px solid #e2e8f0;padding-top:10px;margin-top:10px;">
        <div style="font-size:12px;color:#64748b;">💡 不登录也能正常使用。登录B站后可获得高清画质和更好字幕体验。</div>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  el('settings-close').addEventListener('click', () => overlay.remove());
  
  // 登录/注册
  const authArea = el('auth-area');
  el('login-btn')?.addEventListener('click', async () => {
    const name = el('login-name')?.value.trim();
    const pass = el('login-pass')?.value.trim();
    if (!name || !pass) { el('auth-msg').textContent = '请填写用户名和密码'; return; }
    el('auth-msg').textContent = '登录中...';
    try {
      const r = await api.login({ name, password: pass });
      if (r.token) { setAuthToken(r.token); el('auth-area').innerHTML = '<div style="font-size:12px;color:#16a34a;">✅ 已登录 <button class="btn" id="logout-btn" style="font-size:10px;padding:2px 8px;">退出</button></div>'; setupLogout(); }
      else el('auth-msg').textContent = r.error || '登录失败';
    } catch(e) { el('auth-msg').textContent = '登录失败: ' + e.message; }
  });
  el('register-btn')?.addEventListener('click', async () => {
    const name = el('login-name')?.value.trim();
    const pass = el('login-pass')?.value.trim();
    if (!name || !pass) { el('auth-msg').textContent = '请填写用户名和密码'; return; }
    el('auth-msg').textContent = '注册中...';
    try {
      const r = await api.register({ name, password: pass });
      if (r.token) { setAuthToken(r.token); el('auth-area').innerHTML = '<div style="font-size:12px;color:#16a34a;">✅ 已登录 <button class="btn" id="logout-btn" style="font-size:10px;padding:2px 8px;">退出</button></div>'; setupLogout(); }
      else el('auth-msg').textContent = r.error || '注册失败';
    } catch(e) { el('auth-msg').textContent = '注册失败: ' + e.message; }
  });
  function setupLogout() {
    el('logout-btn')?.addEventListener('click', () => { setAuthToken(''); el('auth-area').innerHTML = '<div style="font-size:12px;">已退出</div>'; });
  }
  function updateTopbarAuth() {
    const token = getAuthToken();
    const btn = el('topbar-login');
    if (token) { btn.textContent = '👤 已登录'; btn.classList.remove('btn-primary'); btn.classList.add('btn'); }
    else { btn.textContent = '🔑 登录'; btn.classList.remove('btn'); btn.classList.add('btn-primary'); }
  }
  setupLogout();
  updateTopbarAuth();
  
  // 登录/注册成功后更新顶部栏
  function onAuthSuccess() {
    updateTopbarAuth();
    overlay.remove();
  }
  // 修改登录/注册成功回调
  el('login-btn')?.addEventListener('click', async () => {
    const name = el('login-name')?.value.trim();
    const pass = el('login-pass')?.value.trim();
    if (!name || !pass) { el('auth-msg').textContent = '请填写用户名和密码'; return; }
    el('auth-msg').textContent = '登录中...';
    try {
      const r = await api.login({ name, password: pass });
      if (r.token) { setAuthToken(r.token); onAuthSuccess(); }
      else el('auth-msg').textContent = r.error || '登录失败';
    } catch(e) { el('auth-msg').textContent = '登录失败: ' + e.message; }
  });
  el('register-btn')?.addEventListener('click', async () => {
    const name = el('login-name')?.value.trim();
    const pass = el('login-pass')?.value.trim();
    if (!name || !pass) { el('auth-msg').textContent = '请填写用户名和密码'; return; }
    el('auth-msg').textContent = '注册中...';
    try {
      const r = await api.register({ name, password: pass });
      if (r.token) { setAuthToken(r.token); onAuthSuccess(); }
      else el('auth-msg').textContent = r.error || '注册失败';
    } catch(e) { el('auth-msg').textContent = '注册失败: ' + e.message; }
  });
  el('sd-save').addEventListener('click', () => {
    const val = el('sd-input').value.trim();
    setSessdata(val);
    overlay.remove();
    alert(val ? 'SESSDATA 已保存！刷新页面后生效。' : '已清除 SESSDATA');
  });
  
  // QR扫码登录
  el('qr-start').addEventListener('click', async () => {
    const area = el('qr-area');
    clearInterval(qrPollTimer);
    area.innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div> 获取二维码...';
    try {
      const r = await api.qrLogin();
      area.innerHTML = `
        <div style="text-align:center;">
          <img src="${r.qrImage}" style="width:240px;height:240px;border-radius:10px;margin-bottom:6px;border:6px solid #fff;box-shadow:0 2px 16px rgba(0,0,0,.08);" alt="扫码登录B站">
          <div style="font-size:13px;font-weight:600;color:#1a2640;">请使用 B站 App 扫码</div>
          <div style="font-size:11px;color:#64748b;margin-top:2px;">打开 B站 → 点右上角「扫一扫」</div>
          <div style="font-size:10px;color:#ef4444;margin-top:6px;word-break:break-all;" id="qr-status">等待扫码中...</div>
          <div style="margin-top:6px;display:flex;gap:6px;justify-content:center;flex-wrap:wrap;">
            <button class="btn" id="qr-cancel" style="font-size:11px;">取消</button>
            <button class="btn" id="qr-url-btn" style="font-size:11px;">🔗 手动打开</button>
          </div>
        </div>`;
      
      el('qr-cancel').addEventListener('click', () => { clearInterval(qrPollTimer); area.innerHTML = '<button class="btn btn-primary" id="qr-start">📱 扫码登录 B站</button><div style="font-size:11px;color:#64748b;margin-top:6px;">使用 B站 App 扫码</div>'; });
      el('qr-url-btn').addEventListener('click', () => window.open(r.url, '_blank'));
      
      qrPollTimer = setInterval(async () => {
        try {
          const p = await api.qrPoll(r.qrcodeKey);
          const statusEl = el('qr-status');
          if (p.status === 'ok' && p.sessdata) {
            clearInterval(qrPollTimer);
            setSessdata(p.sessdata);
            el('sd-input').value = p.sessdata;
            area.innerHTML = '<div style="color:#16a34a;font-size:14px;text-align:center;">✅ 登录成功！SESSDATA 已自动填入</div>';
            onAuthSuccess();
          } else if (p.status === 'expired') {
            clearInterval(qrPollTimer);
            area.innerHTML = '<div style="color:#ef4444;font-size:13px;margin-bottom:6px;text-align:center;">二维码已过期，请重试</div><div style="text-align:center;"><button class="btn btn-primary" id="qr-retry">重新获取</button></div>';
          } else if (p.status === 'scanned') {
            if (statusEl) statusEl.textContent = '✅ 已扫码！请在手机上确认...';
          } else {
            if (statusEl) statusEl.textContent = (p.message || '等待扫码...') + ' (轮询中)';
          }
        } catch(e) {
          const statusEl = el('qr-status');
          if (statusEl) statusEl.textContent = '轮询异常: ' + e.message;
        }
      }, 2000);
    } catch(e) {
      area.innerHTML = '<div style="color:#ef4444;font-size:13px;text-align:center;">获取二维码失败: ' + e.message + '</div><div style="text-align:center;margin-top:6px;"><button class="btn btn-primary" id="qr-retry">重试</button></div>';
    }
  });
}

async function init() {
  // api.me() 加超时，防止阻塞首页
  try {
    state.user = await Promise.race([
      api.me().then(r => r.user),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000))
    ]);
  } catch { state.user = { name: '同学', level: 'L2', track: 'exam' }; }

  document.querySelectorAll('[data-page]').forEach(n =>
    n.addEventListener('click', () => go(n.dataset.page)));

  el('lv').addEventListener('change', e => { api.updateMe({ level: e.target.value }); state.user.level = e.target.value; });
  el('tk').addEventListener('change', e => {
    state.user.track = e.target.value;
    api.updateMe({ track: e.target.value, score_target: Number(el('sc').value) || 0 });
    el('page-sub').textContent = trackLabel();
    el('sc').style.display = e.target.value === 'exam' ? 'inline-block' : 'none';
  });
  el('sc').addEventListener('change', e => {
    state.user.score_target = Number(e.target.value);
    api.updateMe({ track: state.user.track, score_target: state.user.score_target });
    el('page-sub').textContent = trackLabel();
  });
  el('me-name').textContent = state.user.name;
  el('me-name').style.cursor = 'pointer';
  el('me-name').addEventListener('click', showSettings);
  el('topbar-login').addEventListener('click', (e) => { e.stopPropagation(); showSettings(); });
  el('topbar-login').onclick = (e) => { e.stopPropagation(); showSettings(); };
  
  // 直接登录按钮 - 点击顶部栏用户名也可快速登录
  const meInfo = el('me-name').parentElement;
  meInfo.style.cursor = 'pointer';
  meInfo.addEventListener('click', showSettings);
  
  // 顶部栏显示登录状态
  updateTopbarAuth();
  function updateTopbarAuth() {
    const token = getAuthToken();
    if (token) {
      el('topbar-login').textContent = '👤 已登录';
      el('topbar-login').classList.remove('btn-primary');
      el('topbar-login').classList.add('btn');
    }
  }
  el('lv').value = state.user.level;
  el('tk').value = state.user.track;
  if (state.user.track === 'exam') el('sc').style.display = 'inline-block';
  el('sc').value = state.user.score_target || 0;
  el('page-sub').textContent = trackLabel();

  try { await go('home'); } catch(e) { el('content').innerHTML = `<div class="card card-pad" style="border-color:#fca5a5;">❌ 首页加载失败: ${e.message}</div>`; }
}

function trackLabel() {
  const m = { exam: '高考同步', strengthen: '强基计划', competition: '学科竞赛' };
  return `${m[state.user.track] || '高考'} · Level ${state.user.level}`;
}

async function go(page) {
  // 清理当前页面
  if (pageCleanup) { pageCleanup(); pageCleanup = null; }
  
  currentPage = page;
  document.querySelectorAll('[data-page]').forEach(n => n.classList.toggle('active', n.dataset.page === page));
  const titles = { home: '学习中心', library: '视频库', player: '视频学习', wrong: '错题本', papers: '组卷', docs: '资料库', aitutor: 'AI 讲课' };
  el('page-title').textContent = titles[page] || '智学AI';
  const c = el('content');
  c.innerHTML = '<div style="text-align:center;padding:40px;color:#94a3b8;">加载中...</div>';

  try {
    if (page === 'home') { pageCleanup = await renderHome(c); }
    else if (page === 'library') { pageCleanup = await renderLibrary(c); }
    else if (page === 'player') { pageCleanup = await renderPlayer(c); }
    else if (page === 'wrong') { pageCleanup = await renderWrong(c); }
    else if (page === 'papers') { pageCleanup = await renderPapers(c); }
    else if (page === 'docs') { pageCleanup = await renderDocs(c); }
    else if (page === 'aitutor') { pageCleanup = await renderAITutor(c); }
  } catch(e) { c.innerHTML = `<div class="card card-pad" style="border-color:#fca5a5;">❌ ${e.message}</div>`; }
  c.scrollTop = 0;
}

// ═══════════════════════════════════════════════════
// 首页 — AI 推荐视频 + 快捷入口 + 学习统计
// ═══════════════════════════════════════════════════
async function renderHome(c) {
  // 立即渲染骨架，让用户看到页面
  c.innerHTML = `
    <div style="margin-bottom:18px;">
      <div style="font-size:22px;font-weight:800;">同学你好，今天学什么？</div>
      <div style="color:#64748b;font-size:13px;margin-top:2px;">智学AI · 你的专属数学教练</div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px;">
      <div class="card card-pad" id="h-weak"><span style="font-size:11px;color:#64748b;">薄弱知识点</span><div style="font-size:22px;font-weight:700;color:#ef4444;">...</div></div>
      <div class="card card-pad" id="h-wrong"><span style="font-size:11px;color:#64748b;">错题数</span><div style="font-size:22px;font-weight:700;color:#f59e0b;">...</div></div>
      <div class="card card-pad" id="h-videos"><span style="font-size:11px;color:#64748b;">种子视频</span><div style="font-size:22px;font-weight:700;color:#2563eb;">...</div></div>
      <div class="card card-pad" style="cursor:pointer;" data-page="library"><span style="font-size:11px;color:#64748b;">B 站搜索 →</span><div style="font-size:16px;font-weight:600;">任意视频即学</div></div>
    </div>

    <div style="margin-bottom:18px;">
      <div class="section-title"><h3>🤖 AI 为你推荐视频</h3></div>
      <div id="rec-vids" style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;"><div style="color:#94a3b8;padding:10px;">加载中...</div></div>
    </div>

    <div style="margin-bottom:18px;">
      <div class="section-title"><h3>⭐ 编辑推荐 · MST 系列</h3><div class="more" style="font-size:12px;color:#64748b;">精选竞赛/强基/压轴课程</div></div>
      <div id="featured-vids" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:8px;"><div style="color:#94a3b8;">加载中...</div></div>
    </div>

    <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:14px;">
      <div class="card card-pad" style="cursor:pointer;" data-page="library">
        <h3>🔍 搜索 B 站任意数学视频</h3>
        <div style="color:#64748b;font-size:13px;">粘贴链接 / 搜关键词 · 嵌入播放 · AI 辅助</div>
      </div>
      <div class="card card-pad" style="cursor:pointer;" data-page="papers">
        <h3>📝 智能组卷</h3>
        <div style="color:#64748b;font-size:13px;">基于薄弱点 · 一键出卷 · PDF 导出</div>
      </div>
    </div>

    <div id="h-rec-tip" style="display:none;"></div>

    <div class="card card-pad" id="vision-card" style="margin-top:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <h3>📷 图片识别（MiniMax-M3 多模态）</h3>
        <div style="display:flex;gap:6px;align-items:center;">
          <input id="vision-url" class="input" placeholder="粘贴图片链接" style="width:220px;">
          <input type="file" id="vision-file" accept="image/*" style="display:none;">
          <button class="btn" id="vision-upload-btn">📁 选图</button>
          <button class="btn btn-primary" id="vision-solve-btn">识别并解答</button>
        </div>
      </div>
      <div id="vision-result" class="markdown" style="margin-top:8px;font-size:13px;color:#94a3b8;min-height:32px;">
        上传数学题截图或拍照，AI 识别并给出解答
      </div>
    </div>

    <div class="card card-pad" style="margin-top:14px;cursor:pointer;" data-page="wrong">
      <h3>📕 错题本 (<span id="h-wrong-count">0</span>)</h3>
      <div style="color:#64748b;font-size:13px;">归类管理 · 同类变式</div>
    </div>
  `;

  // 异步加载数据（不阻塞页面渲染）
  const timeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);

  timeout(Promise.allSettled([
    api.mastery().then(r => {
      const mastery = r.mastery || [];
      const weak = mastery.filter(m => m.mastery < 0.5).length;
      el('h-weak').querySelector('div').textContent = weak || 0;
    }),
    api.wrong().then(r => {
      const w = r.wrong || [];
      el('h-wrong').querySelector('div').textContent = w.length;
      el('h-wrong-count').textContent = w.length;
    }),
    api.videos().then(r => {
      const cnt = r.videos?.length || 0;
      el('h-videos').querySelector('div').textContent = cnt;
    }),
  ]), 5000).catch(() => {});

  // AI 推荐（可能慢，单独加载）
  timeout(api.featured().then(r => {
    const featured = r.videos || [];
    const fv = el('featured-vids');
    if (!fv) return;
    fv.innerHTML = featured.slice(0, 8).map(v => `
      <div class="card hover" style="cursor:pointer;padding:10px;border-left:3px solid #f97316;">
        <div style="display:flex;gap:8px;"><div style="width:80px;height:45px;background:#1e293b;border-radius:4px;flex-shrink:0;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:16px;">
          <img src="${v.cover}" style="width:100%;height:100%;object-fit:cover;" onerror="this.style.display='none';this.parentElement.textContent='🎬'" referrerpolicy="no-referrer" loading="lazy"></div>
          <div style="flex:1;min-width:0;"><div style="display:flex;gap:4px;align-items:center;margin-bottom:2px;"><span class="badge yellow" style="font-size:10px;">⭐ 编辑推荐</span><span style="font-size:11px;color:#64748b;">${v.up}</span></div>
          <div style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${v.title}</div>
          <div style="font-size:11px;color:#94a3b8;">${v.chapter || ''}</div></div></div>
      </div>`).join('') || '<div style="color:#94a3b8;font-size:13px;">暂无推荐</div>';
    // 绑定点击
    fv.querySelectorAll('.hover').forEach((card, i) => {
      card.addEventListener('click', () => { state.pendingBvid = featured[i]?.bvid; if (state.pendingBvid) go('player'); });
    });
  }), 8000).catch(() => {});

  timeout(api.recommendVideos().then(r => {
    const recVids = r.videos || [];
    el('rec-vids').innerHTML = recVids.length ? recVids.slice(0, 6).map(v => `
      <div class="card card-pad hover" style="cursor:pointer;padding:10px;">
        <div style="display:flex;gap:10px;align-items:start;">
          <div style="width:120px;height:68px;background:#1e293b;border-radius:6px;flex-shrink:0;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:20px;">
            <img src="${v.cover}" style="width:100%;height:100%;object-fit:cover;" onerror="this.style.display='none';this.parentElement.textContent='🎬'" referrerpolicy="no-referrer" loading="lazy"></div>
          <div style="flex:1;min-width:0;">
            <div style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${v.title}</div>
            <div style="font-size:11px;color:#64748b;">${v.up} · ${v.level === 'competition' ? '竞赛' : v.level === 'strengthen' ? '强基' : '高考'}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px;">${v.reason || v.chapter || ''}</div></div></div></div>
    `).join('') : '<div style="color:#94a3b8;padding:10px;">学习数据不足，先去搜视频看吧！</div>';
    // 绑定点击
    el('rec-vids').querySelectorAll('.hover').forEach((card, i) => {
      if (recVids[i]) card.addEventListener('click', () => { state.pendingBvid = recVids[i].bvid; go('player'); });
    });
  }), 8000).catch(() => {});

  timeout(api.recommend().then(r => {
    const recText = r.text || '';
    if (!recText) return;
    const tip = el('h-rec-tip');
    if (!tip) return;
    tip.style.display = 'block';
    tip.className = 'card card-pad';
    tip.style.marginTop = '14px';
    tip.innerHTML = `<h3>💡 学习建议</h3><div class="markdown" style="font-size:13px;" id="rec-tip"></div>`;
    renderMarkdown(el('rec-tip'), recText);
  }), 10000).catch(() => {});

  // 页面内导航绑定
  document.querySelectorAll('[data-page]').forEach(n => n.addEventListener('click', () => go(n.dataset.page)));

  // Vision
  el('vision-file')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state._visionBase64 = reader.result;
      el('vision-url').value = file.name;
    };
    reader.readAsDataURL(file);
  });
  el('vision-upload-btn')?.addEventListener('click', () => el('vision-file')?.click());
  el('vision-solve-btn')?.addEventListener('click', async () => {
    const url = el('vision-url').value.trim();
    const base64 = state._visionBase64;
    if (!url && !base64) return alert('请选择图片或粘贴链接');
    el('vision-result').innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div>';
    try {
      const r = await api.visionSolve({ imageUrl: url, imageBase64: base64 });
      el('vision-result').innerHTML = '<div class="markdown" style="font-size:13px;"></div>';
      renderMarkdown(el('vision-result').firstChild, r.result || '');
    } catch(e) {
      el('vision-result').innerHTML = '<div style="color:#dc2626;">' + e.message + '</div>';
    }
  });
}

// ═══════════════════════════════════════════════════
// 视频库 — 搜索 + 筛选 + 播放入口
// ═══════════════════════════════════════════════════
async function renderLibrary(c) {
  c.innerHTML = `
    <div style="margin-bottom:14px;">
      <div style="display:flex;gap:8px;">
        <input id="lib-search" class="input" placeholder="搜 B 站任意关键词（如：导数压轴 强基）" style="flex:1;">
        <button class="btn btn-primary" id="lib-search-btn">搜索</button>
      </div>
      <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
        <span style="font-size:12px;color:#64748b;margin-right:4px;">快速:</span>
        ${['导数','三角函数','数列','圆锥曲线','立体几何','概率','向量','不等式','强基','竞赛'].map(t =>
          `<button class="btn tag-btn" style="font-size:12px;padding:4px 10px;">${t}</button>`
        ).join('')}
      </div>
      <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
        <span style="font-size:12px;color:#64748b;margin-right:4px;">难度:</span>
        <button class="btn level-btn level-active" data-level="" style="font-size:12px;padding:3px 10px;">全部</button>
        <button class="btn level-btn" data-level="exam" style="font-size:12px;padding:3px 10px;">📚 高考</button>
        <button class="btn level-btn" data-level="strengthen" style="font-size:12px;padding:3px 10px;">⭐ 强基</button>
        <button class="btn level-btn" data-level="competition" style="font-size:12px;padding:3px 10px;">🏆 竞赛</button>
      </div>
      <div style="display:flex;gap:6px;margin-top:6px;">
        <input id="lib-bv-input" class="input" placeholder="粘贴 B 站链接或 BV 号，直接播放" style="flex:3;">
        <button class="btn btn-primary" id="lib-bv-btn" style="flex:1;">▶ 播放</button>
      </div>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:12px;">
      <button class="btn btn-primary" id="lib-tab-up">👤 按UP主</button>
      <button class="btn" id="lib-tab-ch">📂 按知识点</button>
      <button class="btn" id="lib-tab-random">🎲 随便看看</button>
    </div>
    <div id="lib-results"></div>
  `;

  let currentLevel = '';

  // 难度筛选
  document.querySelectorAll('.level-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.level-btn').forEach(b => { b.className = 'btn level-btn'; });
      btn.className = 'btn level-btn level-active';
      currentLevel = btn.dataset.level;
      // 重新加载当前视图
      const activeTab = document.querySelector('#lib-tab-up.btn-primary') ? 'up' : document.querySelector('#lib-tab-ch.btn-primary') ? 'ch' : 'random';
      if (activeTab === 'up') loadByUp();
      else if (activeTab === 'ch') loadByChapter();
      else loadDefault();
    });
  });

  // BV直接播放
  el('lib-bv-btn').addEventListener('click', () => {
    const input = el('lib-bv-input').value.trim();
    const bvMatch = input.match(/BV[0-9A-Za-z]{10}/);
    if (bvMatch) {
      state.pendingBvid = bvMatch[0];
      go('player');
    } else {
      alert('请粘贴有效的 B 站链接（包含 BV 号）');
    }
  });
  el('lib-bv-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') el('lib-bv-btn').click();
  });

  async function loadDefault() {
    const r = el('lib-results');
    r.innerHTML = '<div style="text-align:center;padding:20px;color:#94a3b8;"><div class="loading-dots"><span></span><span></span><span></span></div> 加载中...</div>';
    try {
      const rand = (await api.videosRandom(12, currentLevel)).videos || [];
      r.innerHTML = '<div style="font-size:13px;color:#64748b;margin-bottom:8px;">🔥 热门推荐（按播放量排序）</div><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px;"></div>';
      const grid = r.querySelector('.grid');
      rand.forEach(v => {
        const card = document.createElement('div');
        card.className = 'card hover';
        card.style.cssText = 'cursor:pointer;padding:10px;';
        card.innerHTML = `
          <div style="display:flex;gap:10px;">
            <div style="width:120px;height:68px;background:#1e293b;border-radius:6px;flex-shrink:0;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:20px;">
              <img src="${v.cover}" style="width:100%;height:100%;object-fit:cover;" onerror="this.style.display='none';this.parentElement.textContent='🎬'" referrerpolicy="no-referrer" loading="lazy">
            </div>
            <div style="flex:1;min-width:0;">
              <div style="font-size:13px;font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${v.title}</div>
              <div style="font-size:11px;color:#64748b;margin-top:2px;">${v.up} · ${v.chapter || ''}</div>
              <div style="font-size:11px;color:#94a3b8;">${v.play ? (v.play/10000).toFixed(1) + '万播放' : ''}</div>
            </div>
          </div>`;
        card.addEventListener('click', () => { state.pendingBvid = v.bvid; go('player'); });
        grid.appendChild(card);
      });
    } catch { r.innerHTML = '<div style="color:#94a3b8;padding:20px;text-align:center;">加载失败</div>'; }
  }

  async function loadByUp() {
    const r = el('lib-results');
    r.innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div> 加载UP主分类...';
    try {
      const groups = (await api.videosByUp()).groups || [];
      let filtered = groups;
      if (currentLevel) {
        filtered = groups.map(g => ({
          ...g,
          videos: g.videos.filter(v => v.level === currentLevel),
        })).filter(g => g.videos.length > 0);
      }
      r.innerHTML = '';
      filtered.slice(0, 20).forEach(g => {
        const sec = document.createElement('div');
        sec.style.marginBottom = '14px';
        sec.innerHTML = `<div style="font-size:14px;font-weight:600;margin-bottom:6px;">👤 ${g.up} <span style="font-size:11px;color:#64748b;font-weight:400;">${g.count}个视频 · ${(g.totalPlays/10000).toFixed(0)}万播放</span></div>
          <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px;"></div>`;
        const grid = sec.querySelector('.grid');
        g.videos.slice(0, 5).forEach(v => {
          const card = document.createElement('div');
          card.className = 'card hover';
          card.style.cssText = 'cursor:pointer;padding:8px;';
          card.innerHTML = `<div style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${v.title}</div>
            <div style="font-size:10px;color:#64748b;">${v.play ? (v.play/10000).toFixed(1) + '万播放' : ''}</div>`;
          card.addEventListener('click', () => { state.pendingBvid = v.bvid; go('player'); });
          grid.appendChild(card);
        });
        r.appendChild(sec);
      });
    } catch(e) { r.innerHTML = '❌ ' + e.message; }
  }

  async function loadByChapter() {
    const r = el('lib-results');
    r.innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div> 加载知识点分类...';
    try {
      const groups = (await api.videosByChapter()).groups || [];
      let filtered = groups;
      if (currentLevel) {
        filtered = groups.map(g => ({
          ...g,
          videos: g.videos.filter(v => v.level === currentLevel),
        })).filter(g => g.videos.length > 0);
      }
      r.innerHTML = '';
      filtered.forEach(g => {
        const sec = document.createElement('div');
        sec.style.marginBottom = '14px';
        sec.innerHTML = `<div style="font-size:14px;font-weight:600;margin-bottom:6px;">📂 ${g.chapter} <span style="font-size:11px;color:#64748b;font-weight:400;">${g.count}个视频</span></div>
          <div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:6px;">`;
        const row = sec.querySelector('div:last-child');
        g.videos.slice(0, 8).forEach(v => {
          const card = document.createElement('div');
          card.className = 'card hover';
          card.style.cssText = 'cursor:pointer;padding:8px;min-width:180px;flex-shrink:0;';
          card.innerHTML = `<div style="width:160px;height:90px;background:#1e293b;border-radius:4px;overflow:hidden;display:flex;align-items:center;justify-content:center;margin-bottom:4px;color:#64748b;font-size:20px;">
              <img src="${v.cover}" style="width:100%;height:100%;object-fit:cover;" onerror="this.style.display='none';this.parentElement.textContent='🎬'" referrerpolicy="no-referrer" loading="lazy">
            </div>
            <div style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${v.title}</div>
            <div style="font-size:10px;color:#64748b;">${v.up} · ${v.play ? (v.play/10000).toFixed(1) + '万' : ''}</div>`;
          card.addEventListener('click', () => { state.pendingBvid = v.bvid; go('player'); });
          sec.appendChild(card);
        });
        r.appendChild(sec);
      });
    } catch(e) { r.innerHTML = '❌ ' + e.message; }
  }

  // 默认加载
  loadDefault();

  // 搜索
  async function search(keyword) {
    if (!keyword) return loadDefault();
    const r = el('lib-results');
    r.innerHTML = '<div style="text-align:center;padding:20px;color:#94a3b8;"><div class="loading-dots"><span></span><span></span><span></span></div> 搜索中...</div>';
    try {
      const results = (await api.searchLocal(keyword)).results || [];
      r.innerHTML = `<div style="font-size:13px;color:#64748b;margin-bottom:8px;">🔍 "${keyword}" 搜索结果 ${results.length}条</div>
        <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px;"></div>`;
      const grid = r.querySelector('.grid');
      if (!results.length) { r.innerHTML = '<div style="color:#94a3b8;padding:20px;">未找到结果</div>'; return; }
      results.forEach(v => {
        const card = document.createElement('div');
        card.className = 'card hover';
        card.style.cssText = 'cursor:pointer;padding:10px;';
        card.innerHTML = `
          <div style="display:flex;gap:10px;">
            <div style="width:120px;height:68px;background:#1e293b;border-radius:6px;flex-shrink:0;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:20px;">
              <img src="${v.cover}" style="width:100%;height:100%;object-fit:cover;" onerror="this.style.display='none';this.parentElement.textContent='🎬'" referrerpolicy="no-referrer" loading="lazy">
            </div>
            <div style="flex:1;min-width:0;">
              <div style="font-size:13px;font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${v.title}</div>
              <div style="font-size:11px;color:#64748b;margin-top:2px;">${v.up || v.author} · ${v.chapter || ''}</div>
              <div style="font-size:11px;color:#94a3b8;">${v.play ? (v.play/10000).toFixed(1) + '万播放' : ''}</div>
            </div>
          </div>`;
        card.addEventListener('click', () => { state.pendingBvid = v.bvid; go('player'); });
        grid.appendChild(card);
      });
    } catch(e) { r.innerHTML = '❌ ' + e.message; }
  }

  el('lib-search-btn').addEventListener('click', () => search(el('lib-search').value.trim()));
  el('lib-search').addEventListener('keydown', e => { if (e.key === 'Enter') search(e.target.value.trim()); });
  document.querySelectorAll('.tag-btn').forEach(b =>
    b.addEventListener('click', () => { el('lib-search').value = b.textContent; search(b.textContent); }));
  el('lib-tab-up').addEventListener('click', function() { this.className = 'btn btn-primary'; el('lib-tab-ch').className = 'btn'; el('lib-tab-random').className = 'btn'; loadByUp(); });
  el('lib-tab-ch').addEventListener('click', function() { this.className = 'btn btn-primary'; el('lib-tab-up').className = 'btn'; el('lib-tab-random').className = 'btn'; loadByChapter(); });
  el('lib-tab-random').addEventListener('click', function() { this.className = 'btn btn-primary'; el('lib-tab-up').className = 'btn'; el('lib-tab-ch').className = 'btn'; loadDefault(); });
}

// ═══════════════════════════════════════════════════
// 视频播放 — 嵌入播放 + AI 侧边栏（笔记 + 答疑 + 出题）
// ═══════════════════════════════════════════════════
async function renderPlayer(c) {
  const bvid = state.pendingBvid;
  if (!bvid) { c.innerHTML = '<div style="text-align:center;padding:40px;color:#94a3b8;">请先选择或搜索一个视频</div>'; return; }

  // 确保 video.js 样式加载
  if (!document.getElementById('vjs-style')) {
    const link = document.createElement('link');
    link.id = 'vjs-style';
    link.rel = 'stylesheet';
    link.href = 'https://cdn.jsdmirror.cn/npm/video.js@8.16.1/dist/video-js.min.css';
    document.head.appendChild(link);
  }

  c.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 420px;gap:14px;height:calc(100vh - 100px);">
      <div style="display:flex;flex-direction:column;">
        <div style="position:relative;background:#000;border-radius:10px;overflow:hidden;">
          <video id="player-video" class="video-js vjs-big-play-centered vjs-fluid" controls playsinline webkit-playsinline
            style="width:100%;display:block;background:#000;"
            data-setup='{"fluid":true,"playbackRates":[0.5,0.8,1,1.25,1.5,2,3],"controlBar":{"children":["playToggle","volumePanel","currentTimeDisplay","progressControl","durationDisplay","fullscreenToggle"]}}'></video>
          <div id="player-overlay" style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,.7);color:#fff;font-size:14px;gap:8px;z-index:2;">
            <div class="loading-dots"><span></span><span></span><span></span></div>
            <div>加载视频中...</div>
          </div>
        </div>
        <div id="player-msg" style="font-size:11px;color:#94a3b8;margin-top:4px;"></div>
        <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
          <button class="btn btn-primary" id="player-load-sub">📝 加载字幕/AI 笔记</button>
          <button class="btn" id="player-qa">💬 答疑当前时间点</button>
          <button class="btn" id="player-practice">✏️ 出 3 道巩固题</button>
          <input id="player-sec" class="input" style="width:80px;" placeholder="秒数">
          <select id="player-quality" class="input" style="width:auto;font-size:12px;"><option value="">画质...</option></select>
        </div>
      </div>
      <div class="card" style="display:flex;flex-direction:column;overflow:hidden;">
        <div style="display:flex;gap:2px;border-bottom:1px solid #e2e8f0;">
          <button class="tab-btn active" data-tab="note" style="flex:1;padding:8px;font-size:12px;border:none;background:none;cursor:pointer;font-weight:600;border-bottom:2px solid #2563eb;">笔记</button>
          <button class="tab-btn" data-tab="qa" style="flex:1;padding:8px;font-size:12px;border:none;background:none;cursor:pointer;">答疑</button>
          <button class="tab-btn" data-tab="practice" style="flex:1;padding:8px;font-size:12px;border:none;background:none;cursor:pointer;">练习</button>
        </div>
        <div id="tab-note" class="tab-content" style="flex:1;overflow:auto;padding:12px;font-size:13px;">
          <div style="color:#94a3b8;">正在加载字幕...</div>
        </div>
        <div id="tab-qa" class="tab-content" style="flex:1;overflow:auto;padding:12px;font-size:13px;display:none;">
          <textarea id="qa-input" class="input" placeholder="输入你的问题（如：为什么这步要构造辅助函数？）" style="height:80px;margin-bottom:6px;"></textarea>
          <button class="btn btn-primary" id="qa-send">发送</button>
          <div id="qa-msgs" style="margin-top:8px;"></div>
        </div>
        <div id="tab-practice" class="tab-content" style="flex:1;overflow:auto;padding:12px;font-size:13px;display:none;">
          <div style="color:#94a3b8;">点"出题"后自动生成</div>
        </div>
      </div>
    </div>`;

let subtitle = [];
  let subtitleFullText = '';
  let qaSec = 0;
  let player = null;

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => { b.classList.remove('active'); b.style.borderBottomColor = 'transparent'; b.style.fontWeight = 'normal'; });
      btn.classList.add('active'); btn.style.borderBottomColor = '#2563eb'; btn.style.fontWeight = '600';
      document.querySelectorAll('.tab-content').forEach(t => t.style.display = 'none');
      el('tab-' + btn.dataset.tab).style.display = 'block';
    });
  });

  // 初始化 video.js 播放器
  async function initPlayer(src) {
    if (!window.videojs) {
      await loadScript('https://cdn.jsdmirror.cn/npm/video.js@8.16.1/dist/video.min.js');
    }
    if (player) { player.dispose(); player = null; }
    if (!window.videojs) {
      await loadScript('https://cdn.jsdmirror.cn/npm/video.js@8.16.1/dist/video.min.js');
    }
    player = videojs('player-video', {
      fluid: true,
      playbackRates: [0.5, 0.75, 1, 1.25, 1.5, 2],
      controls: true,
      autoplay: false,
      sources: [{ src, type: 'video/mp4' }],
      controlBar: {
        children: ['playToggle', 'volumePanel', 'currentTimeDisplay', 'progressControl', 'durationDisplay', 'fullscreenToggle']
      }
    });
    player.on('error', () => {
      console.error('Video.js error:', player.error());
      el('player-msg').textContent = '播放出错，尝试切换画质或使用嵌入播放器';
    });
  }

  function loadScript(url) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${url}"]`)) return resolve();
      const script = document.createElement('script');
      script.src = url;
      script.onload = () => resolve();
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  const overlay = el('player-overlay');

  async function loadVideo(qn) {
    overlay.style.display = 'flex';
    overlay.innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div><div>加载视频中...</div>';
    try {
      const r = await api.biliPlayUrl(bvid, qn || 80);
      if (r.ok && r.videoUrls?.length) {
        await initPlayer(r.videoUrls[0].url);
        overlay.style.display = 'none';
        const sel = el('player-quality');
        const qLabels = { 120: '4K', 80: '1080P', 64: '720P', 32: '480P', 16: '360P', 6: '240P' };
        sel.innerHTML = r.acceptQuality.map((q, i) =>
          `<option value="${q}" ${q === r.quality ? 'selected' : ''}>${r.acceptDescription[i] || qLabels[q] || q + 'P'}</option>`
        ).join('');
        el('player-msg').textContent = '';
        api.videoInfo(bvid).then(info => { if (info.ok && info.info?.pic) { const poster = document.querySelector('.vjs-poster'); if (poster) poster.style.backgroundImage = `url(${info.info.pic})`; } }).catch(() => {});
        return true;
      }
    } catch {}
    return false;
  }

  const loaded = await loadVideo(80);
  if (!loaded) {
    // 自动尝试低画质（无需登录即可播放）
    const lowLoaded = await loadVideo(16);
    if (lowLoaded) {
      el('player-msg').textContent = '当前为低画质（360P），登录B站可解锁高清';
    } else {
      // 低画质也失败，显示登录提示 + iframe 兜底
      overlay.innerHTML = `
        <div style="text-align:center;padding:30px;">
          <div style="font-size:48px;margin-bottom:12px;">🎬</div>
          <div style="font-weight:600;font-size:16px;">直接播放（嵌入B站播放器）</div>
          <div style="font-size:12px;color:#aaa;margin:8px 0;">画质受限 · 登录B站可解锁高清</div>
          <button class="btn btn-primary" id="player-bili-login" style="font-size:13px;padding:8px 20px;margin-bottom:6px;">🔑 登录 B站</button>
          <div><button class="btn" id="player-play-embed" style="font-size:12px;">▶ 直接播放</button></div>`;
      el('player-bili-login').addEventListener('click', showSettings);
      el('player-play-embed').addEventListener('click', () => {
        overlay.style.display = 'none';
        if (player) { player.dispose(); player = null; }
        const container = el('player-video').parentElement;
        container.style.position = 'relative';
        container.style.paddingTop = '56.25%';
        container.innerHTML = '<iframe src="https://player.bilibili.com/player.html?bvid=' + bvid + '&high_quality=1&autoplay=1&danmaku=1" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;" allowfullscreen></iframe>';
        el('player-msg').textContent = '使用嵌入播放器（画质受限）';
      });
    }
  }

  el('player-quality').addEventListener('change', async (e) => {
    const qn = e.target.value;
    if (!qn) return;
    await loadVideo(Number(qn));
  });

  async function loadSubtitleAndNotes() {
    try {
      const sub = await api.videoSubtitle(bvid);
      if (sub.ok) {
        subtitle = sub.subtitle;
        subtitleFullText = sub.subtitle.map(s => '[' + s.from.toFixed(1) + 's] ' + s.text).join('\n');
        el('tab-note').innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div> 生成笔记中...';
        let noteBuf = '';
        await api.videoNoteSSE({ subtitleText: subtitleFullText, bvid }, (delta) => {
          noteBuf += delta;
          const d = el('tab-note');
          d.innerHTML = '<div class="markdown" style="font-size:13px;"></div>';
          d.firstChild._mdBuf = noteBuf;
          renderMarkdown(d.firstChild, noteBuf);
        });
        el('player-load-sub').textContent = '✅ 笔记已生成';
      } else {
        el('tab-note').innerHTML = '<div>字幕不可用: ' + sub.reason + '<br>请确保视频在B站有AI字幕/CC字幕。</div>';
      }
    } catch(e) {
      el('tab-note').innerHTML = '<div style="color:#ef4444;">' + e.message + '</div>';
    }
  }
  loadSubtitleAndNotes();

  el('player-load-sub').addEventListener('click', async () => {
    const btn = el('player-load-sub');
    btn.textContent = '加载中...'; btn.disabled = true;
    try {
      const sub = await api.videoSubtitle(bvid);
      if (!sub.ok) { el('tab-note').innerHTML = '<div>字幕不可用: ' + sub.reason + '<br>请确保视频在B站有AI字幕/CC字幕。</div>'; btn.textContent = '重试'; btn.disabled = false; return; }
      subtitle = sub.subtitle;
      subtitleFullText = sub.subtitle.map(s => '[' + s.from.toFixed(1) + 's] ' + s.text).join('\n');
      btn.textContent = '内容已加载，正在生成AI笔记...';
      el('tab-note').innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div> 生成笔记中...';
      let noteBuf = '';
      await api.videoNoteSSE({ subtitleText: subtitleFullText, bvid }, (delta) => {
        noteBuf += delta;
        const d = el('tab-note');
        d.innerHTML = '<div class="markdown" style="font-size:13px;"></div>';
        d.firstChild._mdBuf = noteBuf;
        renderMarkdown(d.firstChild, noteBuf);
      });
      btn.textContent = '✅ 笔记已生成';
    } catch(e) { el('tab-note').innerHTML = '<div style="color:#ef4444;">' + e.message + '</div>'; btn.textContent = '重试'; }
    btn.disabled = false;
  });

  el('player-qa').addEventListener('click', () => {
    const sec = parseFloat(el('player-sec').value) || 0;
    qaSec = sec;
    const slice = subtitle.filter(s => s.from <= sec + 15 && s.to >= sec - 15);
    state._qaSlice = slice.map(s => '[' + s.from.toFixed(1) + '-' + s.to.toFixed(1) + 's] ' + s.text).join('\n');
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelector('[data-tab="qa"]').click();
    el('tab-qa').querySelector('textarea').focus();
  });

  el('qa-send').addEventListener('click', async () => {
    const q = el('qa-input').value.trim();
    if (!q) return;
    el('qa-input').value = '';
    const msgs = el('qa-msgs');
    msgs.innerHTML += '<div class="chat-bubble user" style="font-size:13px;">' + q + '</div>';
    const ans = document.createElement('div');
    ans.className = 'chat-bubble ai markdown';
    ans.style.fontSize = '13px';
    msgs.appendChild(ans);
    msgs.scrollTop = msgs.scrollHeight;

    let buf = '';
    await api.qaStream({
      question: q,
      subtitleSliceText: state._qaSlice || '',
      frameDesc: null,
      knowledgeId: null,
    }, (delta) => {
      buf += delta;
      renderMarkdown(ans, buf);
      msgs.scrollTop = msgs.scrollHeight;
    });
  });

  el('player-practice').addEventListener('click', async () => {
    if (!subtitleFullText) { alert('请先加载字幕'); return; }
    el('tab-practice').innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div> 生成中...';
    document.querySelector('[data-tab="practice"]').click();
    try {
      let buf = '';
      await api.videoNoteSSE({
        subtitleText: subtitleFullText.slice(0, 8000),
        bvid,
      }, (delta) => {
        buf += delta;
        const d = el('tab-practice');
        d.innerHTML = '<div class="markdown" style="font-size:13px;"></div>';
        d.firstChild._mdBuf = buf;
        renderMarkdown(d.firstChild, buf);
      });
    } catch(e) { el('tab-practice').innerHTML = '<div style="color:#ef4444;">' + e.message + '</div>'; }
  });

  // 清理函数
  return function cleanup() {
    if (player) { player.dispose(); player = null; }
    if (qrPollTimer) { clearInterval(qrPollTimer); qrPollTimer = null; }
    overlay.style.display = 'flex';
    overlay.innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div><div>加载视频中...</div>';
  };
}

// ═══════════════════════════════════════════════════
// 错题本
// ═══════════════════════════════════════════════════
async function renderWrong(c) {
  c.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
      <div class="card card-pad">
        <h3>📝 添加错题</h3>
        <textarea id="wq" class="input" placeholder="题干（支持 Markdown，公式用 $...$）" style="height:100px;"></textarea>
        <div style="display:flex;gap:6px;margin:6px 0;">
          <select id="w-reason" class="input" style="width:auto;">
            <option>概念不清</option><option>计算失误</option><option>模型不会</option><option>审题陷阱</option>
          </select>
          <select id="w-kid" class="input" style="flex:1;"></select>
        </div>
        <button class="btn btn-primary" id="w-add">加入错题本</button>
      </div>
      <div class="card card-pad">
        <h3>📕 错题列表 (<span id="w-count">0</span>)</h3>
        <div id="w-list" style="max-height:500px;overflow:auto;"></div>
      </div>
    </div>
  `;
  try {
    const pts = (await api.knowledgeGraph()).graph || [];
    el('w-kid').innerHTML = pts.map(p => `<option value="${p.id}">${p.chapter}/${p.name}</option>`).join('');
  } catch {}
  await loadWrongList();

  el('w-add').addEventListener('click', async () => {
    const q = el('wq').value.trim();
    if (!q) return alert('请输入题干');
    await api.addWrong({ knowledgeId: el('w-kid').value, reason: el('w-reason').value, questionMd: q });
    el('wq').value = '';
    await loadWrongList();
  });
}

async function loadWrongList() {
  try {
    const r = await api.wrong();
    el('w-count').textContent = r.wrong.length;
    const list = el('w-list');
    list.innerHTML = '';
    r.wrong.forEach(w => {
      const row = document.createElement('div');
      row.style.cssText = 'border:1px solid #e2e8f0;border-radius:8px;padding:10px;margin-bottom:8px;';
      const kp = state.knowledgeMap?.[w.knowledge_id];
      row.innerHTML = `
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
          <span class="badge ${w.reason === '概念不清' ? 'red' : 'yellow'}">${w.reason}</span>
          <button class="btn" data-del="${w.id}" style="padding:2px 8px;font-size:11px;">删除</button>
        </div>
        <div style="font-size:13px;" class="q-preview">${w.question_md?.slice(0, 100)}</div>
        <div style="font-size:11px;color:#64748b;margin-top:4px;">${kp ? kp.name : w.knowledge_id}</div>`;
      row.querySelector('[data-del]').addEventListener('click', async (e) => {
        e.stopPropagation(); await api.delWrong(w.id); await loadWrongList();
      });
      list.appendChild(row);
    });
    if (!r.wrong.length) list.innerHTML = '<div style="color:#94a3b8;padding:20px;text-align:center;">还没有错题</div>';
  } catch {}
}

// ═══════════════════════════════════════════════════
// 组卷
// ═══════════════════════════════════════════════════
async function renderPapers(c) {
  c.innerHTML = `
    <div style="display:grid;grid-template-columns:280px 1fr;gap:14px;height:calc(100vh - 100px);">
      <div class="card card-pad" style="overflow:auto;">
        <h3>组卷参数</h3>
        <div style="margin:8px 0;">
          <div style="font-size:12px;color:#64748b;">知识点（可多选）</div>
          <div id="p-kps" style="max-height:300px;overflow:auto;"></div>
        </div>
        <div style="margin:6px 0;">
          <label style="font-size:12px;color:#64748b;">题量</label>
          <input id="p-count" type="number" value="6" min="3" max="20" class="input">
        </div>
        <button class="btn btn-primary" id="p-gen" style="width:100%;">📝 命题（流式输出）</button>
        <button class="btn" id="p-gen-quick" style="width:100%;margin-top:4px;font-size:12px;">⚡ 快速综合出卷</button>
        <div id="p-list" style="margin-top:10px;"></div>
      </div>
      <div class="card card-pad" style="overflow:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3>试卷预览</h3>
          <button class="btn btn-primary" id="p-pdf">📄 导出 PDF</button>
        </div>
        <div id="p-content" class="markdown" style="font-size:13px;margin-top:8px;min-height:200px;">
          <div style="color:#94a3b8;text-align:center;padding:40px;">选择知识点并点"命题"，AI 将流式输出试卷内容</div>
        </div>
      </div>
    </div>
  `;

  let pts = [];
  try { pts = (await api.knowledgeGraph()).graph || []; } catch {}
  const kps = el('p-kps');
  pts.forEach(p => {
    const l = document.createElement('label');
    l.style.cssText = 'display:flex;align-items:center;gap:6px;padding:3px 0;font-size:13px;';
    l.innerHTML = `<input type="checkbox" value="${p.id}"> ${p.chapter.slice(0,4)}/${p.name}`;
    kps.appendChild(l);
  });

  let currentMD = '';
  async function doGenerate(ids) {
    const btn = el('p-gen');
    btn.textContent = '命题中...'; btn.disabled = true;
    el('p-content').innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div> AI 命题中（流式输出）...';
    currentMD = '';
    try {
      await api.paperStream({ knowledgeIds: ids, count: Number(el('p-count').value) || 6 }, (delta) => {
        currentMD += delta;
        const d = el('p-content');
        d.innerHTML = '<div class="markdown" style="font-size:13px;"></div>';
        d.firstChild._mdBuf = currentMD;
        renderMarkdown(d.firstChild, currentMD);
      });
    } catch(e) { el('p-content').innerHTML = '❌ ' + e.message; }
    btn.textContent = '📝 命题（流式输出）'; btn.disabled = false;
  }

  el('p-gen').addEventListener('click', async () => {
    const ids = [...kps.querySelectorAll('input:checked')].map(i => i.value);
    if (!ids.length) return alert('请至少选1个知识点，或点"快速综合出卷"');
    await doGenerate(ids);
  });

  el('p-gen-quick').addEventListener('click', async () => {
    await doGenerate([]);
  });

  el('p-pdf').addEventListener('click', () => {
    if (!currentMD) return alert('请先生成试卷');
    printPaper(currentMD);
  });

  try {
    const papers = (await api.listPapers()).papers || [];
    el('p-list').innerHTML = papers.slice(0, 5).map(p =>
      `<div class="kp-card" style="margin:4px 0;padding:6px 8px;cursor:pointer;">
        <div style="font-size:12px;font-weight:600;">${p.title}</div>
        <div style="font-size:10px;color:#64748b;">${p.level}</div>
      </div>`
    ).join('');
  } catch {}
}

// ═══════════════════════════════════════════════════
// 资料库 — 文件上传 + 在线预览（view.oopss.top）
// ═══════════════════════════════════════════════════
async function renderDocs(c) {
  c.innerHTML = `
    <div style="display:grid;grid-template-columns:300px 1fr;gap:14px;height:calc(100vh - 100px);">
      <div class="card card-pad" style="overflow:auto;">
        <h3>📁 我的资料</h3>
        <div style="margin:10px 0;">
          <input type="file" id="doc-file" accept=".pdf,.doc,.docx,.ppt,.pptx,.md,.txt,.xlsx,.xls,.csv,.rtf,.odt,.ods,.odp" style="display:none;">
          <button class="btn btn-primary" id="doc-upload-btn" style="width:100%;">📤 上传文件</button>
          <div style="font-size:11px;color:#94a3b8;margin-top:4px;text-align:center;">支持 PDF/Word/PPT/Markdown 等</div>
        </div>
        <div id="doc-list" style="margin-top:8px;"></div>
      </div>
      <div class="card" style="overflow:hidden;display:flex;flex-direction:column;">
        <div style="padding:10px 16px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;">
          <h3 id="doc-preview-title">📄 文档预览</h3>
          <button class="btn" id="doc-fullscreen" style="font-size:12px;">全屏打开</button>
        </div>
        <div id="doc-preview" style="flex:1;min-height:400px;">
          <div style="color:#94a3b8;text-align:center;padding:60px;">选择左侧文件预览，或上传新文件</div>
        </div>
      </div>
    </div>`;

  let currentFile = '';

  async function loadList() {
    try {
      const r = await api.docsList();
      const list = el('doc-list');
      if (!r.files?.length) {
        list.innerHTML = '<div style="color:#94a3b8;font-size:12px;padding:10px;text-align:center;">暂无文件</div>';
        return;
      }
      list.innerHTML = r.files.map(f => {
        const sizeKB = (f.size / 1024).toFixed(0);
        const icon = f.name.match(/\.(pdf)$/i) ? '📕' : f.name.match(/\.(doc|docx)$/i) ? '📘' : f.name.match(/\.(ppt|pptx)$/i) ? '📗' : f.name.match(/\.(md|txt)$/i) ? '📄' : '📎';
        return `<div class="kp-card" data-name="${f.name}" style="margin:4px 0;padding:8px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;">
          <div style="flex:1;min-width:0;">
            <div style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${icon} ${f.name}</div>
            <div style="font-size:10px;color:#64748b;">${sizeKB}KB</div>
          </div>
          <button class="btn doc-del" data-name="${f.name}" style="padding:2px 6px;font-size:11px;color:#ef4444;">删除</button>
        </div>`;
      }).join('');

      list.querySelectorAll('.kp-card').forEach(card => {
        card.addEventListener('click', (e) => {
          if (e.target.classList.contains('doc-del')) return;
          const name = card.dataset.name;
          previewFile(name);
        });
      });
      list.querySelectorAll('.doc-del').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await api.docsDelete({ name: btn.dataset.name });
          loadList();
        });
      });
    } catch(e) { el('doc-list').innerHTML = '<div style="color:#ef4444;font-size:12px;">' + e.message + '</div>'; }
  }

  function previewFile(name) {
    currentFile = name;
    const fileUrl = encodeURIComponent(location.origin + '/api/files/' + encodeURIComponent(name));
    const viewerUrl = 'https://view.oopss.top/view?src=' + fileUrl + '&saveable=true&printable=true';
    el('doc-preview-title').textContent = '📄 ' + name;
    el('doc-preview').innerHTML = '<iframe src="' + viewerUrl + '" style="width:100%;height:100%;border:0;" allowfullscreen></iframe>';
    el('doc-fullscreen').onclick = () => window.open(viewerUrl, '_blank');
  }

  el('doc-upload-btn').addEventListener('click', () => el('doc-file').click());
  el('doc-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { alert('文件过大（>20MB）'); return; }
    const btn = el('doc-upload-btn');
    btn.textContent = '上传中...'; btn.disabled = true;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api.docsUpload({ filename: file.name, base64: reader.result });
        btn.textContent = '📤 上传文件'; btn.disabled = false;
        el('doc-file').value = '';
        await loadList();
      } catch(e) { alert('上传失败: ' + e.message); btn.textContent = '📤 上传文件'; btn.disabled = false; }
    };
    reader.readAsDataURL(file);
  });

await loadList();
}

// ═══════════════════════════════════════════════════
// AI 自主讲课 — 参考 OpenMAIC
// ═══════════════════════════════════════════════════
async function renderAITutor(c) {
  c.innerHTML = `
    <div style="display:grid;grid-template-columns:360px 1fr;gap:14px;height:calc(100vh - 100px);">
      <div class="card card-pad" style="overflow:auto;">
        <h3>🎓 AI 讲课助手</h3>
        <div style="margin:12px 0;">
          <div style="font-size:12px;color:#64748b;margin-bottom:6px;">讲课主题</div>
          <textarea id="tutor-topic" class="input" placeholder="例如：高中数学 函数的单调性 / 导数的几何意义 / 概率论 基础" style="height:80px;font-family:inherit;"></textarea>
        </div>
        <div style="margin:10px 0;">
          <div style="font-size:12px;color:#64748b;margin-bottom:6px;">目标受众</div>
          <select id="tutor-audience" class="input" style="width:100%;">
            <option value="exam">高考同步</option>
            <option value="strengthen">强基计划</option>
            <option value="competition">竞赛提高</option>
            <option value="basic">零基础入门</option>
          </select>
        </div>
        <div style="margin:10px 0;">
          <div style="font-size:12px;color:#64748b;margin-bottom:6px;">讲课时长</div>
          <select id="tutor-duration" class="input" style="width:100%;">
            <option value="10">10 分钟（微课）</option>
            <option value="20" selected>20 分钟（标准课）</option>
            <option value="40">40 分钟（完整课时）</option>
          </select>
        </div>
        <div style="margin:10px 0;">
          <div style="font-size:12px;color:#64748b;margin-bottom:6px;">教学风格</div>
          <select id="tutor-style" class="input" style="width:100%;">
            <option value="standard">标准教学</option>
            <option value="inquiry">探究式引导</option>
            <option value="socratic">苏格拉底式提问</option>
            <option value="example">例题驱动</option>
          </select>
        </div>
        <button class="btn btn-primary" id="tutor-generate" style="width:100%;margin-top:8px;">🚀 生成教案</button>
        <div style="margin-top:12px;padding:8px;background:#fef3c7;border-radius:6px;font-size:11px;color:#92400e;">
          💡 生成后可直接播放 TTS 语音，支持暂停/继续/倍速
        </div>
        <div id="tutor-outline" style="margin-top:12px;"></div>
      </div>
      <div class="card" style="overflow:hidden;display:flex;flex-direction:column;">
        <div style="padding:10px 16px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;">
          <h3 id="tutor-play-title">🎬 讲课播放</h3>
          <div style="display:flex;gap:6px;">
            <button class="btn" id="tutor-export" style="font-size:12px;">📄 导出教案</button>
            <button class="btn" id="tutor-fullscreen" style="font-size:12px;">全屏</button>
          </div>
        </div>
        <div id="tutor-player" style="flex:1;min-height:400px;display:flex;flex-direction:column;">
          <div style="flex:1;display:flex;align-items:center;justify-content:center;color:#94a3b8;">
            <div style="text-align:center;">
              <div style="font-size:48px;margin-bottom:8px;">🎓</div>
              <div style="font-size:14px;color:#64748b;">填写左侧主题，点击"生成教案"开始</div>
            </div>
          </div>
          <div id="tutor-controls" style="display:none;padding:12px;border-top:1px solid #e2e8f0;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <button class="btn btn-primary" id="tutor-play">▶️ 播放</button>
            <button class="btn" id="tutor-pause">⏸️ 暂停</button>
            <button class="btn" id="tutor-stop">⏹️ 停止</button>
            <select id="tutor-speed" class="input" style="width:auto;">
              <option value="0.75">0.75x</option>
              <option value="1" selected>1.0x</option>
              <option value="1.25">1.25x</option>
              <option value="1.5">1.5x</option>
              <option value="2">2x</option>
            </select>
            <span id="tutor-progress" style="font-size:12px;color:#64748b;margin-left:auto;">00:00 / 00:00</span>
          </div>
        </div>
      </div>
    </div>`;

  let lessonData = null;
  let currentUtterance = null;
  let isPlaying = false;
  let currentSection = 0;
  let sections = [];
  let startTime = 0;
  let pausedAt = 0;

  // 生成教案
  el('tutor-generate').addEventListener('click', async () => {
    const topic = el('tutor-topic').value.trim();
    if (!topic) return alert('请输入讲课主题');
    const btn = el('tutor-generate');
    btn.textContent = '生成中...'; btn.disabled = true;
    el('tutor-outline').innerHTML = '<div class="loading-dots"><span></span><span></span><span></span></div> 生成教案中...';
    try {
      const result = await api.generateLessonPlan({
        topic,
        audience: el('tutor-audience').value,
        duration: Number(el('tutor-duration').value),
        style: el('tutor-style').value,
      });
      lessonData = result.lesson;
      sections = lessonData.sections || [];
      renderOutline();
      el('tutor-outline').innerHTML += '<div style="margin-top:8px;color:#16a34a;">✅ 教案生成完成，可点击播放</div>';
      btn.textContent = '🔄 重新生成'; btn.disabled = false;
      setupPlayer();
    } catch(e) {
      el('tutor-outline').innerHTML = '<div style="color:#ef4444;">' + e.message + '</div>';
      btn.textContent = '🚀 生成教案'; btn.disabled = false;
    }
  });

  function renderOutline() {
    if (!lessonData) return;
    const t = lessonData;
    el('tutor-outline').innerHTML = `
      <div style="font-size:13px;color:#1a2640;">
        <div style="font-weight:700;margin-bottom:6px;">${t.title}</div>
        <div style="font-size:11px;color:#64748b;margin-bottom:8px;">${t.audience} · ${t.duration}分钟 · ${t.styleLabel}</div>
        <div style="border-top:1px solid #e2e8f0;padding-top:8px;">
          ${t.sections.map((s, i) => `
            <div style="margin:6px 0;padding:6px 8px;background:#f8fafc;border-radius:4px;cursor:pointer;" data-section="${i}">
              <div style="font-weight:600;font-size:12px;">${i+1}. ${s.title} (${s.duration}min)</div>
              <div style="font-size:10px;color:#64748b;margin-top:2px;">${s.summary}</div>
            </div>
          `).join('')}
        </div>
      </div>`;
    el('tutor-outline').querySelectorAll('[data-section]').forEach(el => {
      el.addEventListener('click', () => {
        currentSection = Number(el.dataset.section);
        setupPlayer();
        el('tutor-player').scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  function setupPlayer() {
    if (!lessonData || !sections.length) return;
    const sec = sections[currentSection];
    if (!sec) return;
    const totalSec = sections.reduce((sum, s) => sum + s.duration, 0) * 60;
    el('tutor-play-title').textContent = `🎬 ${sec.title}`;
    el('tutor-player').innerHTML = `
      <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:20px;">
        <div style="font-size:20px;font-weight:600;margin-bottom:8px;">${sec.title}</div>
        <div style="font-size:13px;color:#64748b;margin-bottom:16px;line-height:1.8;max-width:600px;">${sec.content}</div>
        <div style="font-size:11px;color:#94a3b8;">第 ${currentSection+1}/${sections.length} 节 · ${sec.duration} 分钟</div>
      </div>
      <div style="padding:12px;border-top:1px solid #e2e8f0;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <button class="btn btn-primary" id="tutor-play">▶️ 朗读本节</button>
        <button class="btn" id="tutor-pause" disabled>⏸️ 暂停</button>
        <button class="btn" id="tutor-stop">⏹️ 停止</button>
        <select id="tutor-speed" class="input" style="width:auto;">
          <option value="0.75">0.75x</option>
          <option value="1" selected>1.0x</option>
          <option value="1.25">1.25x</option>
          <option value="1.5">1.5x</option>
          <option value="2">2x</option>
        </select>
        <span id="tutor-progress" style="font-size:11px;color:#64748b;margin-left:auto;">00:00 / ${formatTime(totalSec)}</span>
      </div>`;
    el('tutor-controls').style.display = 'flex';
    bindPlayerControls();
  }

  function bindPlayerControls() {
    el('tutor-play').addEventListener('click', speakSection);
    el('tutor-pause').addEventListener('click', pauseSpeech);
    el('tutor-stop').addEventListener('click', stopSpeech);
    el('tutor-speed').addEventListener('change', (e) => {
      if (currentUtterance) { stopSpeech(); speakSection(); }
    });
  }

  function speakSection() {
    if (!lessonData || !sections.length) return;
    const sec = sections[currentSection];
    if (!sec) return;
    const text = sec.content;
    if (!text.trim()) return nextSection();

    // 停止当前
    if (currentUtterance) speechSynthesis.cancel();

    // 使用 MiniMax TTS (通过后端代理)
    playTTS(text).then(() => nextSection()).catch(() => {
      // 降级到浏览器 TTS
      currentUtterance = new SpeechSynthesisUtterance(text);
      currentUtterance.rate = Number(el('tutor-speed').value);
      currentUtterance.lang = 'zh-CN';
      currentUtterance.onend = () => { nextSection(); };
      currentUtterance.onerror = () => { nextSection(); };
      speechSynthesis.speak(currentUtterance);
    });

    isPlaying = true;
    startTime = Date.now() - pausedAt;
    el('tutor-play').disabled = true;
    el('tutor-pause').disabled = false;
    el('tutor-stop').disabled = false;
    updateProgressLoop();
  }

  async function playTTS(text) {
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: 'female-teacher', speed: el('tutor-speed').value }),
      });
      if (!res.ok) throw new Error('TTS 失败');
      const blob = await res.blob();
      const audio = new Audio(URL.createObjectURL(blob));
      audio.playbackRate = Number(el('tutor-speed').value);
      return new Promise((resolve, reject) => {
        audio.onended = resolve;
        audio.onerror = reject;
        audio.play();
      });
    } catch {
      throw new Error('TTS 不可用');
    }
  }

  function pauseSpeech() {
    if (currentUtterance) speechSynthesis.pause();
    pausedAt = Date.now() - startTime;
    el('tutor-play').disabled = false;
    el('tutor-pause').disabled = true;
  }

  function stopSpeech() {
    if (currentUtterance) { speechSynthesis.cancel(); currentUtterance = null; }
    isPlaying = false;
    pausedAt = 0;
    el('tutor-play').disabled = false;
    el('tutor-pause').disabled = true;
    el('tutor-stop').disabled = true;
    clearInterval(progressTimer);
  }

  function nextSection() {
    if (currentSection < sections.length - 1) {
      currentSection++;
      setupPlayer();
      speakSection();
    } else {
      stopSpeech();
      showToast('🎉 课程播放完成', 'success');
    }
  }

  function formatTime(sec) {
    const m = Math.floor(sec/60), s = sec%60;
    return `${m.toString().padStart(2,'0')}:${s.toString().padStart(2,'0')}`;
  }

  let progressTimer;
  function updateProgressLoop() {
    clearInterval(progressTimer);
    progressTimer = setInterval(() => {
      if (!isPlaying) return;
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const totalSec = sections.reduce((sum, s) => sum + s.duration, 0) * 60;
      el('tutor-progress').textContent = formatTime(elapsed) + ' / ' + formatTime(totalSec);
    }, 500);
  }

  // 导出教案
  el('tutor-export').addEventListener('click', () => {
    if (!lessonData) return alert('请先生成教案');
    const md = lessonData.sections.map((s, i) => `## ${i+1}. ${s.title} (${s.duration}min)\n\n${s.content}\n`).join('\n\n');
    const blob = new Blob([`# ${lessonData.title}\n\n${md}`], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${lessonData.title}.md`;
    a.click();
  });

  el('tutor-fullscreen').addEventListener('click', () => {
    if (!lessonData) return alert('请先生成教案');
    const url = 'data:text/html;charset=utf-8,' + encodeURIComponent(`
      <!DOCTYPE html><html><head><meta charset="UTF-8"><title>${lessonData.title}</title>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
      <script src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
      <style>body{font-family:Georgia,serif;max-width:800px;margin:0 auto;padding:40px;line-height:1.8;}h1{text-align:center;border-bottom:2px solid #333;padding-bottom:10px;}h2{border-bottom:1px solid #ccc;padding-bottom:4px;margin-top:30px;}.math{text-align:center;margin:12px 0;}</style></head><body>
      <h1>${lessonData.title}</h1>
      <p><strong>受众：</strong>${lessonData.audience} · <strong>时长：</strong>${lessonData.duration}分钟 · <strong>风格：</strong>${lessonData.styleLabel}</p>
      ${lessonData.sections.map(s => `<h2>${s.title} (${s.duration}min)</h2><div>${s.content}</div>`).join('')}
      <script>renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}]});</script>
      </body></html>
    `);
    window.open(url, '_blank');
  });
}

function printPaper(md) {
  const w = window.open('', '_blank');
  const escaped = JSON.stringify(md);
  w.document.write('<!DOCTYPE html><html><head><meta charset="UTF-8">' +
    '<link rel="stylesheet" href="https://cdn.jsdmirror.cn/npm/katex@0.16.11/dist/katex.min.css">' +
    '<script src="https://cdn.jsdmirror.cn/npm/katex@0.16.11/dist/katex.min.js"><\/script>' +
    '<script src="https://cdn.jsdmirror.cn/npm/katex@0.16.11/dist/contrib/auto-render.min.js"><\/script>' +
    '<style>body{font-family:"Times New Roman","SimSun",serif;max-width:780px;margin:0 auto;padding:40px;font-size:14pt;line-height:1.8;color:#1a2640;}' +
    'h1{text-align:center;font-size:22pt;margin-bottom:8px;}h2{font-size:16pt;border-bottom:2px solid #333;padding-bottom:4px;margin-top:28px;}' +
    'h3{font-size:14pt;margin-top:20px;}p{margin:8px 0;}ul{padding-left:24px;}li{margin:4px 0;}' +
    '.math-block{text-align:center;margin:12px 0;}@media print{body{padding:20mm 15mm;}}<\/style></head><body>' +
    '<h1>\u667a\u5b66AI \u00b7 \u7ec3\u4e60\u5377</h1><div id="content"></div><script>' +
    'var md=' + escaped + ';' +
    'function e(s){return s.replace(/&/g,"&").replace(/</g,"<").replace(/>/g,">");}' +
    'function r(md){var h=e(md);' +
    'h=h.replace(/^### (.+)$/gm,"<h3>$1</h3>");h=h.replace(/^## (.+)$/gm,"<h2>$1</h2>");' +
    'h=h.replace(/\\*\\*(.+?)\\*\\*/g,"<strong>$1</strong>");h=h.replace(/^- (.+)$/gm,"<li>$1</li>");' +
    'h=h.replace(/(<li>[\\s\\S]*?<\\/li>)/g,"<ul>$1</ul>");h=h.replace(/\\n\\n/g,"</p><p>");' +
    'return "<p>"+h+"</p>";}' +
    'document.getElementById("content").innerHTML=r(md);' +
    'if(window.renderMathInElement){renderMathInElement(document.body,{delimiters:[{left:"$$",right:"$$",display:true},{left:"$",right:"$",display:false}]});}' +
    'setTimeout(function(){window.print();},500);<\/script></body></html>');
  w.document.close();
}

// ═══════════════════════════════════════════════════
// 启动
// ═══════════════════════════════════════════════════
import('./md.js');
init();
