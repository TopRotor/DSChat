// ============================================================
// 10d. COMPOSER — отправка и стриминг
// ============================================================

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

  // Автозаголовок: переименовывает чат, только если он ещё «Новый чат».
  // (updateChatTitle из 7-chats-core.js до этого нигде не вызывался.)
if (typeof updateChatTitle === 'function' && chat.title === 'Новый чат') {
  updateChatTitle(chat.id, text);
}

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

          // ✅ фиксируем finish_reason (важно для «Продолжить»)
          const choice = json?.choices?.[0];
          if(choice?.finish_reason){
            assistantMsg.finish_reason = choice.finish_reason;
          }

          const delta = choice?.delta?.content;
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

          // ✅ фиксируем finish_reason и в остатке
          const choice = json?.choices?.[0];
          if(choice?.finish_reason){
            assistantMsg.finish_reason = choice.finish_reason;
          }

          const delta = choice?.delta?.content;
          if(delta){
            acc += delta;
          }
        } catch(_) {}
      }
    }

    if(statusEl.parentNode) statusEl.remove();

    assistantMsg.content = acc;
    // ✅ если упёрлись в лимит токенов — статус 'length', иначе 'done'
    assistantMsg.status  = (assistantMsg.finish_reason === 'length') ? 'length' : 'done';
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

console.log('[10d-composer-send] ok');