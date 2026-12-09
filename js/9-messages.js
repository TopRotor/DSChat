// ============================================================
// 9. СООБЩЕНИЯ
// Зависит от: 2-state.js (state, autoScroll, $messages, scrollBtnEl)
//             3-markdown.js (renderMarkdownSafe, escapeHtml, lazyHighlightAllIn)
//             11-modals.js (openImg, openPreview)
//             12-payments.js (appendMsgMeta, updateContextBtn)
// ============================================================
const MESSAGES_PER_PAGE = 30;

// --- Логика сворачивания длинных сообщений ---
function initExpandButtons() {
  document.querySelectorAll('.msg.user-msg .bubble').forEach(bubble => {
    // Если кнопка уже создана или сообщение короткое — пропускаем
    if (bubble.dataset.hasExpand) return;
    if (bubble.scrollHeight <= 300) return;

    bubble.dataset.hasExpand = 'true';
    
    const btn = document.createElement('button');
    btn.className = 'expand-btn';
    btn.textContent = 'Показать полностью';
    btn.onclick = (e) => {
      e.stopPropagation();
      const isExpanded = bubble.classList.toggle('expanded');
      btn.textContent = isExpanded ? 'Свернуть' : 'Показать полностью';
    };
    
    // Вставляем кнопку в .msg-body сразу после пузыря
    bubble.parentNode.insertBefore(btn, bubble.nextSibling);
  });
}
// ----------------------------------------------

function renderEmptyState(){
  $messages.innerHTML =
    '<div class="empty-state">' +
      '<h2>Чем помочь?</h2>' +
      '<div>Выбери модель сверху и напиши сообщение</div>' +
      '<div class="empty-hint">Если моделей нет — открой настройки и вставь API-ключ</div>' +
    '</div>';
  updateScrollBtn();
}

function renderMessages(){
  const chat = state.chats.find(c => c.id === state.activeId);
  if(!chat || !chat.messages.length){ renderEmptyState(); return; }

  const total = chat.messages.length;
  const startFrom = Math.max(0, total - MESSAGES_PER_PAGE);
  const toRender  = chat.messages.slice(startFrom);
  const skipped   = startFrom;

  const frag = document.createDocumentFragment();

  if(skipped > 0){
    const divider = document.createElement('div');
    divider.className = 'msgs-more';
    divider.textContent = '↑ Показать ещё';
    divider.onclick = () => {
      renderMessagesPaged(MESSAGES_PER_PAGE);
    };
    frag.appendChild(divider);
  }

  toRender.forEach((m, i) => {
    const realIdx = startFrom + i;
    appendMessageElToFrag(frag, m.role, m.content, m.files, m.fileContents, m, realIdx);
  });

  $messages.innerHTML = '';
  $messages.appendChild(frag);

  autoScroll = true;
  scrollToBottomStable(true);
  updateScrollBtn();
  lazyHighlightAllIn($messages);
  
  // --- Инициализируем кнопки для истории чата ---
  initExpandButtons(); 
}

function renderMessagesPaged(extra){
  const chat = state.chats.find(c => c.id === state.activeId);
  if(!chat) return;
  const total = chat.messages.length;
  const startFrom = Math.max(0, total - MESSAGES_PER_PAGE - extra);
  const toRender  = chat.messages.slice(startFrom);
  const skipped   = startFrom;

  const frag = document.createDocumentFragment();

  if(skipped > 0){
    const divider = document.createElement('div');
    divider.className = 'msgs-more';
    divider.textContent = '↑ Показать ещё';
    divider.onclick = () => {
      renderMessagesPaged(extra + MESSAGES_PER_PAGE);
    };
    frag.appendChild(divider);
  }

  toRender.forEach((m, i) => {
    const realIdx = startFrom + i;
    appendMessageElToFrag(frag, m.role, m.content, m.files, m.fileContents, m, realIdx);
  });

  const prevScrollHeight = $messages.scrollHeight;

  $messages.innerHTML = '';
  $messages.appendChild(frag);
  lazyHighlightAllIn($messages);

  requestAnimationFrame(() => {
    const newH = $messages.scrollHeight;
    $messages.scrollTop = newH - prevScrollHeight;
  });
  updateScrollBtn();
  
  // --- Инициализируем кнопки для подгруженных старых сообщений ---
  initExpandButtons();
}

