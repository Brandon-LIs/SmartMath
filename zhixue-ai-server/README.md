# 智学AI 后端 (zhixue-ai-server)

> 高中生 AI 自学平台后端服务 — Express + SQLite + 多模型 AI

## 依赖

### 运行时依赖

| 包 | 用途 | 版本 |
|---|---|---|
| express | Web 框架 | ^4.19 |
| better-sqlite3 | 本地数据库（学情/错题/组卷持久化） | ^11.3 |
| cors | 跨域支持 | ^2.8 |
| dotenv | 环境变量加载 | ^16.4 |
| undici | HTTP 客户端（B站 API 调用） | ^6.19 |

### 参考的开源项目

本项目在设计和实现过程中参考了以下开源项目：

| 项目 | 作者 | 参考内容 |
|------|------|----------|
| [BiliGPT](https://github.com/Yuiffy/BiliGPT) | Yuiffy | B站 API SESSDATA 认证机制、多 UA 轮询策略 |
| [video-summarizer](https://github.com/keepongo/video-summarizer) | keepongo | WBI 签名算法、多平台字幕提取链路、fallback 降级策略 |
| [bilibili-video-summarizer](https://github.com/catchpeak/bilibili-video-summarizer) | catchpeak | 视频分P解析、yt-dlp + ffmpeg 帧提取方案 |
| [NovaForge](https://github.com/SiriusFzh/NovaForge) | SiriusFzh | 7 步笔记结构（概念→原理→方法→示例→实战→练习→复盘） |
| [ChinaTextbook](https://github.com/TapXWorld/ChinaTextbook) | TapXWorld | 人教版教材目录结构，用于知识图谱校对 |
| [DeepTutor](https://github.com/HKUDS/DeepTutor) | HKUDS | Agent-native 辅导系统架构、知识追踪设计思路 |
| [tutor-skills](https://github.com/bevibing/tutor-skills) | bevibing | 概念级掌握度追踪、交互式测验流程 |
| [slides_maker](https://github.com/addsumtech/slides_maker) | addsumtech | AI 生成内容 → 文档导出的 Actor-Critic 模式 |
| [xiaozhi-skills](https://github.com/qizhitang/xiaozhi-skills) | qizhitang | AI 教学提示词框架、学生/老师协同工作流 |
| [SyllabusOS](https://github.com/Tonkmy/SyllabusOS) | Tonkmy | 本地优先的 agent workspace 组织方式 |
| [sm-math-teacher](https://skills.yangsir.net/skill/sm-math-teacher) | jamesrochabrunv | 互动式数学教学、游戏化学习设计模式 |

## 项目结构

```
zhixue-ai-server/
├── src/
│   ├── index.js                    # 入口，中间件挂载
│   ├── routes/
│   │   └── index.js                # API 路由（20+ 端点）
│   └── services/
│       ├── deepseek.js             # AI 模型调用（三组配置注入）
│       ├── minimax.js              # 多模态模型（图片/音频识别）
│       ├── workflows.js            # AI 工作流（笔记/答疑/组卷/推荐）
│       ├── bilibili.js             # B 站 API（WBI 签名 + SESSDATA）
│       ├── bilibili_videos.js      # 视频库查询接口
│       ├── bilibili_videos_data.json # 770+ 视频数据
│       ├── knowledge_graph.js      # 高中数学知识图谱（42 知识点）
│       ├── recommend.js            # AI 视频推荐引擎
│       └── db.js                   # SQLite 数据库（学情追踪）
├── scripts/
│   ├── crawl_bili_v3.mjs           # B 站视频爬取脚本 v3
│   └── crawl_bili_v4.mjs           # B 站视频爬取脚本 v4（多路并发）
├── package.json
├── .env.example
└── README.md
```

## API 端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/me` | GET/POST | 用户信息获取/更新 |
| `/api/knowledge/graph` | GET | 知识图谱（9 章 42 知识点） |
| `/api/videos` | GET | 视频库列表（支持 chapter/level/knowledgeId 筛选） |
| `/api/videos/stat` | GET | 视频总数统计 |
| `/api/videos/featured` | GET | 编辑推荐视频列表 |
| `/api/videos/up-all` | GET | 所有 UP 主列表 |
| `/api/recommend/videos` | GET | AI 推荐视频（基于学情） |
| `/api/recommend` | GET | AI 学习建议 |
| `/api/bilibili/search/ai` | GET | AI 搜索视频（本地库+B站） |
| `/api/bilibili/search` | GET | B 站直搜（需 SESSDATA 提升配额） |
| `/api/bilibili/info` | POST | B 站视频信息 |
| `/api/bilibili/subtitle` | POST | B 站字幕获取 |
| `/api/notes/generate` | POST | 知识点笔记生成 |
| `/api/notes/video-full` | POST | 视频全片笔记（SSE 流式） |
| `/api/qa/stream` | POST | AI 答疑（SSE 流式） |
| `/api/papers/generate` | POST | 智能组卷 |
| `/api/papers` | GET | 历史试卷 |
| `/api/wrong` | GET/POST/DELETE | 错题本 CRUD |
| `/api/mastery` | GET | 掌握度查询 |
| `/api/mastery/update` | POST | 掌握度更新 |
| `/api/watch/record` | POST | 观看记录 |
| `/api/vision/solve` | POST | 图片识别解题（多模态） |

## 环境变量

```
# ─── 三组模型配置（支持任意 OpenAI 兼容 API）───

# 1. 多模态模型（必填，用于图片/音频识别）
VLM_API_KEY=sk-xxx
VLM_API_BASE=https://api.example.com/v1
VLM_MODEL=minimax-m3

# 2. 基础文本模型（可选，不填则复用多模态配置）
LLM_BASIC_API_KEY=
LLM_BASIC_API_BASE=
LLM_BASIC_MODEL=

# 3. 加强文本模型（可选，不填则复用基础模型配置）
LLM_PRO_API_KEY=
LLM_PRO_API_BASE=
LLM_PRO_MODEL=

# ─── 服务配置 ───
PORT=8787
CORS_ORIGIN=http://localhost:5173
DB_PATH=./data/zhixue.db

# ─── B站 SESSDATA（可选，登录态可大幅提升 API 配额）───
# 获取：登录 bilibili.com → F12 → Application → Cookies → SESSDATA
BILIBILI_SESSDATA=
```

### 配置组合规则

| 填写情况 | 多模态 | 基础文本 | 加强文本 |
|----------|--------|----------|----------|
| 只填 VLM | VLM | VLM | VLM |
| VLM + BASIC | VLM | BASIC | BASIC |
| VLM + PRO | VLM | PRO | PRO |
| 三个全填 | VLM | BASIC | PRO |
| 同 KEY 同 BASE | 各自 MODEL | 各自 MODEL | 各自 MODEL |

## 部署

### 本地运行

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量
cp .env.example .env
# 编辑 .env，填入 API Key

# 3. 启动
node src/index.js
# 监听 http://localhost:8787
```

### 服务器部署（PM2）

```bash
# 1. 安装 PM2
npm install -g pm2

# 2. 启动
pm2 start src/index.js --name zhixue-ai-server

# 3. 开机自启
pm2 save
pm2 startup

# 4. Nginx 反向代理（可选）
# server {
#     listen 80;
#     server_name your-domain.com;
#     location /api/ {
#         proxy_pass http://127.0.0.1:8787;
#         proxy_set_header Host $host;
#         proxy_set_header X-Real-IP $remote_addr;
#         proxy_buffering off;
#     }
# }
```

### Docker 部署

```bash
# 构建
docker build -t zhixue-ai-server .

# 运行
docker run -d \
  -p 8787:8787 \
  -v ./data:/app/data \
  -e VLM_API_KEY=sk-xxx \
  -e VLM_API_BASE=https://api.example.com/v1 \
  -e VLM_MODEL=minimax-m3 \
  -e CORS_ORIGIN=https://your-frontend.com \
  zhixue-ai-server
```

## 视频数据

内置 770+ 高中数学视频，覆盖 248 位 UP 主。

如需更新视频库（B 站 API 限流解除后）：

```bash
node scripts/crawl_bili_v4.mjs
```

或手动在 .env 中配置 `BILIBILI_SESSDATA`（登录态）后运行。

## 许可证

MIT
