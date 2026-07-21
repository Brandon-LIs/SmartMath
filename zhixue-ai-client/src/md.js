/**
 * Markdown + KaTeX 渲染引擎
 * 支持：**粗体**、`代码`、$公式$、$$块级公式$$、列表、标题、引用
 */
export function renderMarkdown(el, md) {
  if (!el) return;
  if (!md) { el.innerHTML = ''; return; }
  el.innerHTML = parseMd(md);
  
  // KaTeX 渲染
  if (window.renderMathInElement) {
    window.renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
        { left: '\\[', right: '\\]', display: true },
      ],
      throwOnError: false,
    });
  }
  // 块级公式 fallback
  el.querySelectorAll('.math-block').forEach(d => {
    if (window.katex) {
      try { window.katex.render(d.textContent, d, { displayMode: true, throwOnError: false }); }
      catch {}
    }
  });
}

export function appendDelta(el, delta) {
  if (!el) return;
  el._mdBuf = (el._mdBuf || '') + delta;
  renderMarkdown(el, el._mdBuf);
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseInline(line) {
  // 先临时标记公式
  let parts = [];
  let i = 0;
  while (i < line.length) {
    // 行内公式 $...$
    if (line[i] === '$') {
      const end = line.indexOf('$', i + 1);
      if (end > i && line[i+1] !== '$') { // 不是 $$
        parts.push({ t: 'math', v: line.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    // 粗体 **...**
    if (line.slice(i, i+2) === '**') {
      const end = line.indexOf('**', i + 2);
      if (end > i) {
        parts.push({ t: 'bold', v: line.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    // 行内代码 `...`
    if (line[i] === '`') {
      const end = line.indexOf('`', i + 1);
      if (end > i) {
        parts.push({ t: 'code', v: line.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    // 普通字符
    const start = i;
    while (i < line.length && line[i] !== '$' && line.slice(i, i+2) !== '**' && line[i] !== '`') i++;
    if (i > start) parts.push({ t: 'text', v: line.slice(start, i) });
  }
  
  return parts.map(p => {
    switch (p.t) {
      case 'bold': return `<strong>${escapeHtml(p.v)}</strong>`;
      case 'code': return `<code>${escapeHtml(p.v)}</code>`;
      case 'math': return `<span class="inline-math">$${p.v}$</span>`;
      default: return escapeHtml(p.v);
    }
  }).join('');
}

export function parseMd(md) {
  if (!md) return '';
  const lines = md.split('\n');
  const out = [];
  let i = 0;
  let inCode = false;
  let codeBuf = [];
  
  while (i < lines.length) {
    const line = lines[i];
    
    // 代码块
    if (/^```/.test(line.trim())) {
      if (inCode) {
        out.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        inCode = true;
      }
      i++; continue;
    }
    if (inCode) { codeBuf.push(line); i++; continue; }

    // 块级公式 $$...$$
    if (/^\$\$/.test(line.trim())) {
      let block = [line.trim().replace(/^\$\$/, '').replace(/\$\$$/, '')];
      if (line.trim().replace(/^\$\$/, '').includes('$$')) {
        // 单行
        out.push(`<div class="math-block">${block[0]}</div>`);
        i++; continue;
      }
      i++;
      while (i < lines.length && !/\$\$$/.test(lines[i].trim())) {
        block.push(lines[i]); i++;
      }
      if (i < lines.length) block.push(lines[i].replace(/\$\$$/, ''));
      i++;
      out.push(`<div class="math-block">${block.join('\n').trim()}</div>`);
      continue;
    }

    // 标题
    const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      out.push(`<h${level}>${parseInline(hMatch[2])}</h${level}>`);
      i++; continue;
    }

    // 引用
    if (/^>\s/.test(line)) {
      const quotes = [];
      while (i < lines.length && /^>\s/.test(lines[i])) {
        quotes.push(lines[i].replace(/^>\s/, ''));
        i++;
      }
      out.push(`<blockquote>${parseInline(quotes.join(' '))}</blockquote>`);
      continue;
    }

    // 无序列表
    if (/^[-*+]\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^[-*+]\s/, '')));
        i++;
      }
      out.push('<ul>' + items.map(it => `<li>${it}</li>`).join('') + '</ul>');
      continue;
    }

    // 有序列表
    if (/^\d+\.\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^\d+\.\s/, '')));
        i++;
      }
      out.push('<ol>' + items.map(it => `<li>${it}</li>`).join('') + '</ol>');
      continue;
    }

    // 空行
    if (line.trim() === '') {
      // 段落分隔
      i++; continue;
    }

    // 普通段落
    const para = [];
    while (i < lines.length && line.trim() !== '' && !/^(#{1,4}|\$|[-*+]\s|\d+\.\s|>|\|)/.test(lines[i]) && !/^```/.test(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    if (para.length) {
      out.push(`<p>${parseInline(para.join(' '))}</p>`);
    } else {
      i++;
    }
  }

  return out.join('\n');
}