/* ---------- Внутренний рендер сообщения (общий для frag и живого) ---------- */
function buildMessageEl(role, text, files, fileContents, msg, idx){
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap';

  const msgEl = document.createElement('div');
  msgEl.className = 'msg ' + (role === 'user' ? 'user-msg' : 'ai-msg');
  if(msg && msg.status) msgEl.dataset.status = msg.status;
  if(typeof idx === 'number') msgEl.dataset.idx = idx;

  const avatar = document.createElement('div');
  avatar.className = 'avatar ' + (role === 'user' ? 'user' : 'ai');
  avatar.textContent = role === 'user' ? 'Вы' : 'AI';

  const body = document.createElement('div');
  body.className = 'msg-body';

  const bubble = document.createElement('div');
  bubble.className = 'bubble';

  // 1) вложения — ДО контента, в общей обёртке .msg-files
  if(files && files.length && role !== 'assistant'){
    const filesBox = document.createElement('div');
    filesBox.className = 'msg-files';
    files.forEach(f => {
      const isImage = f.mime && f.mime.startsWith('image/');
      if(isImage && f.dataUrl){
        const wrapImg = document.createElement('div');
        wrapImg.className = 'attach-sent';
        const img = document.createElement('img');
        img.src = f.dataUrl;
        img.alt = f.name || '';
        img.loading = 'lazy';
        img.onclick = () => openImg(f.dataUrl);
        wrapImg.appendChild(img);
        filesBox.appendChild(wrapImg);
      } else if(f.text && fileContents){
        const det = document.createElement('details');
        det.className = 'file-block';
        const sum = document.createElement('summary');
        sum.textContent = `📄 ${f.name || 'файл'}`;
        det.appendChild(sum);
        const pre = document.createElement('pre');
        pre.textContent = fileContents;
        det.appendChild(pre);
        filesBox.appendChild(det);
      }
    });
    if(filesBox.children.length) bubble.appendChild(filesBox);
  }

   // 2) контент
  const contentEl = document.createElement('div');
  contentEl.className = 'content';
  if(text){
    if(role === 'user'){
      contentEl.innerHTML = renderMarkdownUserSafe(text);
    } else {
      contentEl.innerHTML = renderMarkdownSafe(text);
    }
  } else if(role === 'assistant'){
    contentEl.innerHTML = '';
  }
  bubble.appendChild(contentEl);

  if(role === 'assistant' && msg){
    appendMsgMeta(bubble, msg);
  }

  body.appendChild(bubble);

  // ← NEW: строка действий под сообщением (стиль DeepSeek)
  const actions = document.createElement('div');
  actions.className = 'msg-actions';
  actions.innerHTML = `
    <button class="msg-act" data-act="copy" title="Копировать" aria-label="Копировать">
      <svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
      </svg>
    </button>`;
  body.appendChild(actions);
  // ← /NEW

  if(role === 'user'){
    msgEl.appendChild(body);
    msgEl.appendChild(avatar);
  } else {
    msgEl.appendChild(avatar);
    msgEl.appendChild(body);
  }

  wrap.appendChild(msgEl);

  return { wrap, msgEl, bubble, contentEl };
}

function appendMessageElToFrag(frag, role, text, files, fileContents, msg, idx){
  const { wrap } = buildMessageEl(role, text, files, fileContents, msg, idx);
  frag.appendChild(wrap);
}

function appendMessageEl(role, text, files, fileContents, scroll){
  const { wrap, msgEl, bubble, contentEl } = buildMessageEl(role, text, files, fileContents, null, null);
  $messages.appendChild(wrap);

  if(text) lazyHighlightAllIn(contentEl);
  if(scroll) scrollToBottomStable();
  
  // --- Проверяем, не нужно ли добавить кнопку для только что отправленного сообщения ---
  initExpandButtons();

  return { msgEl, bubble, contentEl };
}

function updateScrollBtn(){
  if(!scrollBtnEl) return;
  const el = $messages;
  if(!el) return;
  const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
  scrollBtnEl.classList.toggle('show', dist > 200);
}

