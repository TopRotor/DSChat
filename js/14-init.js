// ============================================================
// 14. INIT
// ============================================================

// Сохраняем неизвестные модели у импортированных чатов до явного выбора.
function init(){
  if(typeof initTheme === 'function') initTheme();

  scrollBtnEl = $('scrollDownBtn');

  (async () => {
    try {
      if(typeof requestPersistent === 'function') await requestPersistent();

      try { if(typeof migrateFromLocalStorage === 'function') await migrateFromLocalStorage(); } catch(_) {}

      try { await loadApiKey(); }
      catch { toast('Не удалось прочитать настройки подключения.','warn'); }
      registerFreeModels(CONFIG.freeCatalog);
      registerOllamaModels(CONFIG.ollamaKnown);
      await loadState();
      if(typeof renderChatList === 'function') renderChatList();
      if(typeof renderMessages === 'function') renderMessages();
      if(typeof updateHeader === 'function') updateHeader();
      if(typeof updateSendBtn === 'function') updateSendBtn();
      if(typeof updateContextBtn === 'function') updateContextBtn();

      if(typeof renderBalanceBox === 'function') renderBalanceBox();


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
  bindBalance();
  window.matchMedia('(max-width: 380px)').addEventListener('change',()=>refreshControls());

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
    localStorage.removeItem('cs.local');
    createChat();
    if(window.innerWidth <= 700) applySidebarState(false);
  };

 const settingsBtn = $('settingsBtn');
if(settingsBtn && typeof openSettings === 'function') settingsBtn.onclick = openSettings;


  if($themeBtn && typeof toggleTheme === 'function') $themeBtn.onclick = toggleTheme;
  if($stopBtn) $stopBtn.onclick = stopStreaming;

  const ctxBtn = document.getElementById('contextBtn');
  if(ctxBtn) ctxBtn.onclick = (typeof openContext === 'function') ? openContext : null;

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
          'Удалить все чаты, проекты и общие записи? Ключи и настройки останутся.\n\n' +
          'ОК — очистить\n' +
          'Отмена — закрыть'
        );
        if(confirmClear){
          if(isStreaming) stopStreaming();
          await dbWriteWorkspace([],[],null,true);
          chatDrafts.clear(); composerId=null;
          if(selectMode) toggleSelectMode(false);
          state.projects = [];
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

  $modelSelect.onchange=()=>selectChatModel($modelSelect.value);
  $('effortSelect').onchange=()=>{
    getActiveChat().effort=$('effortSelect').value;
    saveState(); refreshControls();
  };
  $('startFile').onclick=()=>$('fileInput').click();
  $('startPhoto').onclick=()=>$('photoInput').click();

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
      e.preventDefault();
      const files = imageItems.map(it => it.getAsFile()).filter(Boolean);
      if(files.length && typeof handleFiles === 'function') handleFiles(files);
    }
  });

  if($sendBtn) $sendBtn.onclick = send;

  const attachBtn = $('attachBtn');
  if(attachBtn) attachBtn.onclick = function(){ const fi = $('fileInput'); if(fi) fi.click(); };

  for(const fileInput of [$('fileInput'),$('photoInput')]) fileInput.onchange = function(e){
    if(e.target.files.length && typeof handleFiles === 'function') handleFiles(e.target.files);
    e.target.value = '';
  };

  document.addEventListener('dragover', function(e){ e.preventDefault(); });
  document.addEventListener('drop', function(e){
    e.preventDefault();
    if(e.dataTransfer.files.length && typeof handleFiles === 'function') handleFiles(e.dataTransfer.files);
  });

  bindSettings();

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
    if(window.innerWidth<=700 && !document.body.classList.contains('sidebar-open')) $sidebar.classList.add('hidden');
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
