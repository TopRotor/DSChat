// ============================================================
// 10. COMPOSER — файлы, контекст, отправка, стриминг
// ============================================================
// ⚠️ УСТАРЕЛО (legacy). Этот файл НЕ подключается ни в index.html,
//    ни в sw.js. Актуальная реализация разбита на:
//      10a-composer-context.js   — контекст/токены
//      10b-composer-files.js     — вложения
//      10c-composer-ui.js        — вёрстка композера, превью
//      10d-composer-send.js      — отправка и стриминг
//      10e-composer-continue.js  — «Продолжить»
//    Оставлен только как история. НЕ РЕДАКТИРУЙТЕ: правки здесь
//    не попадут в работающее приложение (и дадут дубли функций).
// ============================================================

/* ────────────────────────────────────────────
   КОНТЕКСТ — отбор сообщений для API по chat.context.mode
   ──────────────────────────────────────────── */
const CONTEXT_MODES = {
  min:    1,   // только последнее сообщение
  normal: 6,   // последние 6 (3 пары)
  coder:  10,  // последние 10 (5 пар)
  full:  -1    // всё
};

function buildContextMessages(chat){
  if(!chat || !Array.isArray(chat.messages) || !chat.messages.length) return [];
  const msgs = chat.messages;

  const mode  = chat.context?.mode || 'normal';
  const total = msgs.length;

  let limit;
  if(mode === 'full'){
    limit = total;
  } else if(mode === 'custom'){
    const d = Number(chat.context?.depth);
    limit = Number.isFinite(d) && d > 0 ? d : 6;
  } else {
    limit = CONTEXT_MODES[mode] ?? 6;
  }

  if(limit <= 0 || limit >= total) return msgs.slice();

  let slice = msgs.slice(total - limit);

  // Не разрываем пару user→assistant, но НЕ допускаем пустоты
  while(slice.length > 1 && slice[0].role === 'assistant'){
    slice.shift();
  }
  if(!slice.length) return msgs.slice();

  return slice;
}

/* ────────────────────────────────────────────
   VISION — определение «видит ли модель картинки»
   ──────────────────────────────────────────── */
const VISION_PATTERNS = [
  /vision/i,
  /llava/i,
  /bakllava/i,
  /minicpm-?v/i,
  /qwen[\d.]*-?vl/i,
  /deepseek-vl/i,
  /moondream/i,
  /gemma3/i,
  /cogvlm/i,
  /internvl/i,
  /pixtral/i,
  /idefics/i,
  /phi-?3.*vision/i
];

function isVisionModelLocal(id){
  if(!id) return false;
  // 1) явная запись в MODELS
  const m = (typeof MODELS !== 'undefined' ? MODELS : []).find(x => x.id === id);
  if(m && m.vision === true)  return true;
  if(m && m.vision === false) return false;
  // 2) динамические модели — по regex
  return VISION_PATTERNS.some(p => p.test(id));
}

/* ────────────────────────────────────────────
   СООБЩЕНИЕ → OpenAI-совместимый формат
   (работает и с Ollama /v1, и с OpenRouter, и с OpenAI)
   ──────────────────────────────────────────── */
function buildApiMessage(m){
  const hasImages    = m.files && m.files.some(f => f.dataUrl && f.mime && f.mime.startsWith('image/'));
  const hasTextFiles = m.files && m.files.some(f => f.text);

  // Текстовые файлы → приклеиваем к content
  let textContent = m.content || '';
  if(hasTextFiles){
    const txts = m.files.filter(f => f.text);
    textContent += '\n\n' + txts.map(f => `[Файл: ${f.name}]\n${f.text}`).join('\n\n');
  }

  // Нет картинок — обычный string content
  if(!hasImages){
    return { role: m.role, content: textContent };
  }

  // Есть картинки — OpenAI vision-формат
  const parts = [];
  if(textContent) parts.push({ type: 'text', text: textContent });
  m.files
    .filter(f => f.dataUrl && f.mime && f.mime.startsWith('image/'))
    .forEach(f => parts.push({
      type: 'image_url',
      image_url: { url: f.dataUrl }
    }));

  return { role: m.role, content: parts };
}

/* ────────────────────────────────────────────
   ПРЕВЬЮ ВЛОЖЕНИЙ
   ──────────────────────────────────────────── */