function isNearBottom(threshold){
  const el = $messages;
  if(!el) return true;
  const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
  return dist < (threshold || 80);
}

function scrollToBottom(force){
  if(force){ scrollToBottomStable(); return; }
  if(autoScroll){ scrollToBottomStable(); }
}

// Единственный слушатель скролла #messages
let isProgrammaticScroll = false;

if($messages){
  let _lastScrollTop = $messages.scrollTop;

  $messages.addEventListener('scroll', () => {
    const cur = $messages.scrollTop;

    // Первое scroll-событие после программного скролла — пропускаем и снимаем флаг
    if(isProgrammaticScroll){
      isProgrammaticScroll = false;
      _lastScrollTop = cur;
      return;
    }

    const wentUp = cur < _lastScrollTop - 2;
    if (wentUp) {
      autoScroll = false;
    } else if (isNearBottom(80)) {
      autoScroll = true;
    }
    _lastScrollTop = cur;
    updateScrollBtn();
  }, { passive: true });
}

if(scrollBtnEl){
  scrollBtnEl.addEventListener('click', () => {
    autoScroll = true;
    scrollToBottomStable();
  });
}

// ============================================================
// Обновление заголовка чата и бейджа контекста
// ============================================================
function updateHeader(){
  const chat = getActiveChat();
  const titleEl = document.getElementById('chatTitle');

  if(titleEl){
    titleEl.textContent = chat ? (chat.title || 'Новый чат') : 'Новый чат';
  }

  const badge = document.getElementById('ctxBadge');
  if(badge && chat){
    const mode = chat.context?.mode || 'normal';
    const map = {
      min: '1',
      normal: '6',
      coder: '10',
      full: '∞',
      custom: chat.context?.depth || '?'
    };
    badge.textContent = map[mode] || '∞';
  }
}

// ============================================================
// COPY MESSAGE — копирование текста сообщения (стиль DeepSeek)
// ============================================================
(function setupMessageCopy(){
  const CHECK_ICON = `
    <svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="20 6 9 17 4 12"/>
    </svg>`;

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('.msg-act[data-act="copy"]');
    if(!btn) return;

    const msgEl = btn.closest('.msg');
    if(!msgEl) return;

    let text = '';
    const idx = msgEl.dataset.idx !== undefined ? parseInt(msgEl.dataset.idx, 10) : NaN;
    try {
      const chat = state.chats.find(c => c.id === state.activeId);
      if(chat && chat.messages && Number.isInteger(idx) && chat.messages[idx]){
        text = chat.messages[idx].content || '';
      }
    } catch(_) { /* ignore */ }

    if(!text){
      const contentEl = msgEl.querySelector('.content');
      if(contentEl){
        text = (contentEl.innerText || contentEl.textContent || '').trim();
      }
    }

    if(!text) return;

    try {
      if(navigator.clipboard && navigator.clipboard.writeText){
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch(err){}
        document.body.removeChild(ta);
      }

      const prevHTML  = btn.innerHTML;
      const prevTitle = btn.getAttribute('title');
      btn.innerHTML = CHECK_ICON;
      btn.classList.add('copied');
      btn.setAttribute('title', 'Скопировано');

      setTimeout(() => {
        btn.innerHTML = prevHTML;
        btn.classList.remove('copied');
        btn.setAttribute('title', prevTitle || 'Копировать');
      }, 1400);

    } catch(err){
      console.warn('copy message failed:', err);
      if(typeof toast === 'function') toast('Не удалось скопировать');
    }
  });
})();

// ============================================================
// ПЛАВНЫЙ СКРОЛЛ ВНИЗ
// Один rAF на вызов, без «догоняющих» таймеров.
// isProgrammaticScroll сбрасывается в первом scroll-событии.
// ============================================================
let _scrollRafPending = false;

function scrollToBottomStable(force){
  const el = $messages;
  if(!el) return;
  if(!force && !autoScroll) return;

  if(_scrollRafPending) return;
  _scrollRafPending = true;

  isProgrammaticScroll = true;

  requestAnimationFrame(() => {
    _scrollRafPending = false;
    if(!force && !autoScroll){
      isProgrammaticScroll = false;
      return;
    }
    el.scrollTop = el.scrollHeight;
  });
}
