// ============================================================
// 13b. ИМПОРТ DEEPSEEK (ZIP / JSON)
// Зависит от: 2-state.js, 4-db.js, 7-chats-core.js
// ============================================================

function convertDeepSeekSession(session){
  const msgs = [];
  (session.messages || []).forEach(m => {
    if(m.status === 'INCOMPLETE') return;
    const role = (m.role || '').toLowerCase();
    if(role !== 'user' && role !== 'assistant') return;
    let text = '';
    (m.fragments || []).forEach(f => {
      if(f.type === 'REQUEST' || f.type === 'RESPONSE'){
        text += (f.content || '');
      }
    });
    if(!text.trim()) return;
    msgs.push({
      role: role, content: text, files: [], fileContents: [],
      status: 'done',
      timestamp: m.inserted_at ? Date.parse(m.inserted_at) : undefined
    });
  });
  if(!msgs.length) return null;
  return {
    id: 'ds-' + (session.id || uid()),
        title: session.title || 'DeepSeek чат',
    model: DEFAULT_MODEL_ID,
    messages: msgs,
    createdAt: session.inserted_at ? Date.parse(session.inserted_at) : Date.now(),
    pinned: !!session.pinned,
    source: 'deepseek',
    context: { mode:'normal', depth:6, trimFiles:true, dropImages:true, showUsage:true }
  };
}

async function importDeepSeekZip(file){
  if(!window.JSZip){
    alert('JSZip не загружен. Проверьте интернет.');
    return;
  }
  try {
    const zip = await JSZip.loadAsync(file);
    const chatFiles = [];
    const indexFile = zip.file('chat_session_index.json');

    let indexMap = {};
    if(indexFile){
      try {
        const idxText = await indexFile.async('text');
        const idxArr = JSON.parse(idxText);
        if(Array.isArray(idxArr)){
          idxArr.forEach(item => { if(item && item.id) indexMap[item.id] = item; });
        }
      } catch(e){ console.warn('index:', e); }
    }

    for(const path of Object.keys(zip.files)){
      if(!path.endsWith('.json')) continue;
      const base = path.split('/').pop();
      if(base === 'manifest.json' || base === 'user.json' ||
         base === 'chat_session_index.json') continue;
      chatFiles.push(path);
    }

    if(!chatFiles.length){
      alert('В ZIP не найдено чатов.\n\nУбедитесь, что это экспорт из chat.deepseek.com.');
      return;
    }

    console.log('Файлов чатов в архиве:', chatFiles.length);

    const limit = prompt(
      'Найдено чатов в архиве: ' + chatFiles.length + '\n\n' +
      'Сколько импортировать? (число или "все")',
      '10'
    );
    if(!limit) return;
    const maxCount = limit.toLowerCase() === 'все'
      ? chatFiles.length
      : Math.min(parseInt(limit, 10) || 10, chatFiles.length);

    const imported = [];
    const errors = [];

    for(let i = 0; i < maxCount; i++){
      const path = chatFiles[i];
      try {
        const text = await zip.file(path).async('text');
        const session = JSON.parse(text);
        if(!session || !Array.isArray(session.messages)) continue;
        const chat = convertDeepSeekSession(session);
        if(!chat) continue;
        if(indexMap[session.id]){
          if(indexMap[session.id].title) chat.title = indexMap[session.id].title;
          chat.pinned = !!indexMap[session.id].pinned;
        }
        imported.push(chat);
      } catch(e){
        errors.push({ path, error: e.message });
        console.warn('Ошибка в', path, ':', e);
      }
    }

    if(!imported.length){
      alert('Не удалось импортировать ни одного чата.\nОшибок: ' + errors.length);
      return;
    }

    const existingIds = new Set(state.chats.map(c => c.id));
    const newChats = [];
    let skipped = 0;
    for(const ch of imported){
      if(existingIds.has(ch.id)){ skipped++; continue; }
      newChats.push(ch);
      existingIds.add(ch.id);
    }

    if(!newChats.length){
      alert('Все ' + imported.length + ' чат(ов) уже есть.\n\nИмпортировать нечего.');
      return;
    }

    for(const ch of newChats){
      state.chats.unshift(ch);
      await dbPutChat(ch);
    }
    if(!state.activeId) state.activeId = newChats[0].id;
    await dbSetMeta('activeId', state.activeId || '');

    renderChatList(); renderMessages(); updateHeader(); updateContextBtn();

    const summary = '✅ Импорт DeepSeek:\n\n' +
      '  Новых: ' + newChats.length + '\n' +
      '  Пропущено (уже были): ' + skipped + '\n' +
      '  Ошибок: ' + errors.length;
    console.log(summary);
    alert(summary);

  } catch(e){
    console.error('DeepSeek import:', e);
    alert('Ошибка ZIP: ' + (e.message || e));
  }
}

async function importDeepSeekSingleJson(file){
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const items = Array.isArray(data) ? data : [data];
    const imported = [];

    for(const item of items){
      if(!item.messages) continue;
      const chat = convertDeepSeekSession(item);
      if(chat) imported.push(chat);
    }

    if(!imported.length){
      alert('В файле не найдено чатов DeepSeek.');
      return;
    }
    if(!confirm('Найдено ' + imported.length + ' чат(ов).\nДобавить?')) return;

    const existingIds = new Set(state.chats.map(c => c.id));
    const newChats = imported.filter(ch => {
      if(existingIds.has(ch.id)) return false;
      existingIds.add(ch.id);
      return true;
    });
    const skipped = imported.length - newChats.length;

    if(!newChats.length){
      alert('Все чаты уже есть. Нечего импортировать.');
      return;
    }

    for(const ch of newChats){
      state.chats.unshift(ch);
      await dbPutChat(ch);
    }
    if(!state.activeId) state.activeId = newChats[0].id;
    await dbSetMeta('activeId', state.activeId || '');

    renderChatList(); renderMessages(); updateHeader(); updateContextBtn();
    alert('✅ Импортировано: ' + newChats.length +
          '\nПропущено (уже были): ' + skipped);

  } catch(e){
    alert('Ошибка: ' + (e.message || e));
  }
}