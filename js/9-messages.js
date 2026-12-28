// ============================================================
// 9. СООБЩЕНИЯ
// Зависит от: 2-state.js (state, autoScroll, $messages, scrollBtnEl)
//             3-markdown.js (renderMarkdownSafe, renderMarkdownUserSafe, escapeHtml, lazyHighlightAllIn)
//             11-modals.js (openImg, openPreview)
//             12-payments.js (appendMsgMeta, updateContextBtn)
// ============================================================
const MESSAGES_PER_PAGE = 30;

// --- Логика сворачивания длинных сообщений ---
function initExpandButtons() {
  document.querySelectorAll('.msg.user-msg .bubble').forEach(bubble => {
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

    bubble.parentNode.insertBefore(btn, bubble.nextSibling);
  });
}
// ----------------------------------------------

function renderEmptyState(){
  $messages.innerHTML=`<div class="empty-state">
    <div class="hello"><img src="icons/icon-192.png" width="48" height="48" alt="DSChat"><h2>Чем помочь?</h2></div>
    <p id="emptySub"></p>
  </div>`;
  updateScrollBtn();
}

function renderMessages(){
  syncComposer();
  const chat = getActiveChat();
  $messages.replaceChildren();
  autoScroll = true;
  if(!chat?.messages.length) renderEmptyState();
  else {
    prependMessages(Math.max(0, chat.messages.length - MESSAGES_PER_PAGE));
    scrollToBottomStable();
  }
  Navigation.reset();
  updateScrollBtn();
<<<<<<< HEAD
=======
  lazyHighlightAllIn($messages);
  initExpandButtons();
>>>>>>> d067ccc9ca8864110023ec9f0ab778e1e31b2ee8
}

// Добавляем только недостающие сообщения, сохраняя DOM текущего ответа.
function prependMessages(start){
  const chat = getActiveChat();
  const first = $messages.querySelector('.msg');
  const end = first ? Number(first.dataset.idx) : chat.messages.length;
  if(start >= end) return;
  const frag = document.createDocumentFragment();
  $messages.querySelector('.msgs-more')?.remove();
  if(start > 0){
    const more = el('button', 'msgs-more', '↑ Показать ещё');
    more.onclick = () => {
      autoScroll = false;
      const anchor = $messages.querySelector('.msg');
      const top = anchor.getBoundingClientRect().top;
      prependMessages(Math.max(0,start - MESSAGES_PER_PAGE));
      $messages.scrollTop += anchor.getBoundingClientRect().top - top;
      updateScrollBtn();
    };
    frag.append(more);
  }
<<<<<<< HEAD
  for(let i=start; i<end; ++i){
    const m = chat.messages[i];
    appendMessageElToFrag(frag, m.role, m.content, m.files, m.fileContents, m, i);
  }
  $messages.prepend(frag);
=======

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
>>>>>>> d067ccc9ca8864110023ec9f0ab778e1e31b2ee8
  initExpandButtons();
}

