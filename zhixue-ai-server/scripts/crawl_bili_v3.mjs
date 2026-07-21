/**
 * B站数学视频爬取 v3 — 带 WBI 签名，突破限流
 * 目标：漫士沉思录、洋葱数学、MST 完整一轮二轮、其他竞赛UP主
 */
import { request } from 'undici';
import { writeFileSync, readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const HEADERS = { 'User-Agent': UA, 'Referer': 'https://www.bilibili.com/', 'Origin': 'https://www.bilibili.com' };

const MIXIN_KEY_ENC_TAB = [
  46,47,18,2,53,8,23,32,15,50,10,31,58,3,45,35,
  27,43,5,49,33,9,42,19,29,28,14,39,12,38,41,13,
  37,48,7,16,24,55,40,61,26,17,0,1,60,51,30,4,
  22,25,54,21,56,59,6,63,57,62,11,36,20,34,44,52,
];

async function fetchJSON(url) {
  const res = await request(url, { method: 'GET', headers: HEADERS });
  const t = await res.body.text();
  try { return JSON.parse(t); } catch { return null; }
}

async function getWbiKeys() {
  const data = await fetchJSON('https://api.bilibili.com/x/web-interface/nav');
  if (!data?.data?.wbi_img) return null;
  const img = data.data.wbi_img;
  return {
    imgKey: img.img_url.split('/').pop().split('.')[0],
    subKey: img.sub_url.split('/').pop().split('.')[0],
  };
}

function getMixinKey(orig) {
  let s = '';
  for (const i of MIXIN_KEY_ENC_TAB) s += orig[i] || '';
  return s.slice(0, 32);
}

/** WBI 签名搜索 */
async function searchWithWbi(keyword, page = 1, order = 'click') {
  const keys = await getWbiKeys();
  if (!keys) return null;
  const mixinKey = getMixinKey(keys.imgKey + keys.subKey);
  const params = {
    search_type: 'video',
    keyword: keyword,
    page: String(page),
    order: order,
    wts: String(Math.floor(Date.now() / 1000)),
  };
  // Sort by key
  const sorted = Object.keys(params).sort();
  let qparts = [];
  for (const k of sorted) {
    const v = String(params[k]).replace(/[!'()*]/g, '');
    qparts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
  }
  const query = qparts.join('&');
  params.w_rid = crypto.createHash('md5').update(query + mixinKey).digest('hex');

  const qs = new URLSearchParams(params).toString();
  return await fetchJSON(`https://api.bilibili.com/x/web-interface/search/type?${qs}`);
}

/** 搜索视频 */
async function searchVideos(keyword, pages = 3) {
  const all = [];
  for (let pn = 1; pn <= pages; pn++) {
    // Try with WBI first
    let data = await searchWithWbi(keyword, pn);
    if (!data || data.code !== 0) {
      // Fallback to no WBI
      const url = `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(keyword)}&page=${pn}&order=click`;
      data = await fetchJSON(url);
    }
    if (!data?.data?.result?.length) break;
    all.push(...data.data.result);
    if (data.data.result.length < 20) break;
    process.stdout.write('.');
    await new Promise(r => setTimeout(r, 2000)); // 2s between pages
  }
  return all;
}

/** 获取 UP 主的所有视频 */
async function getAllUpVids(mid) {
  const all = [];
  for (let pn = 1; pn <= 50; pn++) {
    // Try WBI signed space API
    const keys = await getWbiKeys();
    let data = null;
    if (keys) {
      const mixinKey = getMixinKey(keys.imgKey + keys.subKey);
      const params = {
        mid: String(mid), ps: '50', pn: String(pn), order: 'pubdate',
        wts: String(Math.floor(Date.now() / 1000)),
      };
      const sorted = Object.keys(params).sort();
      let qparts = [];
      for (const k of sorted) {
        const v = String(params[k]).replace(/[!'()*]/g, '');
        qparts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
      }
      params.w_rid = crypto.createHash('md5').update(qparts.join('&') + mixinKey).digest('hex');
      const qs = new URLSearchParams(params).toString();
      data = await fetchJSON(`https://api.bilibili.com/x/space/wbi/arc/search?${qs}`);
    }
    if (!data || data.code !== 0) {
      const url = `https://api.bilibili.com/x/space/wbi/arc/search?mid=${mid}&ps=50&pn=${pn}`;
      data = await fetchJSON(url);
    }
    const vlist = data?.data?.list?.vmedias;
    if (!vlist?.length) break;
    for (const v of vlist) {
      all.push({
        bvid: v.bvid, title: v.title, pic: v.cover || '',
        duration: v.length || 0, author: v.author || '', mid,
        play: v.stat?.view || 0, pubdate: v.pubdate || 0,
      });
    }
    process.stdout.write(`p${pn}:${vlist.length} `);
    await new Promise(r => setTimeout(r, 2000));
  }
  return all;
}

function guessChapter(title, desc = '') {
  const t = title + (desc || '');
  if (t.includes('导数')||t.includes('微分')||t.includes('极限')) return '导数及其应用';
  if (t.includes('三角')) return '三角函数';
  if (t.includes('数列')||t.includes('等差')||t.includes('等比')||t.includes('递推')) return '数列';
  if (t.includes('向量')) return '平面向量';
  if (t.includes('立体几何')||t.includes('空间')||t.includes('外接球')) return '立体几何';
  if (t.includes('圆锥曲线')||t.includes('椭圆')||t.includes('双曲线')||t.includes('抛物线')||t.includes('解析几何')||t.includes('直线与圆')) return '解析几何';
  if (t.includes('概率')||t.includes('统计')||t.includes('排列')||t.includes('组合')||t.includes('二项')) return '概率与统计';
  if (t.includes('复数')) return '复数';
  return '函数';
}

async function main() {
  const existing = JSON.parse(readFileSync(resolve(__dirname, '../src/services/bilibili_videos_data.json'), 'utf-8'));
  const seen = new Set(existing.map(v => v.bvid));
  const newVideos = [];

  function addV(v, level = 'exam') {
    if (!v.bvid || seen.has(v.bvid)) return;
    seen.add(v.bvid);
    const title = (v.title||'').replace(/<[^>]+>/g, '').trim().slice(0, 100);
    newVideos.push({
      id: 'v_' + v.bvid, bvid: v.bvid, title: title || '(无标题)',
      up: v.author || '', mid: v.mid || 0,
      duration: typeof v.duration === 'string' ? parseInt(v.duration)||0 : v.duration||0,
      chapter: guessChapter(title, v.desc||''),
      knowledge_ids: [], level,
      description: (v.desc||'').replace(/<[^>]+>/g,'').trim().slice(0,120),
      cover: v.pic || '', play: v.play || 0,
    });
  }

  // ──── 1. 按 UP 主爬空间（WBI 签名）────
  const upTasks = [
    { name: '漫士沉思录', mid: null, level: 'competition' },
    { name: '洋葱学园', mid: null, level: 'exam' },
    { name: 'MST高考数学满分突破', mid: 548105609, level: 'strengthen' },
    { name: 'H老师讲数学', mid: null, level: 'competition' },
    { name: '数学竞赛飞哥', mid: null, level: 'competition' },
    { name: '云凌Sapphire', mid: 1099876025, level: 'exam' },
    { name: '赵礼显老师', mid: 488738478, level: 'exam' },
  ];

  for (const t of upTasks) {
    let mid = t.mid;
    if (!mid) {
      process.stdout.write(`\n搜索UP主 ${t.name}...`);
      const d = await fetchJSON(`https://api.bilibili.com/x/web-interface/search/type?search_type=bili_user&keyword=${encodeURIComponent(t.name)}`);
      mid = d?.data?.result?.[0]?.mid;
      if (!mid) { process.stdout.write('未找到\n'); continue; }
    }
    process.stdout.write(`\n爬取 ${t.name}(mid=${mid})...`);
    const vids = await getAllUpVids(mid);
    for (const v of vids) addV(v, t.level);
    process.stdout.write(`共${vids.length}个\n`);
    await new Promise(r => setTimeout(r, 3000));
  }

  // ──── 2. 知识点搜索（补充）────
  const extraQueries = [
    '洋葱数学 高中必修', '洋葱学园 高考数学',
    '漫士沉思录 高中数学', '漫士沉思录 竞赛 数学',
    'MST 一轮 数学', 'MST 二轮 数学', 'MST 压轴 导数', 'MST 圆锥曲线',
    '数学竞赛 高联 二试 数论', '数学竞赛 高联 一试 真题',
    '强基计划 数学 真题 2024 2025', '高中数学 竞赛 平面几何',
  ];

  for (const q of extraQueries) {
    process.stdout.write(`\n搜索 ${q}...`);
    try {
      const results = await searchVideos(q, 2);
      let cnt = 0;
      for (const v of results) {
        // 按UP主过滤以精确匹配
        const upCheck = q.split(' ')[0];
        if (v.author?.includes(upCheck) || !upCheck) {
          addV(v, t.level || 'exam');
          cnt++;
        }
      }
      process.stdout.write(`${cnt}/${results.length}条\n`);
    } catch(e) { process.stdout.write(`err\n`); }
    await new Promise(r => setTimeout(r, 3000));
  }

  // ──── 合并 ────
  const merged = [...existing, ...newVideos];
  writeFileSync(resolve(__dirname, '../src/services/bilibili_videos_data.json'), JSON.stringify(merged, null, 2));
  
  console.log(`\n══════════════════════════════`);
  console.log(`原有: ${existing.length}`);
  console.log(`新增: ${newVideos.length}`);
  console.log(`总计: ${merged.length}`);

  const byUp = {};
  for (const v of merged) { byUp[v.up] = (byUp[v.up] || 0) + 1; }
  const targets = ['漫士沉思录','洋葱学园','洋葱数学','MST高考','H老师讲数学','数学竞赛飞哥','云凌Sapphire','赵礼显老师'];
  console.log('\n目标UP主收录:');
  for (const [k, v] of Object.entries(byUp).filter(([k]) => targets.some(t => k.includes(t))).sort((a,b) => b[1]-a[1])) {
    console.log(`  ${k}: ${v}个`);
  }
}

main().catch(console.error);