function renderAttachPreview(){
  const preview = document.getElementById('attachPreview');
  if(!preview) return;
  preview.innerHTML = '';
  if(!pendingFiles.length){ preview.classList.remove('show'); return; }
  preview.classList.add('show');

  pendingFiles.forEach((f) => {
    const chip = document.createElement('div');
    chip.className = 'attach-chip';

    if(f.dataUrl && f.mime && f.mime.startsWith('image/')){
      const img = document.createElement('img');
      img.src = f.dataUrl;
      img.onclick = () => openPreview(f.name || 'image', `<img src="${f.dataUrl}" style="max-width:100%">`);
      chip.appendChild(img);
    } else {
      const icon = document.createElement('span');
      icon.className = 'attach-chip-icon';
      icon.textContent = '📄';
      chip.appendChild(icon);
    }

    const name = document.createElement('span');
    name.className = 'attach-chip-name';
    name.textContent = f.name || 'файл';
    chip.appendChild(name);

    const rm = document.createElement('button');
    rm.className = 'attach-chip-rm';
    rm.type = 'button';
    rm.textContent = '×';
    rm.onclick = (e) => {
      e.stopPropagation();
      const idx = pendingFiles.indexOf(f);
      if(idx >= 0) pendingFiles.splice(idx, 1);
      renderAttachPreview();
      updateSendBtn();
    };
    chip.appendChild(rm);

    preview.appendChild(chip);
  });
}

/* ────────────────────────────────────────────
   ФАЙЛЫ
   ──────────────────────────────────────────── */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_FILE_CHARS  = 100000;

