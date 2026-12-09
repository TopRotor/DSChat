// ============================================================
// 10e. COMPOSER — «Продолжить генерацию»
// Добавляет кнопку «Продолжить» к оборванным ответам ассистента.
// Работает поверх send() — не меняет существующую логику.
// ============================================================

/* ────────────────────────────────────────────
   Когда показывать кнопку «Продолжить»
   ──────────────────────────────────────────── */
function canContinueMessage(msg){
  if(!msg || msg.role !== 'assistant') return false;
  // не показываем, если уже идёт стриминг
  if(typeof isStreaming !== 'undefined' && isStreaming) return false;
  // нечего продолжать, если ответ пустой и не было ошибки
  const hasContent = (msg.content && msg.content.trim().length > 0);
  const status = msg.status || 'done';
  if(status === 'streaming') return false;
  if(status === 'stopped')   return true;
  if(status === 'error')     return true;
  if(status === 'length')    return true;          // упёрлись в max_tokens
  if(status === 'done' && msg.finish_reason === 'length') return true;
  // пустой ответ — тоже повод продолжить
  if(status === 'done' && !hasContent) return true;
  return false;
}

/* ────────────────────────────────────────────
   Сборка сообщений для «продолжения»
   Берём весь контекст + последний ответ ассистента как assistant-реплику,
   чтобы модель продолжила с того же места.
   ──────────────────────────────────────────── */
function buildContinuePayload(chat, assistantMsg){
  // 1) базовый контекст (как в обычной отправке)
  const ctx = (typeof buildContextMessages === 'function')
    ? buildContextMessages(chat)
    : chat.messages.slice();

  // 2) фильтруем «пустые» assistant-сообщения
  const cleaned = ctx.filter(m =>
    m.role !== 'assistant' || (m.content && m.content.length)
  );

  // 3) гарантируем, что последний — это assistantMsg с текущим контентом
  const last = cleaned[cleaned.length - 1];
  if(!last || last !== assistantMsg){
    // если по какой-то причине не попал — добавим принудительно
    cleaned.push({
      role: 'assistant',
      content: assistantMsg.content || '',
      files: assistantMsg.files || null,
      ts: assistantMsg.ts
    });
  }

  return cleaned.map(m =>
    (typeof buildApiMessage === 'function')
      ? buildApiMessage(m)
      : { role: m.role, content: m.content || '' }
  );
}

/* ────────────────────────────────────────────
   Основная функция продолжения
   ──────────────────────────────────────────── */
/* ────────────────────────────────────────────
   Основная функция продолжения
   ──────────────────────────────────────────── */
