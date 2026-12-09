// ============================================================
// 11. МОДАЛКИ (настройки / изображение / превью / контекст) + МЕНЮ «⋯»
// ============================================================

/* ============================================================
   МЕНЮ «⋯» В ФУТЕРЕ САЙДБАРА
   ============================================================ */
function toggleSbMenu(force){
  const menu = document.getElementById('sbMenu');
  const btn = document.getElementById('moreBtn');
  if(!menu || !btn) return;
  const willOpen = (force === undefined) ? !menu.classList.contains('visible') : !!force;
  if(willOpen){
    menu.classList.add('visible');
    btn.classList.add('active');
  } else {
    menu.classList.remove('visible');
    btn.classList.remove('active');
  }
}

function closeSbMenu(){
  toggleSbMenu(false);
}

// ============================================================
// НАСТРОЙКИ
// ============================================================
function openSettings(){
  const urlEl   = $('cfgUrl');
  const keyEl   = $('cfgKey');
  const modEl   = $('cfgModels');
  const priceEl = $('cfgPrices');
  const presetEl= $('cfgPreset');
  const modal   = $('settingsModal');
  if(!modal) return;

  // Активный пресет: сначала CONFIG.provider, потом fallback по URL текущего чата
  const _activeChat = (typeof getActiveChat === 'function') ? getActiveChat() : null;
  const _curUrl = (typeof getEndpoint === 'function') ? (getEndpoint(_activeChat) || '') : '';

  let presetKey = '';
  if(typeof getActiveProvider === 'function'){
    const ap = getActiveProvider();
    if(PRESETS[ap]) presetKey = ap;
  }
  if(!presetKey && _curUrl){
    for(const [k, p] of Object.entries(PRESETS)){
      if(p.url && _curUrl.startsWith(p.url)){ presetKey = k; break; }
    }
  }

  // Заполняем поля из пресета (или из CONFIG, если пресет не определён)
  if(presetEl) presetEl.value = presetKey;

  const p = PRESETS[presetKey];
  if(urlEl) urlEl.value = p ? p.url : _curUrl;
  if(keyEl){
   keyEl.value = presetKey ? (CONFIG['apiKey_' + presetKey] || CONFIG.apiKey || '') : (CONFIG.apiKey || '');

    keyEl.style.display = (p && p.needsKey === false) ? 'none' : '';
  }
  const keyLabel = document.querySelector('label[for="cfgKey"]');
  if(keyLabel) keyLabel.style.display = (p && p.needsKey === false) ? 'none' : '';

  // Витрина cfgModels — только для выбранного пресета
  if(modEl){
    if(p && !p.dynamicModels){
      modEl.value = (p.models || []).join(', ');
    } else if(p && p.dynamicModels){
      modEl.value = 'Загрузка моделей…';
      (async () => {
        modEl.disabled = true;
        try {
          const list = await fetchModels(p.url, '');
          modEl.value = list.length ? list.map(m => m.id).join(', ') : '(не удалось получить)';
        } catch(_){
          modEl.value = '(не удалось получить)';
        }
        modEl.disabled = false;
      })();
    } else {
      modEl.value = '';
    }
  }

  // Цены
  const priceParts = [];
  if(CONFIG.prices){
    for(const [model, pr] of Object.entries(CONFIG.prices)){
      if(pr && (pr.in != null || pr.out != null || pr.prompt != null || pr.completion != null)){
        const pin  = (pr.in  != null ? pr.in  : (pr.prompt     || 0));
        const pout = (pr.out != null ? pr.out : (pr.completion || 0));
        priceParts.push(model + ':' + pin + ':' + pout);
      }
    }
  }
  if(priceEl) priceEl.value = priceParts.join(', ');

  modal.classList.add('show');

  if(typeof renderBalanceBox === 'function') renderBalanceBox();
  if(typeof renderStats      === 'function') renderStats();
  if(CONFIG.apiKey && typeof refreshBalance === 'function') refreshBalance();
}

function closeSettings(){
  const modal = $('settingsModal');
  if(modal) modal.classList.remove('show');
}