/* ---------- Внутренний рендер сообщения (общий для frag и живого) ---------- */
function buildMessageEl(role, text, files, fileContents, msg, idx){
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap';

  const msgEl = document.createElement('div');
  msgEl.className = 'msg ' + (role === 'user' ? 'user-msg' : 'ai-msg');
  if(msg && msg.status) msgEl.dataset.status = msg.status;
  if(role==='assistant' && !text) msgEl.classList.add('no-answer');
  if(typeof idx === 'number') msgEl.dataset.idx = idx;

  const avatar = document.createElement('div');
  avatar.className = 'avatar ' + (role === 'user' ? 'user' : 'ai');
  if(role==='user') avatar.textContent='Вы';
  else avatar.innerHTML='<img src="icons/icon-28.png" width="28" height="28" alt="DSChat">';

  const body = document.createElement('div');
  body.className = 'msg-body';

  const bubble = document.createElement('div');
  bubble.className = 'bubble';

  // 1) вложения — ДО контента, все как аккуратные файлы-чипы
  if(files && files.length && role !== 'assistant'){
    const filesBox = document.createElement('div');
    filesBox.className = 'msg-files';

    files.forEach(f => {
      const isImage = f.mime && f.mime.startsWith('image/');

      if(isImage && f.dataUrl){
        // Фото — как файл-чип, клик открывает превью
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'file-chip file-chip-img';
        chip.title = f.name || 'Изображение';
        chip.innerHTML =
          '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
            '<rect x="3" y="3" width="18" height="18" rx="2"/>' +
            '<circle cx="8.5" cy="8.5" r="1.5"/>' +
            '<path d="M21 15l-5-5L5 21"/>' +
          '</svg>' +
          '<span class="file-chip-name"></span>';
        chip.querySelector('.file-chip-name').textContent = f.name || 'image';
<<<<<<< HEAD
        const img=new Image();
        img.src=f.dataUrl; img.alt=''; img.loading='lazy';
        chip.querySelector('svg').replaceWith(img);
        chip.onclick = () => openImg(f.dataUrl);
        filesBox.appendChild(chip);

      } else if(f.text){
=======
        chip.onclick = () => openImg(f.dataUrl);
        filesBox.appendChild(chip);

      } else if(f.text && fileContents){
>>>>>>> d067ccc9ca8864110023ec9f0ab778e1e31b2ee8
        // Текстовый файл — тот же чип + раскрытие по клику
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'file-chip file-chip-text';
        chip.title = f.name || 'Файл';
        chip.innerHTML =
          '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>' +
            '<polyline points="14 2 14 8 20 8"/>' +
          '</svg>' +
          '<span class="file-chip-name"></span>';
        chip.querySelector('.file-chip-name').textContent = f.name || 'файл';

        // Раскрытие содержимого под чипом
<<<<<<< HEAD
        const det = document.createElement('div');
=======
        const det = document.createElement('details');
>>>>>>> d067ccc9ca8864110023ec9f0ab778e1e31b2ee8
        det.className = 'file-block';
        det.style.display = 'none';
        const pre = document.createElement('pre');
        pre.textContent = f.text;
        det.appendChild(pre);

        chip.onclick = () => {
          const open = det.style.display !== 'none';
          det.style.display = open ? 'none' : 'block';
          chip.classList.toggle('open', !open);
<<<<<<< HEAD
          initExpandButtons();
          if(!open && !bubble.classList.contains('expanded')) bubble.parentNode.querySelector('.expand-btn')?.click();
=======
>>>>>>> d067ccc9ca8864110023ec9f0ab778e1e31b2ee8
        };

        filesBox.appendChild(chip);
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
    showReasoning(bubble,msg);
    appendMsgMeta(bubble, msg);
  }

  body.appendChild(bubble);

  // строка действий под сообщением (стиль DeepSeek)
  const actions = document.createElement('div');
  actions.className = 'msg-actions';
  actions.innerHTML = `
    <button class="msg-act" data-act="copy" title="Копировать" aria-label="Копировать">
      <svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
      </svg>
    </button>`;
  const share=el('button','msg-act to-project','<svg class="icon"><use href="#i-folder"/></svg> В общие');
  share.type='button';
  share.title='Сохранить текст в общих записях проекта';
  share.onclick=()=>Projects.fromMessage(idx);
  if(text || role==='assistant') actions.append(share);
  body.appendChild(actions);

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
  $messages.querySelector('.empty-state')?.remove();
  const idx = getActiveChat().messages.length-1;
  const { wrap, msgEl, bubble, contentEl } = buildMessageEl(role, text, files, fileContents, null, idx);
  $messages.appendChild(wrap);
  Navigation.refresh();

  if(text) lazyHighlightAllIn(contentEl);
  if(scroll) scrollToBottomStable();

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

// Единственный слушатель скролла #messages
let isProgrammaticScroll = false;

if($messages){
  let _lastScrollTop = $messages.scrollTop;

  $messages.addEventListener('scroll', () => {
    const cur = $messages.scrollTop;

    // Первое scroll-событие после программного скролла — пропускаем и снимаем флаг
    updateScrollBtn();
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

// ============================================================
// Обновление заголовка чата и бейджа контекста
// ============================================================
function updateHeader(){
  Projects.badge();
  initModels(getActiveChat()?.model);
  const chat = getActiveChat();
  const titleEl = document.getElementById('chatTitle');

  if(titleEl){
    titleEl.textContent = chat ? (chat.title || 'Новый чат') : 'Новый чат';
  }

  updateContextBtn();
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



  requestAnimationFrame(() => {
    _scrollRafPending = false;
    if(!force && !autoScroll){
      isProgrammaticScroll = false;
      return;
    }
    isProgrammaticScroll = !isNearBottom(1);
    el.scrollTop = el.scrollHeight;
    updateScrollBtn();
  });
}