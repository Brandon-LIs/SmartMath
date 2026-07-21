/**
 * AI 视频推荐引擎
 * 根据学生学情、赛道、预期分数，推荐最合适视频
 * 
 * 赛道与预期分数映射:
 *   exam + <100  → 补弱 (只推荐基础exam视频)
 *   exam + 100-120 → 加强 (推荐中档exam视频)
 *   exam + 120-135 → 顶尖 (推荐拔高exam视频，少量strengthen)
 *   exam + 135+   → 突破 (推荐exam压轴+strengthen+少量competition)
 *   strengthen     → 强基 (推荐strengthen+exam拔高)
 *   competition    → 竞赛 (推荐competition+strengthen)
 */
import { flattenPoints } from './knowledge_graph.js';
import { listVideos } from './bilibili_videos.js';
import { stmts } from './db.js';

export async function recommendVideos(user) {
  const { id, track, score_target } = user;
  const mastery = stmts.listMastery.all(id);
  const masteryById = Object.fromEntries(mastery.map(m => [m.knowledge_id, m]));

  // 根据赛道+分数确定视频级别优先级
  const levelPriority = getLevelPriority(track, score_target);

  // 找出薄弱知识点
  const weakPoints = flattenPoints().filter(p =>
    (!masteryById[p.id] || masteryById[p.id].mastery < 0.5)
  );

  // 基于薄弱点推荐（完全按赛道优先级选视频）
  const localRecs = [];
  const seenChapters = new Set();
  for (const wp of weakPoints) {
    if (seenChapters.has(wp.chapter)) continue;
    seenChapters.add(wp.chapter);
    let picks = [];
    for (const lvl of levelPriority) {
      picks = listVideos({ chapter: wp.chapter, level: lvl });
      if (picks.length) break;
    }
    if (!picks.length) picks = listVideos({ chapter: wp.chapter });
    if (picks.length) {
      localRecs.push({
        reason: labelFor(track, score_target) + '「' + wp.chapter + '」' + wp.name,
        matchLevel: 'weak',
        ...picks[0],
      });
    }
  }

  // 赛道热门推荐
  let hotVideos = [];
  for (const lvl of levelPriority) {
    const found = listVideos({ level: lvl })
      .sort((a, b) => (b.play || 0) - (a.play || 0))
      .slice(0, 5);
    hotVideos.push(...found.filter(f => !hotVideos.find(h => h.bvid === f.bvid)));
    if (hotVideos.length >= 5) break;
  }

  const hotLabel = labelFor(track, score_target).replace('【', '').replace('】', '');

  const allRecs = [
    ...localRecs.slice(0, 4),
    ...hotVideos.filter(h => !localRecs.find(r => r.bvid === h.bvid)).map(v => ({
      reason: hotLabel,
      matchLevel: 'hot',
      ...v,
    })),
  ];

  if (allRecs.length < 4) {
    const extras = listVideos().sort(() => Math.random() - 0.5).slice(0, 4);
    for (const v of extras) {
      if (!allRecs.find(r => r.bvid === v.bvid)) {
        allRecs.push({ reason: '🔥 热门推荐', matchLevel: 'hot', ...v });
      }
    }
  }

  return allRecs.slice(0, 8);
}

function getLevelPriority(track, score) {
  if (track === 'competition') return ['competition', 'strengthen'];
  if (track === 'strengthen') return ['strengthen', 'exam'];
  // 高考赛道按分数
  if (!score || score < 100) return ['exam'];           // 补弱：纯基础
  if (score < 120) return ['exam'];                      // 加强：中档
  if (score < 135) return ['exam', 'strengthen'];        // 顶尖：拔高+少量强基
  return ['strengthen', 'exam', 'competition'];           // 突破：强基为主
}

function labelFor(track, score) {
  if (track === 'competition') return '🏆 竞赛推荐';
  if (track === 'strengthen') return '⭐ 强基推荐';
  if (!score || score < 100) return '📚 补弱推荐';
  if (score < 120) return '📚 加强推荐';
  if (score < 135) return '📚 顶尖推荐';
  return '📚 突破推荐';
}

export async function aiSearchVideos({ keyword, level, track }) {
  const { searchLocal } = await import('./bilibili_videos.js');
  const { searchBilibili } = await import('./bilibili.js');

  const localResults = searchLocal(keyword);
  let biliResults = [];
  try {
    biliResults = await searchBilibili(keyword, 1, 'click');
  } catch {}

  const combined = [...localResults.map(v => ({ ...v, source: 'local' }))];
  const seenBvids = new Set(localResults.map(v => v.bvid));
  for (const v of biliResults) {
    if (!seenBvids.has(v.bvid)) {
      combined.push({
        id: 'search_' + v.bvid,
        bvid: v.bvid,
        up: v.author,
        title: v.title,
        duration: v.duration,
        chapter: '',
        knowledge_ids: [],
        level: level || 'exam',
        description: v.description,
        cover: v.pic,
        play: v.play,
        source: 'bilibili',
      });
      seenBvids.add(v.bvid);
    }
  }
  return combined;
}