function handleFiles(fileList){
  const files = Array.from(fileList || []);
  files.forEach(file => {
    if(pendingFiles.length >= 10) return;

    const isImage = file.type && file.type.startsWith('image/');

    if(isImage){
      if(file.size > MAX_IMAGE_BYTES){
        alert(`Картинка ${file.name} слишком большая (макс. 5 МБ)`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        pendingFiles.push({
          name: file.name,
          mime: file.type,
          size: file.size,
          dataUrl: reader.result,
          text: null
        });
        renderAttachPreview();
        updateSendBtn();
      };
      reader.readAsDataURL(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        let txt = reader.result || '';
        let truncated = false;
        if(txt.length > MAX_FILE_CHARS){
          txt = txt.slice(0, MAX_FILE_CHARS);
          truncated = true;
        }
        pendingFiles.push({
          name: file.name,
          mime: file.type || 'text/plain',
          size: file.size,
          dataUrl: null,
          text: txt,
          truncated
        });
        renderAttachPreview();
        updateSendBtn();
      };
      if(file.size > 1024 * 1024 * 5){
        console.warn(`Файл ${file.name} большой (${(file.size/1024/1024).toFixed(1)} МБ) — читаю первые ${MAX_FILE_CHARS} символов`);
      }
      reader.readAsText(file);
    }
  });
}

function autoResizeTextarea(){
  if(!$inp) return;
  $inp.style.height = 'auto';
  const maxH = 240;
  $inp.style.height = Math.min($inp.scrollHeight, maxH) + 'px';
}

function updateSendBtn(){
  if(!$sendBtn) return;
  const $stopBtn = document.getElementById('stopBtn');

  const hasText  = $inp.value.trim().length > 0;
  const hasFiles = pendingFiles.length > 0;
  const canSend  = hasText || hasFiles;

  if(isStreaming){
    $sendBtn.style.display = 'none';
    $sendBtn.disabled = true;
    if($stopBtn){
      $stopBtn.classList.add('show');
      $stopBtn.style.display = 'flex';
    }
  } else {
    $sendBtn.style.display = '';
    $sendBtn.disabled = !canSend;
    $sendBtn.classList.toggle('disabled', !canSend);
    $sendBtn.setAttribute('aria-label', 'Отправить');
    if($stopBtn){
      $stopBtn.classList.remove('show');
      $stopBtn.style.display = 'none';
    }
  }
}

function updateComposerHint(){
  const hint = document.getElementById('composerHint');
  if(!hint) return;
  const chat = state.chats.find(c => c.id === state.activeId);
  if(!chat){ hint.textContent = ''; return; }
  const model = (MODELS.find(m => m.id === chat.model) || MODELS[0]);
  hint.textContent = model ? model.name : chat.model;
}

/* ────────────────────────────────────────────
   СТОП СТРИМИНГА
   ──────────────────────────────────────────── */
function stopStreaming(){
  if(currentAbort){
    try { currentAbort.abort(); } catch(_) {}
  }
  isStreaming = false;
  updateSendBtn();
}

/* ────────────────────────────────────────────
   ОТПРАВКА
   ──────────────────────────────────────────── */
async function send(){
  if(isStreaming){
    stopStreaming();
    return;
  }

  const text = $inp.value.trim();
  if(!text && !pendingFiles.length) return;

    const chat = state.chats.find(c => c.id === state.activeId);
  if(!chat) return;

  // ✅ при отправке всегда включаем автоскролл вниз
  autoScroll = true;

  // ── Endpoint / ключ — по провайдеру модели чата ──
  const apiKey  = (typeof getApiKey === 'function') ? getApiKey(chat) : (CONFIG.apiKey || '');
  const endpoint = (typeof getEndpoint === 'function') ? getEndpoint(chat) : '';
  const isLocal = /localhost|127\.0\.0\.1|192\.168\.|10\./.test(endpoint || '');

  // Ключ нужен только для облака
  if(!apiKey && !isLocal){
    if(typeof openModal === 'function') openModal('settingsModal');
    else if(typeof openSettings === 'function') openSettings();
    else alert('Сначала укажите API-ключ в настройках');
    return;
  }

  // ─────────────────────────────────────────
  // 1) Вставляем user-сообщение
  // ─────────────────────────────────────────
  const userMsg = {
    role: 'user',
    content: text,
    files: pendingFiles.map(f => ({
      name: f.name, mime: f.mime, size: f.size,
      dataUrl: f.dataUrl || null,
      text: f.text || null
    })),
    fileContents: pendingFiles.map(f => f.text || null).filter(Boolean).join('\n\n---\n\n') || null,
    ts: Date.now()
  };

  chat.messages.push(userMsg);
  saveState();

  // Обнуляем composer и рисуем user-пузырь
  pendingFiles = [];
  $inp.value = '';
  autoResizeTextarea();
  renderAttachPreview();
  updateSendBtn();

  appendMessageEl('user', userMsg.content, userMsg.files, userMsg.fileContents, true);

  // ─────────────────────────────────────────
  // 2) Проверка «нет зрения у модели»
  // ─────────────────────────────────────────
  const hasImage = userMsg.files.some(f => f.mime && f.mime.startsWith('image/'));
  const model    = MODELS.find(m => m.id === chat.model)
                || { id: chat.model, name: chat.model, vision: null };

  if(hasImage && !isVisionModelLocal(chat.model)){
    const warnMsg = {
      role: 'assistant',
      content: `⚠️ Модель **${model.name}** не видит изображения. Выберите vision-модель.`,
      status: 'done',
      ts: Date.now()
    };
    chat.messages.push(warnMsg);
    appendMessageEl('assistant', warnMsg.content, null, null, false);
    saveState();
    return;
  }

  // ─────────────────────────────────────────
  // 3) ✅ СНАЧАЛА собираем контекст (без пустого assistant!)
  // ─────────────────────────────────────────
  const ctxMessages = buildContextMessages(chat);

  let payloadMessages = ctxMessages
    .filter(m => m.role !== 'assistant' || (m.content && m.content.length))
    .map(buildApiMessage);

  // Страховка: если вдруг пусто — отправляем всё
  if(!payloadMessages.length){
    console.warn('[context] empty after trim → fallback to full history');
    payloadMessages = chat.messages
      .filter(m => (m.content && m.content.length) || (m.files && m.files.length))
      .map(buildApiMessage);
  }

  console.log(
    '[context] mode =', chat.context?.mode || 'normal',
    '| depth =',    chat.context?.depth ?? '—',
    '| всего =',    chat.messages.length,
    '| в API =',    payloadMessages.length
  );

  if(!payloadMessages.length){
    const errMsg = {
      role: 'assistant',
      content: '⚠️ Контекст пуст — нечего отправлять в API.',
      status: 'error',
      ts: Date.now()
    };
    chat.messages.push(errMsg);
    appendMessageEl('assistant', errMsg.content, null, null, true);
    appendMsgMeta($messages.lastElementChild?.querySelector('.bubble'), errMsg);
    saveState();
    return;
  }

  // ─────────────────────────────────────────
  // 4) ✅ ТЕПЕРЬ добавляем «пустой» assistant
  // ─────────────────────────────────────────
  const assistantMsg = {
    role: 'assistant',
    content: '',
    status: 'streaming',
    ts: Date.now()
  };
  chat.messages.push(assistantMsg);

  const { bubble, contentEl } = appendMessageEl('assistant', '', null, null, false);
  scrollToBottomStable();

  const statusEl = document.createElement('div');
  statusEl.className = 'msg-status';
  statusEl.innerHTML = '<span class="dot-pulse"></span> думает…';
  bubble.appendChild(statusEl);

  // ─────────────────────────────────────────
  // 5) Стриминг
  // ─────────────────────────────────────────
  const myAbort = new AbortController();
  currentAbort = myAbort;
  isStreaming  = true;
  updateSendBtn();

  let acc          = '';
  let rafId        = null;
  let lastRenderAt = 0;
  let saveTimer    = null;

  function flush(){
    if(rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      assistantMsg.content = acc;
      if(acc) assistantMsg.status = 'streaming';

      const now = Date.now();
      if(contentEl && (now - lastRenderAt > 100 || assistantMsg.status !== 'streaming')){
        lastRenderAt = now;
        contentEl.innerHTML = renderMarkdownSafe(acc);
        lazyHighlightAllIn(contentEl);
        if(autoScroll){
          scrollToBottomStable();
        }
      }

      if(!saveTimer){
        saveTimer = setTimeout(() => { saveTimer = null; saveState(); }, 500);
      }
    });
  }

  try {
        // ✅ endpoint
    const url = String(endpoint || '').replace(/\/+$/, '') + '/chat/completions';

    // ✅ headers — Authorization только если есть ключ
    const headers = { 'Content-Type': 'application/json' };
    if(apiKey) headers['Authorization'] = 'Bearer ' + apiKey;

    // ✅ body — stream_options только для облака
    const reqBody = {
      model: chat.model,
      messages: payloadMessages,
      temperature: chat.temperature ?? (DEFAULTS?.temperature ?? 0.7),
      stream: true
    };
    if(!isLocal){
      reqBody.stream_options = { include_usage: true };
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(reqBody),
      signal: myAbort.signal
    });

    if(!resp.ok){
      const errText = await resp.text();
      throw new Error(`HTTP ${resp.status}: ${errText.slice(0, 300)}`);
    }

    const reader  = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer    = '';

    while(true){
      const { done, value } = await reader.read();
      if(done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for(const line of lines){
        const trimmed = line.trim();
        if(!trimmed || !trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if(payload === '[DONE]') continue;

        try{
          const json = JSON.parse(payload);

          // usage может приходить в последнем чанке
          if(json.usage){
            assistantMsg.usage = json.usage;
          }

          const delta = json?.choices?.[0]?.delta?.content;
          if(delta){
            acc += delta;
            if(statusEl.parentNode) statusEl.remove();
            flush();
          }
        } catch(_) { /* ignore malformed lines */ }
      }
    }

    // Обрабатываем остаток buffer
    if(buffer.trim()){
      const lines = buffer.split('\n');
      for(const line of lines){
        const trimmed = line.trim();
        if(!trimmed || !trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if(payload === '[DONE]') continue;
        try{
          const json = JSON.parse(payload);
          if(json.usage){
            assistantMsg.usage = json.usage;
          }
          const delta = json?.choices?.[0]?.delta?.content;
          if(delta){
            acc += delta;
          }
        } catch(_) {}
      }
    }

    if(statusEl.parentNode) statusEl.remove();

    assistantMsg.content = acc;
    assistantMsg.status  = 'done';
    assistantMsg.ts      = Date.now();

    // 💰 Стоимость
    if(assistantMsg.usage && typeof calcCost === 'function'){
      assistantMsg.cost = calcCost(
        chat.model,
        assistantMsg.usage.prompt_tokens     || 0,
        assistantMsg.usage.completion_tokens || 0
      );
      if(assistantMsg.cost > 0 && typeof sessionSpent !== 'undefined'){
        sessionSpent += assistantMsg.cost;
        if(typeof renderBalanceBox === 'function') renderBalanceBox();
      }
    }

    if(contentEl){
      const oldMeta = bubble.querySelector('.msg-meta');
      if(oldMeta) oldMeta.remove();

      contentEl.innerHTML = renderMarkdownSafe(acc);
      lazyHighlightAllIn(contentEl);
      appendMsgMeta(bubble, assistantMsg);
    }

    // Не трогаем autoScroll — если пользователь прокрутил вверх, оставляем как есть
    if(autoScroll){
      scrollToBottomStable();
    }
    saveState();

  } catch(e){
    if(statusEl.parentNode) statusEl.remove();

    if(e.name === 'AbortError'){
      assistantMsg.status = 'stopped';
      if(contentEl && !acc){
        contentEl.innerHTML = '<em class="text-mute">— остановлено —</em>';
      }
    } else {
      assistantMsg.status = 'error';
      if(contentEl){
        contentEl.innerHTML = renderMarkdownSafe(acc || '') +
          `\n\n<p class="text-mute">⚠️ Ошибка: ${escapeHtml(e.message)}</p>`;
        lazyHighlightAllIn(contentEl);
      }
    }

        appendMsgMeta(bubble, assistantMsg);
    scrollToBottomStable();
    saveState();

  } finally {
    if(saveTimer){ clearTimeout(saveTimer); saveTimer = null; }
    if(rafId){ cancelAnimationFrame(rafId); rafId = null; }

    if(currentAbort === myAbort){
      isStreaming  = false;
      currentAbort = null;
      updateSendBtn();
    }
  }
}

// Клик по «Стоп»
(function(){
  const $stopBtn = document.getElementById('stopBtn');
  if($stopBtn){
    $stopBtn.addEventListener('click', stopStreaming);
  }
})();

console.log('[10-composer] ok');
