// ============================================================
// 7. ЧАТЫ (ядро, IndexedDB)
// Зависит от: 2-state.js (state, $, dirtyChatIds),
//             4-db.js (dbPutChat, dbDeleteChat, dbGetAllChats, dbSetMeta, dbGetMeta)
// ============================================================

// uid() живёт в 0-utils.js (единая реализация). Здесь не дублируем —
// повторное объявление функции в глобальной области молча перекрывает первую.
function getActiveChat(){ return state.chats.find(c => c.id === state.activeId); }

/* Хелпер: дефолтный context для старых чатов */
function withCtx(chat){
  if(!chat.context){
    chat.context = {
      mode: 'normal', depth: 6,
      trimFiles: true, dropImages: true, showUsage: true
    };
  }
  return chat;
}

// ← FIX: сохраняем активный + все «грязные», очищаем dirtyChatIds
function saveState(){
  if(state.loaded === false) return;

  const chat = getActiveChat();
  if(chat) dbPutChat(chat).catch(e => console.warn('saveState chat:', e));

  if(dirtyChatIds && dirtyChatIds.size){
    for(const id of dirtyChatIds){
      const c = state.chats.find(x => x.id === id);
      if(c && c.id !== (chat && chat.id)) dbPutChat(c).catch(e => console.warn('saveState dirty:', e));
    }
    dirtyChatIds.clear();
  }

  dbSetMeta('activeId', state.activeId || '').catch(e => console.warn('saveState meta:', e));
}

// ← НОВОЕ: массовое сохранение (импорт, replace и т.п.)
async function saveAllChats(){
  for(const c of state.chats) await dbPutChat(c);
  await dbSetMeta('activeId', state.activeId || '');
}

// ← НОВОЕ: точечное сохранение конкретного чата (для mutation-хелперов)
function saveChat(chat){
  if(!chat) return;
  if(chat.id === state.activeId){
    // для активного — пишем сразу, но не блокируем UI
    dbPutChat(chat).catch(e => console.warn('saveChat active:', e));
    dbSetMeta('activeId', state.activeId || '').catch(e => console.warn('saveChat meta:', e));
  } else {
    // для неактивного — через dirty-очередь
    dirtyChatIds.add(chat.id);
    saveState();
  }
}

function createChat(render){
  if(render === undefined) render = true;
  const chat = {
    id: uid(), title: 'Новый чат', model: DEFAULT_MODEL_ID,
    messages: [], createdAt: Date.now(), pinned: false, source: 'local',
    context: { mode: 'normal', depth: 6, trimFiles: true, dropImages: true, showUsage: true }
  };
  state.chats.unshift(chat);
  state.activeId = chat.id;
  saveState();
  if(render){ renderChatList(); renderMessages(); updateHeader(); updateContextBtn(); }
}

async function deleteChat(id){
  const removedId = id;
  // 1) Удаляем из хранилища ДО обновления UI — чтобы после reload не resurrect'илось
  try {
    await dbDeleteChat(removedId);
  } catch(e){
    console.warn('deleteChat:', e);
  }
  // 2) Чистим рабочие наборы состояния
  selectedChatIds.delete(removedId);
  if(typeof dirtyChatIds !== 'undefined' && dirtyChatIds) dirtyChatIds.delete(removedId);
  state.chats = state.chats.filter(c => c.id !== removedId);
  // 3) Если удалили активный — переключаем на первый доступный
  if(state.activeId === removedId){
    state.activeId = state.chats[0] ? state.chats[0].id : null;
    if(!state.activeId) createChat(false);
  }
  // 4) Сохраняем новый activeId в meta (delete уже завершён)
  if(typeof dbSetMeta === 'function'){
    dbSetMeta('activeId', state.activeId || '').catch(e => console.warn('deleteChat meta:', e));
  } else {
    saveState();
  }
  renderChatList(); renderMessages(); updateHeader();
  updateBulkBar();
}

/* ============================================================
   МУЛЬТИВЫБОР ЧАТОВ
   ============================================================ */
function toggleSelectMode(on){
  selectMode = (on === undefined) ? !selectMode : !!on;
  selectedChatIds.clear();
  if(selectMode){
    $chatList.classList.add('chat-select-mode');
    updateBulkBar();
  } else {
    $chatList.classList.remove('chat-select-mode');
    $('bulkBar').classList.remove('visible');
  }
  renderChatList();
}

function toggleChatSelection(id){
  if(selectedChatIds.has(id)) selectedChatIds.delete(id);
  else selectedChatIds.add(id);
  updateBulkBar();
  renderChatList();
}

