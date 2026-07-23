import { Router } from 'express';
import { writeFileSync, readFileSync, unlinkSync, existsSync, mkdirSync, readdirSync, statSync } from 'fs';
import { dirname, join, basename } from 'path';
import { fileURLToPath } from 'url';
import { flattenPoints, findPoint } from '../services/knowledge_graph.js';
import { listVideos, getVideo, searchLocal, getAllUPs, getChapters, getTotalCount, clearVideoCache } from '../services/bilibili_videos.js';
import {
  getVideoInfo, getSubtitle, sliceSubtitleAround, subtitleToText, describeFrame, parseBvid, searchBilibili, getQRCode, pollQRCode, getPlayUrl, getUpVideos,
} from '../services/bilibili.js';
import { stmts, db } from '../services/db.js';
import {
  generateNote, streamVideoQA, generatePaper, generatePaperStream, generateVideoFullNote, recommendNext,
} from '../services/workflows.js';
import { recommendVideos, aiSearchVideos } from '../services/recommend.js';
import { visionChat, solveMathImage } from '../services/minimax.js';
import { generateLessonOutline, generateSceneContent, generateFullLesson, synthesizeSpeech, getAvailableVoices } from '../services/aitutor.js';

export const router = Router();

router.get('/knowledge/graph', (req, res) => {
  res.json({ ok: true, graph: flattenPoints() });
});
router.get('/knowledge/:id', (req, res) => {
  const p = findPoint(req.params.id);
  if (!p) return res.status(404).json({ ok: false, error: 'not found' });
  res.json({ ok: true, point: p });
});

router.get('/videos', (req, res) => {
  const { chapter, knowledgeId, level } = req.query;
  res.json({ ok: true, videos: listVideos({ chapter, knowledgeId, level }) });
});
router.get('/videos/up-all', (req, res) => res.json({ ok: true, ups: getAllUPs() }));
router.get('/videos/chapters', (req, res) => res.json({ ok: true, chapters: getChapters() }));
router.get('/videos/stat', (req, res) => res.json({ ok: true, total: getTotalCount() }));
router.get('/videos/featured', (req, res) => {
  const all = listVideos();
  const featured = all.filter(v => v.featured === 'editor');
  res.json({ ok: true, videos: featured.slice(0, 50) });
});
router.get('/videos/by-up', (req, res) => {
  const all = listVideos();
  const byUp = {};
  for (const v of all) {
    (byUp[v.up] = byUp[v.up] || []).push(v);
  }
  const sorted = Object.entries(byUp).map(([up, vids]) => ({
    up, count: vids.length, totalPlays: vids.reduce((s, v) => s + (v.play || 0), 0),
    videos: vids.sort((a, b) => (b.play || 0) - (a.play || 0)).slice(0, 10),
  })).sort((a, b) => b.totalPlays - a.totalPlays);
  res.json({ ok: true, groups: sorted });
});
router.get('/videos/by-chapter', (req, res) => {
  const all = listVideos();
  const byCh = {};
  for (const v of all) {
    (byCh[v.chapter] = byCh[v.chapter] || []).push(v);
  }
  const sorted = Object.entries(byCh).map(([ch, vids]) => ({
    chapter: ch, count: vids.length,
    videos: vids.sort((a, b) => (b.play || 0) - (a.play || 0)).slice(0, 20),
  })).sort((a, b) => b.count - a.count);
  res.json({ ok: true, groups: sorted });
});
router.get('/videos/random', (req, res) => {
  const count = Math.min(Number(req.query.count) || 12, 50);
  const level = req.query.level || '';
  let all = listVideos();
  if (level) all = all.filter(v => v.level === level);
  const shuffled = all.sort(() => Math.random() - 0.5).slice(0, count);
  res.json({ ok: true, videos: shuffled });
});
router.get('/videos/:id', (req, res) => {
  const v = getVideo(req.params.id);
  if (!v) return res.status(404).json({ ok: false, error: 'not found' });
  res.json({ ok: true, video: v });
});

router.post('/bilibili/info', async (req, res, next) => {
  try {
    const bvid = parseBvid(req.body?.bvid || req.body?.url);
    if (!bvid) return res.status(400).json({ ok: false, error: '无法解析 bvid' });
    const info = await getVideoInfo(bvid);
    res.json({ ok: true, info });
  } catch (e) { next(e); }
});