async function saveSettings(){
  const presetKey = cfgPreset ? cfgPreset.value : '';
  const url       = cfgUrl ? cfgUrl.value.trim() : '';
  const key       = cfgKey ? cfgKey.value.trim() : '';

  // 1. Сохраняем ключ/URL для выбранного пресета
  if(presetKey){
    await saveApiKey(key, url, presetKey);
  } else {
    if(key) CONFIG.apiKey = key;
    if(url) CONFIG.baseUrl_deepseek = url;
    // Без пресета ключ/URL раньше жили только в памяти и терялись при F5
    if(typeof dbSetMeta === 'function'){
      try{
        if(url) await dbSetMeta('baseUrl_deepseek', url);
        if(key) await dbSetMeta('apiKey_deepseek', key);
      }catch(_){}
    }
  }

  // 2. Витрина cfgModels — не трогаем пользовательский ввод, но обновляем
  //    если пресет выбран и у него фиксированный список моделей
  if(cfgModels && presetKey && PRESETS[presetKey]){
    const p = PRESETS[presetKey];
    if(!p.dynamicModels){
      cfgModels.value = (p.models || []).join(', ');
    }
    // для dynamicModels оставляем то, что уже загружено в openSettings
  }

  // 2.5 Цены моделей: формат "model:in:out, model2:in:out".
  //     Раньше поле cfgPrices не читалось и не сохранялось вовсе,
  //     а getPriceFor искал ключи prompt/completion — стоимость всегда была 0.
  const priceEl = $('cfgPrices');
  if(priceEl && typeof parsePricesText === 'function'){
    const parsed = parsePricesText(priceEl.value);
    if(Object.keys(parsed).length){
      CONFIG.prices = Object.assign({}, CONFIG.prices, parsed);
      if(typeof saveConfig === 'function') saveConfig(CONFIG);
    }
  }

  // 3. Перерисовываем выпадашку в композере.
  //    Передаём null → initModels сам возьмёт первую модель активного провайдера,
  //    а не старую chat.model (иначе после смены пресета останется чужой model).
  if(typeof initModels === 'function'){
    initModels(null);
  }

  // 4. Если модель текущего чата больше не входит в активный провайдер —
  //    переключаем чат на первую доступную модель
  const _chat = (typeof getActiveChat === 'function') ? getActiveChat() : null;
  if(_chat && typeof getAvailableModels === 'function'){
    const avail = getAvailableModels(_chat);
    const stillOk = avail.some(m =>
      (typeof normalizeModelId === 'function')
        ? normalizeModelId(m.id) === normalizeModelId(_chat.model)
        : m.id === _chat.model
    );
    if(!stillOk && avail.length){
      _chat.model = avail[0].id;
      if(typeof saveState === 'function') saveState();
      const ms = $('modelSelect');
      if(ms) ms.value = avail[0].id;
    }
  }

  closeSettings();
}


// ============================================================
// МОДАЛКА ИЗОБРАЖЕНИЯ
// ============================================================
function openImg(src){
  const pic   = $('imgModalPic');
  const modal = $('imgModal');
  if(!pic || !modal) return;
  pic.src = src;
  modal.classList.add('show');
}

function closeImg(){
  const pic   = $('imgModalPic');
  const modal = $('imgModal');
  if(modal) modal.classList.remove('show');
  if(pic)   pic.src = '';
}

// ============================================================
// ПРЕВЬЮ HTML
// ============================================================
function openPreview(name, html){
  const nameEl = $('previewName');
  if(nameEl) nameEl.textContent = name;

  const allowJs = $('allowJs');
  if(allowJs) allowJs.checked = false;

  const frame = $('previewFrame');
  if(!frame) return;
  frame.setAttribute('sandbox', '');
  frame.srcdoc = html;

  const modal = $('previewModal');
  if(modal) modal.classList.add('show');
}

function closePreview(){
  const modal = $('previewModal');
  if(modal) modal.classList.remove('show');
  const frame = $('previewFrame');
  if(frame) frame.srcdoc = '';
}

function reloadPreview(){
  const frame = $('previewFrame');
  if(!frame) return;
  const html = frame.srcdoc;
  frame.srcdoc = '';
  setTimeout(() => { frame.srcdoc = html; }, 50);
}

/* Инициализация переключателя JS в превью — один раз */
function initPreviewJsToggle(){
  const cb = $('allowJs');
  const frame = $('previewFrame');
  if(!cb || !frame) return;
  if(cb._bound) return;
  cb._bound = true;

  cb.addEventListener('change', () => {
    if(cb.checked){
      frame.setAttribute('sandbox', 'allow-scripts');
    } else {
      frame.setAttribute('sandbox', '');
    }
    reloadPreview();
  });
}

// ============================================================
// КОНТЕКСТ
// ============================================================

