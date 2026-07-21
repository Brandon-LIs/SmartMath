import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import crypto from 'crypto';
import { router as api } from './routes/index.js';
import { db, stmts } from './services/db.js';

dotenv.config();

const app = express();
app.use(express.json({ limit: '8mb' }));
app.use(cors({
  origin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(','),
  credentials: true,
}));

// Session 管理（简化版：用 token 头识别用户）
const sessions = {};

app.use((req, res, next) => {
  const token = req.headers['x-auth-token'];
  if (token && sessions[token]) {
    const uid = sessions[token];
    req.user = stmts.getUser.get(uid) || { id: uid, name: '用户', level: 'L2', track: 'exam' };
  } else {
    // 默认用户（从数据库读最新值，包括更新的 track/level）
    req.user = stmts.getUser.get(1) || { id: 1, name: '同学', level: 'L2', track: 'exam', bili_sessdata: '' };
  }
  req.biliSessdata = req.headers['x-bili-sessdata'] || process.env.BILIBILI_SESSDATA || '';
  next();
});

// 注册
app.post('/api/auth/register', (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !password) return res.status(400).json({ ok: false, error: '用户名和密码必填' });
    const existing = stmts.getUserByName.get(name);
    if (existing) return res.status(400).json({ ok: false, error: '用户名已存在' });
    const hash = crypto.createHash('sha256').update(password).digest('hex');
    stmts.registerUser.run(name, email || null, hash, 'L2', 'exam', Date.now());
    const user = stmts.getUserByName.get(name);
    const token = crypto.randomBytes(32).toString('hex');
    sessions[token] = user.id;
    res.json({ ok: true, token, user: { id: user.id, name: user.name, email: user.email, level: user.level, track: user.track } });
  } catch (e) { next(e); }
});

// 登录
app.post('/api/auth/login', (req, res, next) => {
  try {
    const { name, password } = req.body || {};
    if (!name || !password) return res.status(400).json({ ok: false, error: '用户名和密码必填' });
    const user = stmts.getUserByName.get(name);
    if (!user || !user.password) return res.status(400).json({ ok: false, error: '用户名或密码错误' });
    const hash = crypto.createHash('sha256').update(password).digest('hex');
    if (hash !== user.password) return res.status(400).json({ ok: false, error: '用户名或密码错误' });
    const token = crypto.randomBytes(32).toString('hex');
    sessions[token] = user.id;
    res.json({ ok: true, token, user: { id: user.id, name: user.name, email: user.email, level: user.level, track: user.track } });
  } catch (e) { next(e); }
});

app.use('/api', api);

app.use((err, req, res, next) => {
  console.error('[error]', err);
  res.status(500).json({ ok: false, error: err.message || 'Internal Error' });
});

const port = process.env.PORT || 8787;
app.listen(port, () => {
  console.log(`zhixue-ai server listening on http://localhost:${port}`);
});
