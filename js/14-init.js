// ============================================================
// 14. INIT
// ============================================================

// Миграция моделей: если модель чата неизвестна — сброс на дефолтную.
// Известные модели (в т.ч. с :latest или префиксом провайдера) НЕ трогаем.
async function migrateModels(){
  if(typeof state === 'undefined' || !Array.isArray(state.chats)) return;
  const def = (typeof findModel === 'function') ? findModel(DEFAULT_MODEL_ID) : null;
  const defProvider = (def && def.provider) || 'deepseek';
  let changed = 0;
  for(const c of state.chats){
    if(!c) continue;
    const known = (typeof findModel === 'function') ? findModel(c.model) : null;
    if(!known){
      c.model = DEFAULT_MODEL_ID;
      c.provider = defProvider;
      if(typeof dbPutChat === 'function'){
        try { await dbPutChat(c); } catch(e){ console.warn('[migrateModels] dbPutChat err', e); }
      }
      changed++;
    }
  }
  if(changed){
    console.log('[migrateModels] сброшено на', DEFAULT_MODEL_ID + ':', changed, 'чат(ов)');
    if(typeof saveState === 'function'){ try { saveState(); } catch(_){} }
  }
}

function init(){
  if(typeof initTheme === 'function') initTheme();

  scrollBtnEl = $('scrollDownBtn');

  (async () => {
    try {
      if(typeof requestPersistent === 'function') await requestPersistent();

            try { if(typeof migrateFromLocalStorage === 'function') await migrateFromLocalStorage(); } catch(_) {}

      await loadState();
      try { await migrateModels(); } catch(e){ console.warn('[migrateModels] skipped:', e && e.message || e); }
      await loadApiKey();

      const active = (typeof getActiveChat === 'function')
        ? getActiveChat()
        : state.chats.find(c => c.id === state.activeId);
      if(typeof initModels === 'function') initModels(active ? active.model : null);

      if(typeof renderChatList === 'function') renderChatList();
      if(typeof renderMessages === 'function') renderMessages();
      if(typeof updateHeader === 'function') updateHeader();
      if(typeof updateSendBtn === 'function') updateSendBtn();
      if(typeof updateContextBtn === 'function') updateContextBtn();

      if(typeof renderBalanceBox === 'function') renderBalanceBox();
      if(CONFIG.apiKey && typeof refreshBalance === 'function') refreshBalance();

      initHandlers();
    } catch(e){
      console.error('init:', e);
      try { initHandlers(); } catch(_) {}
    }
  })();
}

function applySidebarState(open){
  if(!$sidebar) return;
  if(window.innerWidth > 700){
    $sidebar.classList.remove('hidden');
    document.body.classList.remove('sidebar-open');
    document.body.classList.remove('sidebar-collapsed');
    return;
  }
  if(open){
    $sidebar.classList.remove('hidden');
    document.body.classList.add('sidebar-open');
  } else {
    $sidebar.classList.add('hidden');
    document.body.classList.remove('sidebar-open');
  }
}

