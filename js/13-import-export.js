// ============================================================
// 13. ЭКСПОРТ / ИМПОРТ — НАШ ФОРМАТ (IndexedDB)
// Зависит от: 2-state.js, 4-db.js, 7-chats-core.js
// ============================================================

// ---------- ЭКСПОРТ ВСЕХ ----------
function exportChats(){
  const payload = {
        version: 2, exportedAt: new Date().toISOString(),
    config: { defaultModel: DEFAULT_MODEL_ID, models: getModelsList() },
    chats: state.chats,
    activeId: state.activeId
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ai-chats-' + new Date().toISOString().slice(0,10) + '.json';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---------- ЭКСПОРТ ВЫБРАННЫХ ----------
function exportSelectedChats(){
  if(!selectedChatIds.size){
    alert('Сначала выбери чаты (⋯ → Выбрать чаты)');
    return;
  }
  const chats = state.chats.filter(c => selectedChatIds.has(c.id));
  const payload = {
        version: 2, exportedAt: new Date().toISOString(),
    config: { defaultModel: DEFAULT_MODEL_ID, models: getModelsList() },
    chats: chats,
    activeId: chats[0] ? chats[0].id : null,
    partial: true
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ai-chats-selected-' + new Date().toISOString().slice(0,10) + '.json';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---------- ИМПОРТ (наш формат, с ask и by-title) ----------
function importChats(file){
  const reader = new FileReader();
  reader.onload = async function(e){
    try {
      const parsed = JSON.parse(e.target.result);
      if(!parsed.chats || !Array.isArray(parsed.chats)) throw new Error('Нет поля chats');
      const clean = parsed.chats
        .filter(c => c && typeof c.id === 'string' && Array.isArray(c.messages))
        .map(c => ({
          id: c.id,
          title: typeof c.title === 'string' ? c.title : 'Импортированный чат',

          model: typeof c.model === 'string' ? c.model : DEFAULT_MODEL_ID,
          messages: c.messages.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'),
          createdAt: c.createdAt || Date.now(),
          pinned: !!c.pinned,
          source: c.source || 'local',
          context: c.context || { mode:'normal', depth:6, trimFiles:true, dropImages:true, showUsage:true }
        }));
      if(!clean.length) throw new Error('Нет валидных чатов');

      const existingIds = new Set(state.chats.map(c => c.id));
      const existingTitles = new Set(state.chats.map(c => c.title));
      const dupById = clean.filter(c => existingIds.has(c.id)).length;
      const dupByTitle = clean.filter(c => existingTitles.has(c.title)).length;

      let mode;
      if(dupById === 0 && dupByTitle === 0){ mode = 'add'; }
      else {
        const answer = prompt(
          'В файле ' + clean.length + ' чат(ов).\n\n' +
          '• Дубликатов по id: ' + dupById + '\n' +
          '• Совпадений по имени: ' + dupByTitle + '\n\n' +
          'Режим:\n' +
          '  add      — только новые\n' +
          '  ask      — спрашивать по каждому (id + имя)\n' +
          '  by-title — по имени: копия (2), (3)…\n' +
          '  merge    — дубликаты заменить\n' +
          '  copy     — все как копии\n' +
          '  replace  — заменить всё\n' +
          '  (Пусто — отмена)',
          'ask'
        );
        if(!answer) return;
        mode = answer.trim().toLowerCase();
        if(!['add','ask','by-title','merge','copy','replace'].includes(mode)){
          alert('Неизвестный режим: ' + mode); return;
        }
      }

      const result = await applyImport(clean, parsed, mode);
      await saveAllChats();
      renderChatList(); renderMessages(); updateHeader(); updateContextBtn();

      const msg = '✅ Импорт (' + mode + '):\n' +
        '  Добавлено: ' + result.added + '\n' +
        (result.replaced ? '  Заменено: ' + result.replaced + '\n' : '') +
        (result.skipped ? '  Пропущено: ' + result.skipped + '\n' : '');
      console.log(msg);
      if(result.replaced || result.skipped || mode === 'replace') alert(msg);

    } catch(err){
      alert('Ошибка импорта: ' + (err.message || err));
    }
  };
  reader.readAsText(file);
}

async function applyImport(clean, parsed, mode){
  let added = 0, replaced = 0, skipped = 0;

  if(mode === 'replace'){
    await dbClearChats();
    state.chats = clean;
    state.activeId = parsed.activeId || (clean[0] && clean[0].id);
    added = clean.length;
    return { added, replaced, skipped };
  }

  if(mode === 'ask'){
    const byId = new Map(state.chats.map(c => [c.id, c]));
    const byTitle = new Map(state.chats.map(c => [c.title, c]));
    for(const imp of clean){
      const sameId = byId.get(imp.id);
      const sameTitle = byTitle.get(imp.title);

      if(sameId){
        const overwrite = confirm(
          'Чат с id «' + imp.id + '» уже есть.\n\n' +
          'Существующий: «' + sameId.title + '»\n' +
          'Импортируемый: «' + imp.title + '»\n\n' +
          'Перезаписать? (Отмена — пропустить)'
        );
        if(overwrite){
          const idx = state.chats.findIndex(c => c.id === imp.id);
          if(idx !== -1) state.chats[idx] = imp;
          await dbPutChat(imp);
          replaced++;
        } else skipped++;
        continue;
      }

      if(sameTitle){
        const choice = prompt(
          'Чат с именем «' + imp.title + '» уже есть (другой id).\n\n' +
          '1 — перезаписать\n' +
          '2 — добавить копию (2)\n' +
          '3 — пропустить\n\n' +
          'Введите 1/2/3:',
          '2'
        );
        if(choice === '1'){
          const idx = state.chats.findIndex(c => c.id === sameTitle.id);
          if(idx !== -1) state.chats[idx] = imp;
          await dbDeleteChat(sameTitle.id);
          await dbPutChat(imp);
          replaced++;
        } else if(choice === '2'){
          const newId = uid();
          const copy = JSON.parse(JSON.stringify(imp));
          copy.id = newId;
          let n = 2, title = imp.title + ' (' + n + ')';
          while(byTitle.has(title)){ n++; title = imp.title + ' (' + n + ')'; }
          copy.title = title;
          state.chats.unshift(copy);
          await dbPutChat(copy);
          byTitle.set(title, copy);
          added++;
        } else skipped++;
        continue;
      }

      state.chats.unshift(imp);
      await dbPutChat(imp);
      byId.set(imp.id, imp);
      byTitle.set(imp.title, imp);
      added++;
    }
  } else if(mode === 'by-title'){
    const byTitle = new Map(state.chats.map(c => [c.title, c]));
    for(const imp of clean){
      if(!byTitle.has(imp.title)){
        state.chats.unshift(imp);
        await dbPutChat(imp);
        byTitle.set(imp.title, imp);
        added++;
      } else {
        const newId = uid();
        const copy = JSON.parse(JSON.stringify(imp));
        copy.id = newId;
        let n = 2, title = imp.title + ' (' + n + ')';
        while(byTitle.has(title)){ n++; title = imp.title + ' (' + n + ')'; }
        copy.title = title;
        state.chats.unshift(copy);
        await dbPutChat(copy);
        byTitle.set(title, copy);
        added++;
      }
    }
  } else {
    const idMap = new Map(state.chats.map(c => [c.id, c]));
    for(const imp of clean){
      if(!idMap.has(imp.id)){
        state.chats.unshift(imp);
        await dbPutChat(imp);
        idMap.set(imp.id, imp);
        added++;
      } else {
        if(mode === 'add'){ skipped++; }
        else if(mode === 'merge'){
          const idx = state.chats.findIndex(c => c.id === imp.id);
          if(idx !== -1) state.chats[idx] = imp;
          await dbPutChat(imp);
          replaced++;
        } else if(mode === 'copy'){
          const newId = uid();
          const copy = JSON.parse(JSON.stringify(imp));
          copy.id = newId;
          copy.title = (imp.title || 'Чат') + ' (копия)';
          copy.pinned = false;
          state.chats.unshift(copy);
          await dbPutChat(copy);
          added++;
        }
      }
    }
  }

  if(!state.activeId || !state.chats.find(c => c.id === state.activeId)){
    state.activeId = state.chats[0] ? state.chats[0].id : null;
  }
  return { added, replaced, skipped };
}

// ---------- МИГРАЦИЯ ИЗ LOCALSTORAGE (безопасная версия) ----------
// Старая версия приложения хранила чаты в localStorage под ключом chatd_storage.
// Новая версия — в IndexedDB. Эта функция копирует данные, если они есть.
// Если ключа нет — молча выходит. Никогда не бросает исключения (try/catch внутри).
async function migrateFromLocalStorage(){
  const LEGACY_KEY = 'chatd_storage';
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if(!raw) return;

    let p;
    try { p = JSON.parse(raw); } catch(_) { return; }
    if(!p || !Array.isArray(p.chats) || !p.chats.length) return;

    const existing = await dbGetAllChats();
    if(existing && existing.length > 0) return;

    console.log('[migrate] из localStorage:', p.chats.length, 'чатов');
    for(const c of p.chats){
      if(!c || !c.id) continue;
      const chat = {
        id: c.id,
        model: c.model || (typeof getModelsList === 'function' ? getModelsList()[0] : ''),
        messages: Array.isArray(c.messages) ? c.messages : [],
        createdAt: c.createdAt || Date.now(),
        pinned: !!c.pinned,
        source: c.source || 'local',
        context: c.context || { mode:'normal', depth:6, trimFiles:true, dropImages:true, showUsage:true }
      };
      await dbPutChat(chat);
    }
    if(p.activeId) await dbSetMeta('activeId', p.activeId);
    localStorage.removeItem(LEGACY_KEY);
    console.log('[migrate] завершена');
  } catch(e){
    // Миграция — некритичная. Падение не должно ломать init.
    console.warn('[migrate] пропущено:', e && e.message || e);
  }
}
