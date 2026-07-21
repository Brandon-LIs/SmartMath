/**
 * MST/漫士沉思录 全量爬取 v4
 * 多路API + 多User-Agent 全面突破
 */
import { request } from 'undici';
import { writeFileSync, readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const UA = [
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
];

async function jsonFetch(url, uaIdx = 0) {
  const res = await request(url, { headers: { 'User-Agent': UA[uaIdx % UA.length], Referer: 'https://www.bilibili.com/' } });
  const t = await res.body.text();
  try { return JSON.parse(t); } catch { return null; }
}

async function getUpVids(mid, maxPages = 50) {
  const map = {};
  for (let p = 1; p <= maxPages; p++) {
    let data = null;
    for (let i = 0; i < UA.length; i++) {
      data = await jsonFetch(`https://api.bilibili.com/x/space/arc/search?mid=${mid}&ps=50&pn=${p}`, i);
      if (data?.data?.list?.vlist?.length) break;
      data = null;
    }
    if (!data?.data?.list?.vlist) break;
    for (const v of data.data.list.vlist) {
      if (!map[v.bvid]) {
        map[v.bvid] = { bvid: v.bvid, title: v.title, author: v.author, mid: v.mid, pic: v.pic, duration: v.length, play: v.play };
      }
    }
    process.stdout.write(`p${p}:${data.data.list.vlist.length} `);
    if (data.data.list.vlist.length < 50) break;
    await new Promise(r => setTimeout(r, 2500));
  }
  return Object.values(map);
}

async function searchVids(keyword, pages = 3) {
  const map = {};
  for (let p = 1; p <= pages; p++) {
    for (let i = 0; i < 2; i++) {
      const data = await jsonFetch(
        `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(keyword)}&page=${p}&order=click`,
        i
      );
      if (data?.data?.result?.length) {
        for (const v of data.data.result) {
          if (!map[v.bvid] && (v.author?.includes('MST') || (v.title||'').includes('MST'))) {
            map[v.bvid] = { bvid: v.bvid, title: v.title, author: v.author, mid: v.mid, pic: v.pic, duration: v.duration, play: v.play };
          }
        }
        break;
      }
    }
    await new Promise(r => setTimeout(r, 1500));
  }
  return Object.values(map);
}

function guessChapter(title) {
  const t = title || '';
  if (t.includes('导数')||t.includes('微分')) return '导数及其应用';
  if (t.includes('三角')) return '三角函数';
  if (t.includes('数列')) return '数列';
  if (t.includes('向量')) return '平面向量';
  if (t.includes('立体')||t.includes('空间')||t.includes('外接')) return '立体几何';
  if (t.includes('圆锥')||t.includes('椭圆')||t.includes('双曲线')||t.includes('抛物线')||t.includes('解析')) return '解析几何';
  if (t.includes('概率')||t.includes('统计')||t.includes('排列')||t.includes('组合')||t.includes('二项')) return '概率与统计';
  if (t.includes('复数')) return '复数';
  if (t.includes('漫士')) return '数学科普';
  if (t.includes('集合')||t.includes('不等式')||t.includes('函数')) return '函数';
  return '函数';
}

async function main() {
  const existing = JSON.parse(readFileSync(resolve(__dirname, '../src/services/bilibili_videos_data.json'), 'utf-8'));
  const seen = new Set(existing.map(v => v.bvid));
  const newVids = [];

  function add(title, bvid, author, mid, pic, dur, play, level) {
    if (!bvid || seen.has(bvid)) return;
    seen.add(bvid);
    const t = (title||'').replace(/<[^>]+>/g,'').trim().slice(0,100);
    const lv = level || (t.includes('二轮')||t.includes('压轴')||t.includes('强基')||t.includes('竞赛')||t.includes('高联') ? 'strengthen' : 'exam');
    newVids.push({
      id: 'v_' + bvid, bvid, title: t, up: author||'', mid: mid||0,
      duration: parseInt(dur)||0, chapter: guessChapter(t), knowledge_ids: [],
      level: lv, description: '', cover: pic||'', play: play||0,
      featured: lv === 'strengthen' || t.includes('MST') ? 'editor' : undefined,
    });
  }

  // ──── 1. MST 空间全量 ────
  console.log('=== MST高考数学满分突破 空间全量 ===');
  const mstAll = await getUpVids(548105609, 50);
  console.log('\n共', mstAll.length, '个');
  for (const v of mstAll) add(v.title, v.bvid, v.author, v.mid, v.pic, v.duration, v.play, 'exam');

  // ──── 2. MST 搜索补充 ────
  console.log('\n=== MST 搜索补充 ===');
  const searchQueries = [
    'MST高考数学 一轮', 'MST 二轮', 'MST 导数', 'MST 圆锥曲线',
    'MST 数列', 'MST 三角', 'MST 集合', 'MST 向量', 'MST 立体',
    'MST 概率', 'MST 复数', 'MST 压轴', 'MST 强基', 'MST 冲刺',
    'MST数学 必修', 'MST 选修', 'MST 真题',
  ];
  const moreMst = [];
  for (const q of searchQueries) {
    const results = await searchVids(q, 2);
    for (const v of results) {
      if (!mstAll.find(x => x.bvid === v.bvid)) moreMst.push(v);
    }
    process.stdout.write('+');
  }
  console.log('\n搜索补充:', moreMst.length, '个');
  for (const v of moreMst) add(v.title, v.bvid, v.author, v.mid, v.pic, v.duration, v.play);

  // ──── 3. 漫士沉思录 空间全量 ────
  console.log('\n=== 漫士沉思录 空间全量 ===');
  const manshiAll = await getUpVids(266765166, 20);
  console.log('\n共', manshiAll.length, '个');
  for (const v of manshiAll) {
    add(v.title, v.bvid, v.author, v.mid, v.pic, v.duration, v.play, 'exam');
    const idx = newVids.findIndex(x => x.bvid === v.bvid);
    if (idx >= 0) newVids[idx].chapter = '数学科普';
  }

  // ──── 4. 洋葱数学 补充 ────
  console.log('\n=== 洋葱数学 补充 ===');
  for (const q of ['洋葱数学 高中数学', '洋葱学园 高考数学', '洋葱学园 高中']) {
    const results = await searchVids(q, 2);
    for (const v of results) {
      if (v.author?.includes('洋葱') || (v.title||'').includes('洋葱')) {
        add(v.title, v.bvid, v.author, v.mid, v.pic, v.duration, v.play);
      }
    }
    process.stdout.write('+');
    await new Promise(r => setTimeout(r, 2000));
  }

  // 合并
  const merged = [...existing, ...newVids];
  writeFileSync(resolve(__dirname, '../src/services/bilibili_videos_data.json'), JSON.stringify(merged, null, 2));

  const byUp = {};
  for (const v of merged) { byUp[v.up] = (byUp[v.up] || 0) + 1; }
  const byCh = {};
  for (const v of merged) { byCh[v.chapter] = (byCh[v.chapter] || 0) + 1; }
  const editorCount = merged.filter(v => v.featured === 'editor').length;

  console.log('\n══════════════════════════════');
  console.log('原有:', existing.length);
  console.log('新增:', newVids.length);
  console.log('总计:', merged.length);
  console.log('编辑推荐:', editorCount);
  console.log('');
  console.log('MST系列:');
  for (const [k,v] of Object.entries(byUp).filter(([k]) => k.includes('MST')).sort((a,b)=>b[1]-a[1])) {
    console.log(`  ${k}: ${v}`);
  }
  console.log('\n漫士沉思录:', byUp['漫士沉思录'] || 0);
  console.log('\n栏目分布:');
  for (const [k,v] of Object.entries(byCh).sort((a,b)=>b[1]-a[1])) {
    console.log(`  ${k}: ${v}`);
  }
}

main().catch(console.error);