async function continueGeneration(chatId, msgIndex){
  const chat = state.chats.find(c => c.id === chatId);
  if(!chat) return;

  const assistantMsg = chat.messages[msgIndex];
  if(!assistantMsg || assistantMsg.role !== 'assistant') return;

  if(typeof isStreaming !== 'undefined' && isStreaming) return;
  if(!canContinueMessage(assistantMsg)) return;

  // ── endpoint / ключ ──
  const apiKey   = (typeof getApiKey === 'function') ? getApiKey(chat) : (CONFIG.apiKey || '');
  const endpoint = (typeof getEndpoint === 'function') ? getEndpoint(chat) : '';
  const isLocal  = /localhost|127\.0\.0\.1|192\.168\.|10\./.test(endpoint || '');

  if(!apiKey && !isLocal){
    if(typeof openModal === 'function') openModal('settingsModal');
    else if(typeof openSettings === 'function') openSettings();
    else alert('Сначала укажите API-ключ в настройках');
    return;
  }

  // ── сообщение в API ──
  const payloadMessages = buildContinuePayload(chat, assistantMsg);
  if(!payloadMessages.length) return;

  // ── готовим DOM-элемент этого сообщения ──
  let $el = document.querySelector(`.msg[data-idx="${msgIndex}"]`);

  if(!$el){
    // fallback: порядок .msg в #messages совпадает с порядком chat.messages
    const allMsgs = document.querySelectorAll('#messages .msg');
    if(allMsgs[msgIndex]) $el = allMsgs[msgIndex];
  }

  if(!$el){
    console.warn('[continue] не найден DOM сообщения', msgIndex,
      '| всего .msg в DOM:', document.querySelectorAll('#messages .msg').length,
      '| chat.messages:', chat.messages.length);
    return;
  }

  const bubble    = $el.querySelector('.bubble');
  const contentEl = $el.querySelector('.content');
  if(!bubble || !contentEl){
    console.warn('[continue] не найден .bubble или .content в .msg', msgIndex);
    return;
  }

  // проставим data-idx, чтобы в следующий раз найти сразу
  $el.dataset.idx = msgIndex;

  // убираем старую мету (в ней — кнопка «Продолжить»)
  const oldMeta = bubble.querySelector('.msg-meta');
  if(oldMeta) oldMeta.remove();

  // сбрасываем статус
  assistantMsg.status = 'streaming';
  assistantMsg.finish_reason = null;

  const statusEl = document.createElement('div');
  statusEl.className = 'msg-status';
  statusEl.innerHTML = '<span class="dot-pulse"></span> продолжает…';
  bubble.appendChild(statusEl);

  const myAbort = new AbortController();
  currentAbort = myAbort;
  isStreaming  = true;
  updateSendBtn();

  let acc = assistantMsg.content || '';
  let rafId = null;
  let lastRenderAt = 0;
  let saveTimer = null;

  function flush(){
    if(rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      assistantMsg.content = acc;

      const now = Date.now();
      if(contentEl && (now - lastRenderAt > 100 || assistantMsg.status !== 'streaming')){
        lastRenderAt = now;
        contentEl.innerHTML = renderMarkdownSafe(acc);
        if(typeof lazyHighlightAllIn === 'function') lazyHighlightAllIn(contentEl);
        if(typeof autoScroll !== 'undefined' && autoScroll && typeof scrollToBottomStable === 'function'){
          scrollToBottomStable();
        }
      }

      if(!saveTimer){
        saveTimer = setTimeout(() => { saveTimer = null; saveState(); }, 500);
      }
    });
  }

  try {
    const url = String(endpoint || '').replace(/\/+$/, '') + '/chat/completions';

    const headers = { 'Content-Type': 'application/json' };
    if(apiKey) headers['Authorization'] = 'Bearer ' + apiKey;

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

          if(json.usage){
            assistantMsg.usage = json.usage;
          }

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
        } catch(_) { /* ignore */ }
      }
    }

    // остаток buffer
    if(buffer.trim()){
      for(const line of buffer.split('\n')){
        const trimmed = line.trim();
        if(!trimmed || !trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if(payload === '[DONE]') continue;
        try{
          const json = JSON.parse(payload);
          if(json.usage) assistantMsg.usage = json.usage;
          const choice = json?.choices?.[0];
          if(choice?.finish_reason) assistantMsg.finish_reason = choice.finish_reason;
          const delta = choice?.delta?.content;
          if(delta) acc += delta;
        } catch(_) {}
      }
    }

    if(statusEl.parentNode) statusEl.remove();

    assistantMsg.content = acc;
    assistantMsg.status  = (assistantMsg.finish_reason === 'length') ? 'length' : 'done';
    assistantMsg.ts      = Date.now();

    if(assistantMsg.usage && typeof calcCost === 'function'){
      const addCost = calcCost(
        chat.model,
        assistantMsg.usage.prompt_tokens     || 0,
        assistantMsg.usage.completion_tokens || 0
      );
      if(addCost > 0){
        assistantMsg.cost = (assistantMsg.cost || 0) + addCost;
        if(typeof sessionSpent !== 'undefined'){
          sessionSpent += addCost;
          if(typeof renderBalanceBox === 'function') renderBalanceBox();
        }
      }
    }

    if(contentEl){
      contentEl.innerHTML = renderMarkdownSafe(acc);
      if(typeof lazyHighlightAllIn === 'function') lazyHighlightAllIn(contentEl);
    }

    if(typeof appendMsgMeta === 'function'){
      appendMsgMeta(bubble, assistantMsg);
    }

    if(typeof autoScroll !== 'undefined' && autoScroll && typeof scrollToBottomStable === 'function'){
      scrollToBottomStable();
    }
    saveState();

  } catch(e){
    if(statusEl.parentNode) statusEl.remove();

    if(e.name === 'AbortError'){
      assistantMsg.status = 'stopped';
    } else {
      assistantMsg.status = 'error';
      if(contentEl){
        contentEl.innerHTML = renderMarkdownSafe(acc || '') +
          `\n\n<p class="text-mute">⚠️ Ошибка: ${escapeHtml(e.message)}</p>`;
        if(typeof lazyHighlightAllIn === 'function') lazyHighlightAllIn(contentEl);
      }
    }

    // удаляем старую мету, чтобы appendMsgMeta не вышел по guard
    const oldMeta = bubble.querySelector('.msg-meta');
    if(oldMeta) oldMeta.remove();

    if(typeof appendMsgMeta === 'function') appendMsgMeta(bubble, assistantMsg);
    if(typeof scrollToBottomStable === 'function') scrollToBottomStable();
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

/* ────────────────────────────────────────────
   Делегирование клика по кнопке «Продолжить»
   Работает для всех сообщений, включая отрисованные ранее.
   ──────────────────────────────────────────── */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.msg-continue-btn');
  if(!btn) return;
  e.preventDefault();
  e.stopPropagation();

  const chatId   = btn.dataset.chatId;
  const msgIndex = Number(btn.dataset.msgIndex);
  if(!chatId || !Number.isFinite(msgIndex)) return;

  continueGeneration(chatId, msgIndex);
});

console.log('[10e-composer-continue] ok');