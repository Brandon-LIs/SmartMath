/**
 * B 站高中数学视频库 — 从爬取数据 JSON 加载
 * 覆盖 100+ UP 主，549 个视频（持续扩充中）
 * 支持搜索、筛选、AI 推荐
 */
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
let _cached = null;

function getData() {
  if (_cached) return _cached;
  try {
    const path = join(__dirname, 'bilibili_videos_data.json');
    _cached = JSON.parse(readFileSync(path, 'utf-8'));
  } catch {
    _cached = [];
  }
  return _cached;
}

export function listVideos(filter = {}) {
  let list = getData().slice();
  if (filter.chapter) list = list.filter(v => v.chapter === filter.chapter);
  if (filter.knowledgeId) list = list.filter(v => (v.knowledge_ids || []).includes(filter.knowledgeId));
  if (filter.level) list = list.filter(v => v.level === filter.level);
  if (filter.up) list = list.filter(v => v.up === filter.up);
  return list;
}

export function getVideo(id) {
  return getData().find(v => v.id === id) || null;
}

export function searchLocal(keyword) {
  const kw = keyword.toLowerCase();
  return getData().filter(v =>
    (v.title || '').toLowerCase().includes(kw) ||
    (v.up || '').toLowerCase().includes(kw) ||
    (v.chapter || '').toLowerCase().includes(kw) ||
    (v.description || '').toLowerCase().includes(kw)
  );
}

export function getAllUPs() {
  return [...new Set(getData().map(v => v.up).filter(Boolean))];
}

export function clearVideoCache() {
  _cached = null;
}

export function getChapters() {
  return [...new Set(getData().map(v => v.chapter).filter(Boolean))];
}

export function getTotalCount() {
  return getData().length;
}