function updateBulkBar(){
  const bar = $('bulkBar');
  if(!bar) return;
  // Панель показываем ВСЕГДА в режиме выбора (доступна «Отмена»),
  // даже если пока ничего не выбрано.
  if(!selectMode){
    bar.classList.remove('visible');
    return;
  }
  bar.classList.add('visible');
  const cnt = $('bulkCount');
  if(cnt) cnt.textContent = selectedChatIds.size + ' выбрано';
}

function openBulkDelete(){
  if(!selectedChatIds.size) return;
  bulkDeleteIds = new Set(selectedChatIds);
  $('bulkDeleteText').textContent =
    'Удалить ' + bulkDeleteIds.size + ' чат(ов)? Действие необратимо.';
  $('bulkDeleteModal').classList.add('show');
}

function closeBulkDelete(){
  bulkDeleteIds = null;
  $('bulkDeleteModal').classList.remove('show');
}

async function confirmBulkDelete(){
  if(!bulkDeleteIds || !bulkDeleteIds.size){ closeBulkDelete(); return; }
  const ids = Array.from(bulkDeleteIds);
  // await удаления из IndexedDB ДО обновления state/UI (иначе reload resurrect'ит)
  await Promise.all(ids.map(id => dbDeleteChat(id).catch(e => console.warn(e))));
  for(const id of ids){
    selectedChatIds.delete(id);
    if(typeof dirtyChatIds !== 'undefined' && dirtyChatIds) dirtyChatIds.delete(id);
  }
  state.chats = state.chats.filter(c => !bulkDeleteIds.has(c.id));
  if(!state.chats.find(c => c.id === state.activeId)){
    state.activeId = state.chats[0] ? state.chats[0].id : null;
    if(!state.activeId) createChat(false);
  }
  autoScroll = true;                 // ← FIX: чтобы новый чат был внизу
  saveState();
  renderChatList(); renderMessages(); updateHeader();
  closeBulkDelete();
  toggleSelectMode(false);
}

function switchChat(id){
  // Если идёт стриминг — сначала останавливаем, потом переключаем
  if(isStreaming && typeof stopStreaming === 'function'){
    stopStreaming();
  }
  if(selectMode) toggleSelectMode(false);

  const target = state.chats.find(c => c.id === id);
  if(!target) return;   // защита от неизвестного id

  state.activeId = id;
  autoScroll = true;
  saveState();
  renderChatList();
  renderMessages();
  updateHeader();
  updateContextBtn();
  if(window.innerWidth <= 700){
    $sidebar.classList.add('hidden');
    document.body.classList.remove('sidebar-open');
  }
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      $messages.scrollTop = $messages.scrollHeight;
      autoScroll = true;
      updateScrollBtn();
    });
  });
}

function updateChatTitle(id, source){
  const chat = state.chats.find(c => c.id === id);
  if(!chat) return;
  // Обновляем только если: (а) это ещё дефолтный заголовок
  // ИЛИ (б) source явно передан и чат активен (переименование по новому сообщению)
  if(chat.title !== 'Новый чат' && !source) return;

  const t = (source || 'Чат').replace(/\s+/g,' ').trim();
  const newTitle = t.slice(0, 40) + (t.length > 40 ? '…' : '');
  if(chat.title === newTitle) return;   // нечего сохранять

  chat.title = newTitle;
  saveChat(chat);
  renderChatList();
}


// ← loadState из IndexedDB, async
async function loadState(){
  try {
    const chats = await dbGetAllChats();
    state.chats = chats
      .filter(c => c && typeof c.id === 'string' && Array.isArray(c.messages))
      .map(c => withCtx(c))
      .sort((a,b) => (b.createdAt||0) - (a.createdAt||0));

    const activeId = await dbGetMeta('activeId', '');
    if(activeId && state.chats.some(c => c.id === activeId)){
      state.activeId = activeId;
    }
  } catch(e){ console.warn('loadState:', e); }

  if(!state.chats.length) createChat(false);
  if(!state.activeId || !state.chats.find(c => c.id === state.activeId)){
    state.activeId = state.chats[0].id;
  }
  state.loaded = true;               // ← FIX: signal init complete
}

// ============================================================
// 17. УДАЛЕНИЕ (модалка)
// ============================================================
function askDelete(id, title){
  deleteTargetId = id;
  $('deleteText').textContent = 'Удалить «' + title + '»? Действие необратимо.';
  $('deleteModal').classList.add('show');
}
function closeDelete(){
  deleteTargetId = null;
  $('deleteModal').classList.remove('show');
}

// Алиас для совместимости (старый код вызывал db.saveChat)
window.db = window.db || {};
window.db.saveChat = window.db.saveChat || saveChat;
