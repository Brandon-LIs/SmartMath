# 智学AI 前端 (zhixue-ai-client)

> 高中生 AI 自学平台前端 — Vite + KaTeX + jsPDF

## 依赖

### 运行时依赖

| 包 | 用途 | 版本 |
|---|---|---|
| vite | 开发服务器 + 构建工具 | ^5.4 |
| KaTeX | 数学公式渲染（CDN 加载） | 0.16.11 |
| jsPDF | PDF 导出（CDN 加载） | 2.5.1 |
| html2canvas | HTML 转图片 → PDF（CDN 加载） | 1.4.1 |

### CDN 资源（jsdmirror.cn 镜像，国内可访问）

所有外部资源通过 `cdn.jsdmirror.cn` 加载（jsDelivr 的中国镜像）：

| 资源 | URL | 验证状态 |
|------|-----|----------|
| KaTeX CSS | `https://cdn.jsdmirror.cn/npm/katex@0.16.11/dist/katex.min.css` | ✅ 200 |
| KaTeX JS | `https://cdn.jsdmirror.cn/npm/katex@0.16.11/dist/katex.min.js` | ✅ 200 |
| KaTeX auto-render | `https://cdn.jsdmirror.cn/npm/katex@0.16.11/dist/contrib/auto-render.min.js` | ✅ 200 |
| html2canvas | `https://cdn.jsdmirror.cn/npm/html2canvas@1.4.1/dist/html2canvas.min.js` | ✅ 200 |
| jsPDF | `https://cdn.jsdmirror.cn/npm/jspdf@2.5.1/dist/jspdf.umd.min.js` | ✅ 200 |

> 如需更换 CDN，修改 `index.html` 中的资源链接即可。

### 参考的开源项目

本项目前端设计和交互参考了以下开源项目：

| 项目 | 作者 | 参考内容 |
|------|------|----------|
| [NovaForge](https://github.com/SiriusFzh/NovaForge) | SiriusFzh | 7 步笔记结构 UI 布局、LaTeX 模板样式 |
| [BiliGPT](https://github.com/Yuiffy/BiliGPT) | Yuiffy | B 站嵌入播放器集成方式、字幕展示 UI |
| [DeepTutor](https://github.com/HKUDS/DeepTutor) | HKUDS | Agent 对话 UI 设计、知识图谱可视化思路 |
| [slides_maker](https://github.com/addsumtech/slides_maker) | addsumtech | PDF 导出排版方案 |
| [exam-quest-hunter](https://github.com/anomalyco/opencode/tree/main/skills/exam-quest-hunter) | anomalyco | B 站视频搜索交互模式 |

## 项目结构

```
zhixue-ai-client/
├── index.html                # 入口 HTML（KaTeX + jsPDF 从 CDN 加载）
├── vite.config.js            # Vite 配置（含 API 代理）
├── package.json
├── public/
│   └── styles/
│       └── app.css           # 全局样式
├── src/
│   ├── main.js               # 应用主逻辑（路由 + 页面渲染）
│   ├── api.js                # 后端 API 封装（REST + SSE）
│   └── md.js                 # Markdown + KaTeX 渲染引擎
└── README.md
```

## 功能页面

| 页面 | 功能 |
|------|------|
| 学习中心 | AI 推荐视频、编辑推荐、学习统计、拍照解题、快捷入口 |
| 视频库 | B 站搜索（关键词/标签）、视频卡片展示 |
| 视频学习 | 嵌入播放器 + AI 侧边栏（笔记/答疑/练习三个 tab） |
| 错题本 | 添加/归类/删除错题 |
| 组卷 | 选择知识点 → AI 命题 → PDF 导出 |
| 设置 | B 站 SESSDATA 配置、赛道/等级切换 |

## 与后端通信

前端通过 Vite 代理 `/api/*` 到后端服务器。生产部署时，配置 Web 服务器反向代理：

```
开发环境: Vite proxy → http://localhost:8787
生产环境: Nginx → /api/* → http://backend:8787
```

### SSE 流式接口

以下接口使用 Server-Sent Events 实现流式输出：

- `POST /api/qa/stream` — AI 答疑
- `POST /api/notes/video-full` — 视频全片笔记

前端通过 `EventSource` 或 `fetch + ReadableStream` 消费。

## 部署

### 本地开发

```bash
# 1. 安装依赖
npm install

# 2. 启动开发服务器
npx vite --host
# 监听 http://localhost:5173
# API 代理到 http://localhost:8787
```

### 生产构建

```bash
npm run build
# 输出到 dist/ 目录
```

### Nginx 部署

```nginx
server {
    listen 80;
    server_name your-domain.com;
    root /path/to/zhixue-ai-client/dist;

    # 静态文件
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API 反向代理到后端
    location /api/ {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_buffering off;  # SSE 必需
    }
}
```

### CORS 配置

后端 `CORS_ORIGIN` 环境变量需设置为前端实际部署地址：

```
CORS_ORIGIN=https://your-domain.com
```

多个域名用逗号分隔：

```
CORS_ORIGIN=http://localhost:5173,https://your-domain.com
```

## 视频播放

视频通过 B 站嵌入播放器实现：

```
https://player.bilibili.com/player.html?bvid={BV号}&high_quality=1
```

无需额外配置。字幕通过后端 `/api/bilibili/subtitle` 接口获取。

## 浏览器兼容性

- Chrome/Edge 90+
- Firefox 90+
- Safari 15+
- 需要 ES2020 支持（可选链、空值合并）

## 许可证

MIT