function initHandlers(){
  const bb = document.getElementById('balanceBox');
  if(bb && typeof refreshBalance === 'function'){
    bb.onclick = () => {
      if(typeof lastBalanceRefresh !== 'undefined') lastBalanceRefresh = 0;
      refreshBalance();
    };
  }

  if(scrollBtnEl){
    scrollBtnEl.onclick = function(){
      if(typeof autoScroll !== 'undefined') autoScroll = true;
      if($messages){
        $messages.scrollTop = $messages.scrollHeight;
      }
      if(typeof updateScrollBtn === 'function') updateScrollBtn();
    };
  }

  const toggleSide = $('toggleSidebar');
  if(toggleSide) toggleSide.onclick = function(){
    if(window.innerWidth > 700){
      document.body.classList.toggle('sidebar-collapsed');
      return;
    }
    const isHidden = $sidebar.classList.contains('hidden');
    applySidebarState(isHidden);
  };

  const newChatBtn = $('newChat');
  if(newChatBtn) newChatBtn.onclick = function(){
    if(!isStreaming && typeof createChat === 'function') createChat();
    if(window.innerWidth <= 700) applySidebarState(false);
  };

 const settingsBtn = $('settingsBtn');
if(settingsBtn && typeof openSettings === 'function') settingsBtn.onclick = openSettings;


  if($themeBtn && typeof toggleTheme === 'function') $themeBtn.onclick = toggleTheme;
  if($stopBtn) $stopBtn.onclick = stopStreaming;

  const ctxBtn = document.getElementById('contextBtn');
  if(ctxBtn) ctxBtn.onclick = (typeof openContext === 'function') ? openContext : null;

  const ctxModeSel = document.getElementById('ctxMode');
  if(ctxModeSel){
    ctxModeSel.onchange = () => {
      const custom = ctxModeSel.value === 'custom';
      const customBlock = document.getElementById('ctxCustom');
      if(customBlock) customBlock.style.display = custom ? 'block' : 'none';
      const chat = (typeof getActiveChat === 'function')
        ? getActiveChat()
        : state.chats.find(c => c.id === state.activeId);
      if(chat && typeof updateCtxStats === 'function'){
        const oldCtx = chat.context || {};
        const savedMode = oldCtx.mode;
        chat.context = Object.assign({}, oldCtx, { mode: ctxModeSel.value });
        updateCtxStats(chat);
        chat.context.mode = savedMode;
      }
    };
  }

  if(typeof updateStorageStatus === 'function') updateStorageStatus();

  const storageBtn = document.getElementById('storageBtn');
  if(storageBtn){
    storageBtn.onclick = async () => {
      if(typeof closeSbMenu === 'function') closeSbMenu();
      try {
        const chats = (typeof dbGetAllChats === 'function') ? await dbGetAllChats() : (state.chats || []);
        const totalMsgs = chats.reduce((s,c) => s + (c.messages?.length || 0), 0);
        const confirmClear = confirm(
          '💾 Хранилище (IndexedDB)\n\n' +
          'Чатов: ' + chats.length + '\n' +
          'Сообщений: ' + totalMsgs + '\n\n' +
          'Очистить ВСЁ хранилище? (необратимо)\n\n' +
          'ОК — очистить\n' +
          'Отмена — закрыть'
        );
        if(confirmClear){
          if(typeof dbClearChats === 'function') await dbClearChats();
          state.chats = [];
          state.activeId = null;
          if(typeof createChat === 'function') createChat(false);
          saveState();
          if(typeof renderChatList === 'function') renderChatList();
          if(typeof renderMessages === 'function') renderMessages();
          if(typeof updateHeader === 'function') updateHeader();
          if(typeof updateContextBtn === 'function') updateContextBtn();
          if(typeof updateStorageStatus === 'function') updateStorageStatus();
          alert('✅ Хранилище очищено');
        }
      } catch(err){
        console.error('clear storage:', err);
        alert('Ошибка: ' + err.message);
      }
    };
  }

  const exportBtn = $('exportBtn');
  if(exportBtn) exportBtn.onclick = () => { if(typeof closeSbMenu === 'function') closeSbMenu(); if(typeof exportChats === 'function') exportChats(); };

  const importBtn = $('importBtn');
  if(importBtn) importBtn.onclick = function(){ if(typeof closeSbMenu === 'function') closeSbMenu(); $('importFile').click(); };

  const importFile = $('importFile');
  if(importFile) importFile.onchange = function(e){
    if(e.target.files[0] && typeof importChats === 'function'){
      importChats(e.target.files[0]);
    }
    e.target.value = '';
  };

  const dsBtn = document.getElementById('importDeepSeekBtn');
  const dsFile = document.getElementById('importDeepSeekFile');
  if(dsBtn && dsFile){
    dsBtn.onclick = () => { if(typeof closeSbMenu === 'function') closeSbMenu(); dsFile.click(); };
    dsFile.onchange = async (e) => {
      const f = e.target.files[0];
      if(!f) return;
      const name = f.name.toLowerCase();
      if(name.endsWith('.zip') && typeof importDeepSeekZip === 'function') await importDeepSeekZip(f);
      else if(name.endsWith('.json') && typeof importDeepSeekSingleJson === 'function') await importDeepSeekSingleJson(f);
      else alert('Поддерживаются .zip и .json');
      e.target.value = '';
    };
  }

  if($modelSelect) $modelSelect.onchange = function(){
    const chat = (typeof getActiveChat === 'function')
      ? getActiveChat()
      : state.chats.find(c => c.id === state.activeId);
    if(chat){ chat.model = $modelSelect.value; saveState(); }
  };

  if($inp) $inp.addEventListener('input', function(){
    $inp.style.height = 'auto';
    $inp.style.height = Math.min($inp.scrollHeight, 160) + 'px';
    if(typeof updateSendBtn === 'function') updateSendBtn();
  });

  if($inp) $inp.addEventListener('keydown', function(e){
    if(typeof isTouchDevice !== 'undefined' && isTouchDevice) return;
    if(e.key === 'Enter' && !e.shiftKey && !e.isComposing){
      e.preventDefault();
      if($sendBtn && !$sendBtn.disabled && typeof send === 'function') send();
    }
  });

  if($inp) $inp.addEventListener('paste', function(e){
    const items = Array.from(e.clipboardData?.items || []);
    const imageItems = items.filter(it => it.type.startsWith('image/'));
    if(imageItems.length){
      const files = imageItems.map(it => it.getAsFile()).filter(Boolean);
      if(files.length && typeof handleFiles === 'function') handleFiles(files);
    }
  });

  if($sendBtn) $sendBtn.onclick = send;

  const attachBtn = $('attachBtn');
  if(attachBtn) attachBtn.onclick = function(){ const fi = $('fileInput'); if(fi) fi.click(); };

  const fileInput = $('fileInput');
  if(fileInput) fileInput.onchange = function(e){
    if(e.target.files.length && typeof handleFiles === 'function') handleFiles(e.target.files);
    e.target.value = '';
  };

  document.addEventListener('dragover', function(e){ e.preventDefault(); });
  document.addEventListener('drop', function(e){
    e.preventDefault();
    if(e.dataTransfer.files.length && typeof handleFiles === 'function') handleFiles(e.dataTransfer.files);
  });

  const cfgPreset = $('cfgPreset');
  if(cfgPreset) cfgPreset.onchange = async function(){
    const p = PRESETS[cfgPreset.value];
    if(!p) return;
    const cfgUrl = $('cfgUrl'); if(cfgUrl) cfgUrl.value = p.url;
    const cfgModels = $('cfgModels');

    // Ключ: скрыть/показать строку с полем API-ключа
    const keyEl = $('cfgKey');
    const keyLabel = document.querySelector('label[for="cfgKey"]');
    const needsKey = (p.needsKey !== false);
    if(keyEl){
      keyEl.style.display = needsKey ? '' : 'none';
      if(!needsKey) keyEl.value = '';
    }
    if(keyLabel) keyLabel.style.display = needsKey ? '' : 'none';

    // Модели: динамика через fetchModels для dynamicModels-пресетов
    if(cfgModels && p.dynamicModels){
      if(typeof fetchModels === 'function'){
        cfgModels.value = 'Загрузка моделей…';
        cfgModels.disabled = true;
        const list = await fetchModels(p.url, '');
        cfgModels.disabled = false;
        if(list && list.length){
          cfgModels.value = list.map(m => m.id).join(', ');
        } else {
          cfgModels.value = '';
          if(typeof toast === 'function') toast('Не удалось получить список моделей (проверьте, запущен ли Ollama)', 'error');
          else alert('Не удалось получить список моделей (проверьте, запущен ли Ollama)');
        }
      }
    } else if(cfgModels){
      cfgModels.disabled = false;
      cfgModels.value = (p.models || []).join(', ');
    }
  };

  ['settingsModal','deleteModal','previewModal','imgModal','contextModal'].forEach(function(id){
    const el = $(id);
    if(!el) return;
    el.addEventListener('click', function(e){
      if(e.target.id === id){
        if(id === 'previewModal' && typeof closePreview === 'function') closePreview();
        else if(id === 'deleteModal' && typeof closeDelete === 'function') closeDelete();
        else if(id === 'imgModal' && typeof closeImg === 'function') closeImg();
        else if(id === 'contextModal' && typeof closeContext === 'function') closeContext();
        else if(typeof closeSettings === 'function') closeSettings();
      }
    });
  });

  const confirmDelete = $('confirmDelete');
  if(confirmDelete) confirmDelete.onclick = function(){
    if(typeof deleteTargetId !== 'undefined' && deleteTargetId && typeof deleteChat === 'function') deleteChat(deleteTargetId);
    if(typeof closeDelete === 'function') closeDelete();
  };

    const allowJs = $('allowJs');
  if(allowJs) allowJs.onchange = function(){
    const frame = $('previewFrame');
    if(frame) frame.setAttribute('sandbox', allowJs.checked ? 'allow-scripts' : '');
    if(typeof reloadPreview === 'function') reloadPreview();
  };

  const reloadPreviewBtn = $('reloadPreview');
  if(reloadPreviewBtn) reloadPreviewBtn.onclick = function(){
    if(typeof reloadPreview === 'function') reloadPreview();
  };


  const selectModeBtn = $('selectModeBtn');
  if(selectModeBtn) selectModeBtn.onclick = () => {
    if(typeof closeSbMenu === 'function') closeSbMenu();
    if(typeof toggleSelectMode === 'function' && typeof selectMode !== 'undefined') toggleSelectMode(!selectMode);
  };

  const bulkCancel = $('bulkCancel');
  if(bulkCancel) bulkCancel.onclick = () => { if(typeof toggleSelectMode === 'function') toggleSelectMode(false); };

  const bulkDelete = $('bulkDelete');
  if(bulkDelete) bulkDelete.onclick = () => { if(typeof openBulkDelete === 'function') openBulkDelete(); };

  const confirmBulkDeleteBtn = $('confirmBulkDelete');
  if(confirmBulkDeleteBtn) confirmBulkDeleteBtn.onclick = () => { if(typeof confirmBulkDelete === 'function') confirmBulkDelete(); };

  const bulkExportBtn = $('bulkExport');
  if(bulkExportBtn) bulkExportBtn.onclick = () => { if(typeof exportSelectedChats === 'function') exportSelectedChats(); };

  const moreBtn = $('moreBtn');
  if(moreBtn) moreBtn.onclick = (e) => {
    e.stopPropagation();
    if(typeof toggleSbMenu === 'function') toggleSbMenu();
  };

  document.addEventListener('click', function(e){
    const menu = document.getElementById('sbMenu');
    if(!menu || !menu.classList.contains('visible')) return;
    if(menu.contains(e.target)) return;
    if(moreBtn && moreBtn.contains(e.target)) return;
    if(typeof closeSbMenu === 'function') closeSbMenu();
  });

  window.addEventListener('resize', function(){
    if(window.innerWidth > 700){
      document.body.classList.remove('sidebar-open');
      if($sidebar) $sidebar.classList.remove('hidden');
    }
  });

    if(typeof applySidebarState === 'function') applySidebarState(window.innerWidth > 700);

  // Мобильный UI (15-mobile.js) — включаем после базовой инициализации
  if(typeof setupMobileUI === 'function') setupMobileUI();
}

// ── запуск ──
document.addEventListener('DOMContentLoaded', init);
