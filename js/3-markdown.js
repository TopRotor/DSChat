// ============================================================
// 1. MARKDOWN-IT + DOMPURIFY
// ============================================================

// Инстанс для AI-сообщений: разрешаем HTML (нужен для fence-правила с <div class="code-block">)
const md = window.markdownit({
  html: true, linkify: true, breaks: false,
  highlight: function (str, lang) {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return '<pre><code class="hljs language-' + lang + '">'
          + hljs.highlight(str, { language: lang, ignoreIllegals: true }).value
          + '</code></pre>';
      } catch (__) {}
    }
    return '<pre><code class="hljs">' + md.utils.escapeHtml(str) + '</code></pre>';
  }
});

// ОТДЕЛЬНЫЙ инстанс ТОЛЬКО для пользовательского ввода:
// html:false — не парсить HTML, linkify:false — не превращать URL в ссылки,
// breaks:true — переносы строк как в чате.
const mdUser = window.markdownit({
  html: false,
  linkify: false,
  breaks: true,
  highlight: function () { return ''; }
});

const defaultFence = md.renderer.rules.fence ||
  function(tokens, idx, options, env, self){ return self.renderToken(tokens, idx, options); };

md.renderer.rules.fence = function (tokens, idx, options, env, self) {
  const token = tokens[idx];
  const info = token.info ? md.utils.unescapeAll(token.info).trim() : '';
  const lang = info.split(/\s+/g)[0].toLowerCase();
  const isHtml = lang === 'html' || lang === 'htm';
  const label = lang || 'code';
  let html = defaultFence(tokens, idx, options, env, self);
  html = html.replace(/\n$/, '');

  let actions = '<div class="code-actions">'
    + '<button data-act="copy" title="Копировать" aria-label="Копировать">'
    + '<svg class="icon icon-sm"><use href="#i-copy"/></svg>'
    + '</button>';
  if (isHtml){
    actions += '<button data-act="preview" title="Предпросмотр" aria-label="Предпросмотр">'
      + '<svg class="icon icon-sm"><use href="#i-eye"/></svg>'
      + '</button>';
  }
  actions += '</div>';

  const header = '<div class="code-header"><span class="code-lang">'
    + escapeHtml(label) + '</span>' + actions + '</div>';
  return '<div class="code-block">' + header + html + '</div>';
};


function escapeHtml(s){
  return String(s)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;')
    .replace(/'/g,'&#39;');
}

// --- AI-сообщения: полный markdown + HTML + подсветка ---
function renderMarkdownSafe(text){
  if(!text) return '';
  try {
    const raw = md.render(String(text));
    return DOMPurify.sanitize(raw, {
      ADD_ATTR: ['target', 'data-act', 'rel', 'href', 'xlink:href'],
      ADD_TAGS: ['button', 'svg', 'use', 'symbol', 'rect', 'path', 'circle', 'polyline']
    });
  } catch(e){
    console.warn('markdown-it:', e);
    return '<pre>' + escapeHtml(text) + '</pre>';
  }
}

// --- Пользовательские сообщения: ТОЛЬКО безопасный текст + базовый markdown ---
function renderMarkdownUserSafe(text){
  if(!text) return '';
  try {
    // 1) Полное экранирование (включая кавычки)
    const escaped = String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    // 2) Рендер отдельным инстансом БЕЗ html и БЕЗ linkify
    const raw = mdUser.render(escaped);

    // 3) Санитайз: только безопасные теги, БЕЗ img/svg/div/button
    return DOMPurify.sanitize(raw, {
      ALLOWED_TAGS: [
        'p','br','hr','strong','b','em','i','u','s','del','code','pre','span',
        'ul','ol','li','blockquote','a','h1','h2','h3','h4','h5','h6',
        'table','thead','tbody','tr','th','td'
      ],
      ALLOWED_ATTR: ['href','title','target','rel','class']
    });
  } catch(e){
    console.warn('markdown-it (user):', e);
    return '<pre>' + escapeHtml(text) + '</pre>';
  }
}

function lazyHighlightAllIn(_root){ /* no-op */ }


// ============================================================
// ОБРАБОТЧИКИ КНОПОК В БЛОКАХ КОДА (КОПИРОВАТЬ И ПРЕДПРОСМОТР)
// ============================================================
document.addEventListener('click', async (e) => {
  // 1. Копировать
  const copyBtn = e.target.closest('.code-actions button[data-act="copy"]');
  if (copyBtn) {
    const codeBlock = copyBtn.closest('.code-block');
    if (!codeBlock) return;
    const codeEl = codeBlock.querySelector('pre code');
    if (!codeEl) return;
    const text = codeEl.innerText;

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }

      const prevHTML = copyBtn.innerHTML;
      copyBtn.innerHTML = '<svg class="icon icon-sm"><use href="#i-check"/></svg>';
      copyBtn.classList.add('copied');
      copyBtn.title = 'Скопировано';

      setTimeout(() => {
        copyBtn.innerHTML = prevHTML;
        copyBtn.classList.remove('copied');
        copyBtn.title = 'Копировать';
      }, 1400);
    } catch (err) {
      console.warn('Не удалось скопировать код:', err);
    }
    return;
  }

  // 2. Предпросмотр HTML
  const previewBtn = e.target.closest('.code-actions button[data-act="preview"]');
  if (previewBtn) {
    const codeBlock = previewBtn.closest('.code-block');
    if (!codeBlock) return;
    const codeEl = codeBlock.querySelector('pre code');
    if (!codeEl) return;
    const htmlCode = codeEl.innerText;

    if (typeof openPreview === 'function') {
      openPreview('preview.html', htmlCode);
    } else {
      console.warn('Функция openPreview не найдена');
    }
  }
});