/* Делегированный обработчик — навешивается ОДИН раз */
let _ctxLiveBound = false;
function bindCtxLive(){
  if(_ctxLiveBound) return;
  const modal = $('contextModal');
  if(!modal) return;
  _ctxLiveBound = true;

  const live = () => {
    const chatNow = (typeof getActiveChat === 'function')
      ? getActiveChat()
      : (typeof state !== 'undefined' ? state.chats.find(x => x.id === state.activeId) : null);
    if(!chatNow) return;

    // показать/скрыть custom-блок
    const customBlock = $('ctxCustom');
    const modeVal = $('ctxMode')?.value || 'normal';
    if(customBlock){
      customBlock.style.display = (modeVal === 'custom') ? 'block' : 'none';
    }

    // черновик — не трогаем state
    const draftCtx = {
      mode:      modeVal,
      depth:     parseInt($('ctxDepth')?.value, 10) || 10,
      trimFiles: !!$('ctxTrimFiles')?.checked,
      dropImages:!!$('ctxDropImages')?.checked,
      showUsage: !!$('ctxShowUsage')?.checked
    };
    const draft = Object.assign({}, chatNow, { context: draftCtx });

    if(typeof updateCtxStats    === 'function') updateCtxStats(draft);
    if(typeof updateCtxEstimate === 'function') updateCtxEstimate(draft);
  };

  modal.addEventListener('change', live);
  modal.addEventListener('input',  live);
}

function openContext(){
  const chat = (typeof getActiveChat === 'function')
    ? getActiveChat()
    : (typeof state !== 'undefined' ? state.chats.find(c => c.id === state.activeId) : null);
  if(!chat) return;

  const c = chat.context || {};

  const modeEl  = $('ctxMode');
  const depthEl = $('ctxDepth');
  if(modeEl)  modeEl.value  = c.mode  || 'normal';
  if(depthEl) depthEl.value = c.depth || 10;

  const trimEl   = $('ctxTrimFiles');
  const dropEl   = $('ctxDropImages');
  const usageEl  = $('ctxShowUsage');
  if(trimEl)  trimEl.checked  = !!c.trimFiles;
  if(dropEl)  dropEl.checked  = !!c.dropImages;
  if(usageEl) usageEl.checked = !!c.showUsage;

  const customBlock = $('ctxCustom');
  if(customBlock) customBlock.style.display = (c.mode === 'custom') ? 'block' : 'none';

  if(typeof updateCtxStats    === 'function') updateCtxStats(chat);
  if(typeof updateCtxEstimate === 'function') updateCtxEstimate(chat);

  const modal = $('contextModal');
  if(modal) modal.classList.add('show');

  // Обработчики — один раз на всю жизнь
  bindCtxLive();
}

function closeContext(){
  const modal = $('contextModal');
  if(modal) modal.classList.remove('show');
}

/* ============================================================
   СТАТИСТИКА КОНТЕКСТА — под текущий HTML:
     <b id="ctxStats">—</b>
     <b id="ctxEstimate">—</b>
   ============================================================ */

function updateCtxStats(chat){
  const el = document.getElementById('ctxStats');
  if(!el || !chat) return;

  const ctxMsgs = (typeof buildContextMessages === 'function')
    ? buildContextMessages(chat)
    : [];

  el.textContent = `${ctxMsgs.length} из ${chat.messages.length}`;
}

function updateCtxEstimate(chat){
  const el = document.getElementById('ctxEstimate');
  if(!el || !chat) return;

  const ctxMsgs = (typeof buildContextMessages === 'function')
    ? buildContextMessages(chat)
    : [];

  if(!ctxMsgs.length){
    el.textContent = 'ничего (пусто)';
    return;
  }

  let chars = 0;
  ctxMsgs.forEach(m => {
    chars += (m.content || '').length;
    if(m.files) m.files.forEach(f => { if(f.text) chars += f.text.length; });
  });
  const tokens = Math.round(chars / 4);

  // ⚠️ БЕЗ "📤 Будет отправлено:" — этот префикс уже в HTML
  el.textContent = `${ctxMsgs.length} сообщ. · ~${tokens.toLocaleString('ru-RU')} токенов · ${chars.toLocaleString('ru-RU')} символов`;
}

// ============================================================
// СОХРАНЕНИЕ КОНТЕКСТА
// ============================================================
function saveContext(){
  const chat = (typeof getActiveChat === 'function')
    ? getActiveChat()
    : (typeof state !== 'undefined' ? state.chats.find(c => c.id === state.activeId) : null);

  if(!chat){ closeContext(); return; }

  const mode      = $('ctxMode')?.value || 'normal';
  const depth     = parseInt($('ctxDepth')?.value, 10) || 10;
  const trimFiles = !!$('ctxTrimFiles')?.checked;
  const dropImages= !!$('ctxDropImages')?.checked;
  const showUsage = !!$('ctxShowUsage')?.checked;

  chat.context = {
    mode,
    depth,
    trimFiles,
    dropImages,
    showUsage
  };

  if(typeof saveState        === 'function') saveState();
  if(typeof updateContextBtn === 'function') updateContextBtn();
  if(typeof updateHeader     === 'function') updateHeader();

  closeContext();
}

// ============================================================
// ИНИЦИАЛИЗАЦИЯ (вызывается из 14-init.js)
// ============================================================
function initModals(){
  // #allowJs — один раз
  initPreviewJsToggle();

  // Делегирование для контекста — один раз
  bindCtxLive();
}