router.post('/bilibili/subtitle', async (req, res, next) => {
  try {
    const { bvid, sessdata } = req.body || {};
    if (!bvid) return res.status(400).json({ ok: false, error: 'missing bvid' });
    const info = await getVideoInfo(bvid);
    const page = info.pages[0];
    if (!page) return res.status(400).json({ ok: false, error: 'no page' });
    // 优先使用请求中传入的或 header 中的 SESSDATA
    const sd = sessdata || req.biliSessdata;
    const sub = await getSubtitle(info.aid, page.cid, sd, bvid);
    res.json({ ok: sub.ok, subtitle: sub.subtitle || [], reason: sub.reason, info: { title: info.title, up: info.owner?.name } });
  } catch (e) { next(e); }
});

router.get('/videos/:id/subtitle', async (req, res, next) => {
  try {
    const v = getVideo(req.params.id);
    if (!v || !v.bvid) return res.status(400).json({ ok: false, error: '该视频未配置 BVID' });
    const info = await getVideoInfo(v.bvid);
    const page = info.pages[0] || info.pages.find(p => p.page === Number(req.query.p)) || info.pages[0];
    const sd = req.query.sessdata || req.biliSessdata;
    const sub = await getSubtitle(info.aid, page.cid, sd, v.bvid);
    res.json({
      ok: sub.ok, subtitle: sub.subtitle || [], reason: sub.reason,
      info: { title: info.title, up: info.owner?.name, pic: info.pic, bvid: info.bvid, cid: page.cid, duration: page.duration, part: page.part },
    });
  } catch (e) { next(e); }
});

router.post('/notes/generate', async (req, res, next) => {
  try {
    const { knowledgeId, videoId, videoTranscript } = req.body || {};
    const u = req.user;
    const md = await generateNote({ knowledgeId, userId: u.id, videoId, userLevel: u.level, videoTranscript });
    if (knowledgeId && videoId) {
      stmts.saveNote.run(u.id, videoId, knowledgeId, md, Date.now(), Date.now());
    }
    res.json({ ok: true, note: md });
  } catch (e) { next(e); }
});

