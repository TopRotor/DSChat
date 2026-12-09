// ============================================================
// 1. MARKDOWN-IT + DOMPURIFY
// ============================================================
const md = window.markdownit({
  html: true, linkify: true, breaks: false,
  highlight: function (str, lang) {
    if (lang && hljs.getLanguage(lang)) {
      try {
        // ✅ Убрали class="hljs" у <pre>, оставили только у <code>
        return '<pre><code class="hljs language-' + lang + '">'
          + hljs.highlight(str, { language: lang, ignoreIllegals: true }).value
          + '</code></pre>';
      } catch (__) {}
    }
    // ✅ И здесь тоже убрали class="hljs" у <pre>
    return '<pre><code class="hljs">' + md.utils.escapeHtml(str) + '</code></pre>';
  }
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
  
  // Кнопки теперь содержат только иконки, без текста "Copy"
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
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function renderMarkdownSafe(text){
  if(!text) return '';
  try {
    const raw = md.render(String(text));
    // ГЛАВНЫЙ ФИКС: Разрешаем DOMPurify сохранять SVG иконки и атрибуты href
    return DOMPurify.sanitize(raw, { 
      ADD_ATTR: ['target', 'data-act', 'rel', 'href', 'xlink:href'], 
      ADD_TAGS: ['button', 'svg', 'use', 'symbol', 'rect', 'path', 'circle', 'polyline'] 
    });
  } catch(e){
    console.warn('markdown-it:', e);
    return '<pre>' + escapeHtml(text) + '</pre>';
  }
}
function renderMarkdownUserSafe(text){
  if(!text) return '';
  try {
    // 1) ЭКРАНИРУЕМ HTML-теги в пользовательском вводе:
    //    <div>  →  &lt;div&gt;
    //    <script>  →  &lt;script&gt;
    //    Это ГЛАВНОЕ — теперь markdown-it не увидит живой HTML.
    const escaped = String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // 2) Прогоняем через markdown — **жирный**, `код`, ```блоки```, списки работают
    const raw = md.render(escaped);

    // 3) Санитизация — на случай, если markdown-it что-то странное сгенерил
    //    (например, из ```html``` блока, где fence-правило вставило <div class="code-block">)
    return DOMPurify.sanitize(raw, {
      ALLOWED_TAGS: [
        'p','br','hr','strong','b','em','i','u','s','del','code','pre','span',
        'ul','ol','li','blockquote','a','h1','h2','h3','h4','h5','h6',
        'table','thead','tbody','tr','th','td',
        'div','button','svg','use','symbol','rect','path','circle','polyline'
      ],
      ALLOWED_ATTR: [
        'href','title','target','rel','class','data-act','xlink:href','viewBox',
        'fill','stroke','stroke-width','stroke-linecap','stroke-linejoin',
        'x','y','width','height','rx','ry','points','d','cx','cy','r'
      ],
      FORBID_TAGS: ['script','style','iframe','object','embed','form','input','img','video','audio','source','link','meta'],
      FORBID_ATTR: ['onerror','onload','onclick','onmouseover','onfocus','on*']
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
  // 1. Обработка кнопки "Копировать"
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
        // Фоллбэк для старых браузеров
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      
      // Меняем иконку на галочку на 1.4 секунды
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

  // 2. Обработка кнопки "Предпросмотр" (если это HTML-код)
  const previewBtn = e.target.closest('.code-actions button[data-act="preview"]');
  if (previewBtn) {
    const codeBlock = previewBtn.closest('.code-block');
    if (!codeBlock) return;
    
    const codeEl = codeBlock.querySelector('pre code');
    if (!codeEl) return;
    
    const htmlCode = codeEl.innerText;
    
    // Проверяем, существует ли функция openPreview (из 11-modals.js)
    if (typeof openPreview === 'function') {
      // ВАЖНО: сигнатура — openPreview(name, html), превью рендерится через
      // iframe.srcdoc, поэтому передаём сам HTML-код (а не Data URL).
      openPreview('preview.html', htmlCode);
    } else {
      console.warn('Функция openPreview не найдена');
    }
  }
});