router.post('/notes/video-full', async (req, res, next) => {
  try {
    const { subtitleText, bvid } = req.body || {};
    if (!subtitleText) return res.status(400).json({ ok: false, error: 'missing subtitleText' });
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    await generateVideoFullNote({ subtitleText, userLevel: req.user.level, onToken: (t) => {
      res.write(`data: ${JSON.stringify({ delta: t })}\n\n`);
    }, bvid });
    res.write(`event: done\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    res.end();
  } catch (e) {
    next(e);
  }
});

router.get('/notes', (req, res) => {
  res.json({ ok: true, notes: stmts.listNotes.all(req.user.id) });
});

router.post('/qa/stream', async (req, res, next) => {
  try {
    const { question, knowledgeId, subtitleSliceText, frameDesc } = req.body || {};
    if (!question) return res.status(400).json({ ok: false, error: 'missing question' });
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    await streamVideoQA({
      question, knowledgeId, subtitleSliceText, frameDesc, userLevel: req.user.level,
    }, (t) => res.write(`data: ${JSON.stringify({ delta: t })}\n\n`));
    res.write(`event: done\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    res.end();
  } catch (e) { next(e); }
});

router.post('/bilibili/subtitle-slice', (req, res, next) => {
  try {
    const { subtitle, seconds, windowSec = 15 } = req.body || {};
    if (!Array.isArray(subtitle)) return res.status(400).json({ ok: false, error: 'subtitle required' });
    const slice = sliceSubtitleAround(subtitle, Number(seconds), Number(windowSec));
    res.json({ ok: true, slice, text: subtitleToText(slice) });
  } catch (e) { next(e); }
});

router.post('/papers/generate', async (req, res, next) => {
  try {
    const { knowledgeIds, count } = req.body || {};
    const u = req.user;
    const result = await generatePaper({ knowledgeIds, count, level: u.level, track: u.track });
    const md = result.content || result;
    stmts.savePaper.run(u.id, '练习卷 ' + new Date().toLocaleString('zh-CN'), JSON.stringify(knowledgeIds || []), u.level, md, md, Date.now());
    const id = db.prepare('SELECT last_insert_rowid() as id').get().id;
    if (result.usedMiniMax) res.setHeader('X-Model-Fallback', 'minimax-m3');
    res.json({ ok: true, paper: { id, content: md } });
  } catch (e) { next(e); }
});

// SSE 流式出卷
router.post('/papers/generate-stream', async (req, res, next) => {
  try {
    const { knowledgeIds, count } = req.body || {};
    const u = req.user;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    let full = '';
    await generatePaperStream({ knowledgeIds, count, level: u.level, track: u.track }, (t) => {
      full += t;
      res.write(`data: ${JSON.stringify({ delta: t })}\n\n`);
    });
    stmts.savePaper.run(u.id, '练习卷 ' + new Date().toLocaleString('zh-CN'), JSON.stringify(knowledgeIds || []), u.level, full, full, Date.now());
    res.write(`event: done\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    res.end();
  } catch (e) { next(e); }
});

// 导入B站UP主全部视频到本地视频库
router.post('/videos/import-up', async (req, res, next) => {
  try {
    const { mid, upName } = req.body || {};
    if (!mid && !upName) return res.status(400).json({ ok: false, error: '需要 mid 或 upName' });
    // 空间 API 被风控，改用搜索 API（多关键词 + 多页 + 延迟避免限流）
    let allVids = [];
    const keywords = upName ? [upName, upName + ' 数学', upName + ' 高考'] : [`mid:${mid}`];
    for (const kw of keywords) {
      for (let p = 1; p <= 10; p++) {
        try {
          const results = await searchBilibili(kw, p, 'pubdate');
          const filtered = upName ? results.filter(v => v.author === upName) : results;
          if (results.length === 0) break; // 搜索结果为空，下一页也不会有
          allVids.push(...filtered);
          await new Promise(r => setTimeout(r, 400)); // 避免限流
        } catch { await new Promise(r => setTimeout(r, 800)); } // 出错加倍等待
      }
    }
    // 去重
    const seen = new Set();
    const videos = allVids.filter(v => { if (seen.has(v.bvid)) return false; seen.add(v.bvid); return true; });
    if (!videos.length) return res.json({ ok: true, added: 0, message: '搜索未找到视频' });
    const __dirname = dirname(fileURLToPath(import.meta.url));
    const dataPath = join(__dirname, '../services/bilibili_videos_data.json');
    let existing = [];
    try { existing = JSON.parse(readFileSync(dataPath, 'utf-8')); } catch {}
    const existingBvids = new Set(existing.map(v => v.bvid));
    let added = 0;
    for (const v of videos) {
      if (existingBvids.has(v.bvid)) continue;
      existing.push({
        id: 'imp_' + v.bvid,
        bvid: v.bvid,
        title: v.title,
        up: upName || '导入UP主',
        chapter: '综合',
        level: 'exam',
        cover: v.pic || '',
        duration: v.duration || 0,
        play: v.play || 0,
        description: v.description || '',
        knowledge_ids: [],
      });
      added++;
    }
    writeFileSync(dataPath, JSON.stringify(existing, null, 2), 'utf-8');
    clearVideoCache();
    res.json({ ok: true, added, total: existing.length });
  } catch (e) { next(e); }
});

router.get('/papers', (req, res) => res.json({ ok: true, papers: stmts.listPapers.all(req.user.id) }));

router.get('/papers/:id', (req, res, next) => {
  try {
    const p = stmts.getPaper.get(req.params.id, req.user.id);
    if (!p) return res.status(404).json({ ok: false });
    res.json({ ok: true, paper: p });
  } catch (e) { next(e); }
});

router.get('/mastery', (req, res) => res.json({ ok: true, mastery: stmts.listMastery.all(req.user.id) }));

router.post('/mastery/update', (req, res, next) => {
  try {
    const { knowledgeId, correct, wrong, mastery } = req.body || {};
    const c = correct || 0;
    const w = wrong || 0;
    const m = mastery ?? (c + w > 0 ? c / (c + w) : 0);
    stmts.upsertMastery.run(req.user.id, knowledgeId, m, c, w, Date.now());
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/wrong', (req, res) => res.json({ ok: true, wrong: stmts.listWrong.all(req.user.id) }));
router.post('/wrong/add', (req, res, next) => {
  try {
    const { knowledgeId, videoId, reason, questionMd, answerMd, analysisMd } = req.body || {};
    stmts.insertWrong.run(req.user.id, knowledgeId, videoId, reason, questionMd, answerMd, analysisMd, Date.now());
    res.json({ ok: true });
  } catch (e) { next(e); }
});
router.delete('/wrong/:id', (req, res, next) => {
  try { stmts.delWrong.run(req.params.id); res.json({ ok: true }); } catch (e) { next(e); }
});

router.post('/watch/record', (req, res, next) => {
  try {
    const { videoId, knowledgeId, sec, ratio, status } = req.body || {};
    stmts.recordWatch.run(req.user.id, videoId, knowledgeId, sec || 0, ratio || 0, Date.now(), Date.now(), status || 'in_progress');
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/recommend', async (req, res, next) => {
  try {
    const m = stmts.listMastery.all(req.user.id);
    const txt = await recommendNext({ userId: req.user.id, mastery: m, track: req.user.track });
    res.json({ ok: true, text: txt });
  } catch (e) { next(e); }
});

router.get('/recommend/videos', async (req, res, next) => {
  try {
    const recs = await recommendVideos(req.user);
    res.json({ ok: true, videos: recs });
  } catch (e) { next(e); }
});

router.get('/bilibili/search/ai', async (req, res, next) => {
  try {
    const { keyword } = req.query;
    if (!keyword) return res.status(400).json({ ok: false, error: 'missing keyword' });
    const results = await aiSearchVideos({ keyword, level: req.user.level, track: req.user.track });
    res.json({ ok: true, results });
  } catch (e) { next(e); }
});

// B站扫码登录
router.get('/bilibili/qr-login', async (req, res, next) => {
  try {
    const qr = await getQRCode();
    res.json({ ok: true, url: qr.url, qrcodeKey: qr.qrcodeKey, qrImage: qr.qrImage });
  } catch (e) { next(e); }
});

router.get('/bilibili/qr-poll', async (req, res, next) => {
  try {
    const { key } = req.query;
    if (!key) return res.status(400).json({ ok: false, error: 'missing key' });
    const result = await pollQRCode(key);
    res.json({ ok: true, ...result });
  } catch (e) { next(e); }
});

// B站视频播放地址（高清画质）
router.get('/bilibili/playurl', async (req, res, next) => {
  try {
    const { bvid, qn = 80 } = req.query;
    if (!bvid) return res.status(400).json({ ok: false, error: 'missing bvid' });
    const result = await getPlayUrl(bvid, Number(qn), req.biliSessdata);
    res.json({ ok: true, ...result });
  } catch (e) { next(e); }
});

// ──── 多模态 ────
router.post('/vision/solve', async (req, res, next) => {
  try {
    const { imageUrl, imageBase64, prompt } = req.body || {};
    const url = imageUrl || imageBase64;
    if (!url) return res.status(400).json({ ok: false, error: '需要提供 imageUrl 或 imageBase64' });
    const result = await solveMathImage(url);
    res.json({ ok: true, result });
  } catch (e) { next(e); }
});

router.get('/me', (req, res) => res.json({ ok: true, user: req.user }));
router.post('/me', (req, res, next) => {
  try {
    const { name, level, track, score_target, bili_sessdata } = req.body || {};
    if (req.user?.id) {
      stmts.updateUser.run(level || 'L2', track || 'exam', Number(score_target) || 0, bili_sessdata || '', req.user.id);
      req.user = stmts.getUser.get(req.user.id);
    }
    res.json({ ok: true, user: req.user });
  } catch (e) { next(e); }
});

// ──── 观看历史 ────
router.post('/watch/save', (req, res, next) => {
  try {
    const { bvid, videoTitle, watchedSeconds, duration } = req.body || {};
    if (!bvid) return res.status(400).json({ ok: false, error: 'missing bvid' });
    const uid = req.user?.id || 1;
    stmts.upsertHistory.run(uid, bvid, videoTitle || '', watchedSeconds || 0, duration || 0, Date.now());
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/watch/history', (req, res) => {
  const uid = req.user?.id || 1;
  const history = stmts.listHistory.all(uid);
  res.json({ ok: true, history });
});

router.get('/watch/continue', (req, res) => {
  const uid = req.user?.id || 1;
  const history = stmts.listHistory.all(uid);
  const watching = history.filter(h => h.watched_seconds > 0 && h.watched_seconds < (h.duration || Infinity));
  res.json({ ok: true, videos: watching.slice(0, 10) });
});

// ──── 收藏夹 ────
router.post('/favorite/add', (req, res, next) => {
  try {
    const { bvid, videoTitle } = req.body || {};
    if (!bvid) return res.status(400).json({ ok: false, error: 'missing bvid' });
    stmts.addFavorite.run(req.user?.id || 1, bvid, videoTitle || '', Date.now());
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/favorite/remove', (req, res, next) => {
  try {
    const { bvid } = req.body || {};
    stmts.removeFavorite.run(req.user?.id || 1, bvid);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/favorite/list', (req, res) => {
  res.json({ ok: true, favorites: stmts.listFavorites.all(req.user?.id || 1) });
});

router.get('/favorite/check', (req, res) => {
  const { bvid } = req.query;
  const r = stmts.isFavorite.get(req.user?.id || 1, bvid);
  res.json({ ok: true, isFavorite: !!r });
});

// ──── 稍后再看 ────
router.post('/watch-later/add', (req, res, next) => {
  try {
    const { bvid, videoTitle } = req.body || {};
    if (!bvid) return res.status(400).json({ ok: false, error: 'missing bvid' });
    stmts.addWatchLater.run(req.user?.id || 1, bvid, videoTitle || '', Date.now());
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/watch-later/remove', (req, res, next) => {
  try {
    const { bvid } = req.body || {};
    stmts.removeWatchLater.run(req.user?.id || 1, bvid);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/watch-later/list', (req, res) => {
  res.json({ ok: true, items: stmts.listWatchLater.all(req.user?.id || 1) });
});

// ──── 资料库：文件上传/列表/删除 ────
const UPLOADS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../data/uploads');
mkdirSync(UPLOADS_DIR, { recursive: true });

router.get('/docs/list', (req, res) => {
  try {
    const files = readdirSync(UPLOADS_DIR).map(name => {
      const stat = statSync(join(UPLOADS_DIR, name));
      return { name, size: stat.size, uploadedAt: stat.mtimeMs };
    }).sort((a, b) => b.uploadedAt - a.uploadedAt);
    res.json({ ok: true, files });
  } catch (e) { next(e); }
});

router.post('/docs/upload', async (req, res, next) => {
  try {
    const { filename, base64 } = req.body || {};
    if (!filename || !base64) return res.status(400).json({ ok: false, error: 'missing filename or base64' });
    // 安全文件名
    const safeName = basename(filename).replace(/[^\w.\-\u4e00-\u9fa5]/g, '_');
    const filePath = join(UPLOADS_DIR, safeName);
    const buf = Buffer.from(base64.split(',').pop(), 'base64');
    writeFileSync(filePath, buf);
    res.json({ ok: true, name: safeName, size: buf.length });
  } catch (e) { next(e); }
});

router.post('/docs/delete', (req, res, next) => {
  try {
    const { name } = req.body || {};
    if (!name) return res.status(400).json({ ok: false, error: 'missing name' });
    const safeName = basename(name);
    const filePath = join(UPLOADS_DIR, safeName);
    if (existsSync(filePath)) unlinkSync(filePath);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ──── AI 自主讲课 ────
router.post('/aitutor/generate-outline', async (req, res, next) => {
  try {
    const { topic, level = 'L2', track = 'exam', duration = 30, referenceText } = req.body || {};
    if (!topic) return res.status(400).json({ ok: false, error: 'missing topic' });
    const outline = await generateLessonOutline({ topic, level, track, duration, referenceText });
    res.json({ ok: true, outline });
  } catch (e) { next(e); }
});

router.post('/aitutor/generate-scene', async (req, res, next) => {
  try {
    const { outlineItem, userLevel, track, referenceText } = req.body || {};
    if (!outlineItem) return res.status(400).json({ ok: false, error: 'missing outlineItem' });
    const scene = await generateSceneContent({ outlineItem, userLevel, track, referenceText });
    res.json({ ok: true, scene });
  } catch (e) { next(e); }
});

router.post('/aitutor/generate-full', async (req, res, next) => {
  try {
    const { topic, level = 'L2', track = 'exam', duration = 30, referenceText } = req.body || {};
    if (!topic) return res.status(400).json({ ok: false, error: 'missing topic' });
    const lesson = await generateFullLesson({ topic, level, track, duration, referenceText });
    res.json({ ok: true, lesson });
  } catch (e) { next(e); }
});

// SSE 流式生成完整课程
router.post('/aitutor/generate-full-stream', async (req, res, next) => {
  try {
    const { topic, level = 'L2', track = 'exam', duration = 30, referenceText } = req.body || {};
    if (!topic) return res.status(400).json({ ok: false, error: 'missing topic' });
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);

    send({ stage: 'start', message: '开始生成课程...' });

    const lesson = await generateFullLesson(
      { topic, level, track, duration, referenceText },
      (progress) => send({ stage: 'progress', ...progress })
    );

    send({ stage: 'complete', lesson });
    res.write(`event: done\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    res.end();
  } catch (e) { next(e); }
});

// TTS 语音合成
router.post('/aitutor/tts', async (req, res, next) => {
  try {
    const { text, voice = 'nova', model = 'tts-1' } = req.body || {};
    if (!text) return res.status(400).json({ ok: false, error: 'missing text' });
    const audioUrl = await synthesizeSpeech(text, voice, model);
    res.json({ ok: true, audioUrl });
  } catch (e) { next(e); }
});

router.get('/aitutor/voices', (req, res) => {
  res.json({ ok: true, voices: getAvailableVoices() });
});
