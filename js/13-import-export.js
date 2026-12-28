// ============================================================
// 13. ЭКСПОРТ / ИМПОРТ — НАШ ФОРМАТ (IndexedDB)
// Зависит от: 2-state.js, 4-db.js, 7-chats-core.js
// ============================================================

// ---------- ЭКСПОРТ ВСЕХ ----------
function exportChats(){
  const payload = {
        version: 3, exportedAt: new Date().toISOString(),
    config: { defaultModel: DEFAULT_MODEL_ID, models: getModelsList() },
    projects: state.projects.map(ProjectSources.portable),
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
  if(chats.some(c=>c.projectId) && !confirm('В экспорт также войдут отмеченные файлы и все общие записи связанных проектов, включая выключенные. Продолжить?')) return;
  const payload = {
        version: 3, exportedAt: new Date().toISOString(),
    config: { defaultModel: DEFAULT_MODEL_ID, models: getModelsList() },
    projects: state.projects.filter(p => chats.some(c=>c.projectId===p.id)).map(ProjectSources.portable),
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
        .filter(c => c && typeof c.id === 'string' && c.id && Array.isArray(c.messages))
        .map(c => ({
          id: c.id,
          title: typeof c.title === 'string' ? c.title : 'Импортированный чат',

          model: typeof c.model === 'string' && c.model ? c.model : DEFAULT_MODEL_ID,
          projectId: c.projectId || null,
          effort:c.effort, maxTokens:c.maxTokens, temperature:c.temperature,
          showReason:c.showReason!==false, detail:c.detail,
          messages: normalizeMessages(c.messages),
          updatedAt: c.updatedAt,
          createdAt: c.createdAt || Date.now(),
          pinned: !!c.pinned,
          source: typeof c.source==='string' ? c.source : 'local',
          context: c.context && typeof c.context==='object' ? c.context : { mode:'normal', depth:6, trimFiles:true, dropImages:true, showUsage:true }
        }));
      clean.forEach(normalizeChatModel);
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
          '  replace  — заменить ВСЕ чаты и проекты\n' +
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
  if(isStreaming) throw new Error('Сначала завершите генерацию ответа');
  let added=0,replaced=0,skipped=0;
  const replace=mode==='replace';
  const chats=replace?[]:state.chats.slice();
  const projects=replace?[]:state.projects.slice();
  const ids=new Map();
  // Разные версии одной папки не смешиваем. Локальные чаты не должны
  // получить правила из чужой копии с совпадающим идентификатором.
  for(const p of Projects.normalize(parsed.projects)){
    const old=projects.find(x=>x.id===p.id);
    if(old && mode!=='copy' && JSON.stringify(ProjectSources.portable(old))===JSON.stringify(ProjectSources.portable(p))){
      ids.set(p.id,p.id);
      continue;
    }
    const id=old || mode==='copy' ? uid() : p.id;
    ids.set(p.id,id);
    let name=p.name, i=2;
    while(projects.some(x=>x.name===name)) name=`${p.name} (${i++})`;
    projects.push({...p,id,name});
  }
  let activeId=replace?parsed.activeId:state.activeId;
  for(const item of clean){
    const chat={...item,projectId:ids.get(item.projectId) || null};
    const byId=chats.findIndex(c=>c.id===chat.id);
    const byTitle=chats.findIndex(c=>c.title===chat.title);
    let overwrite=-1, copy=mode==='copy';
    if(mode==='ask' && byId>=0){
      if(!confirm(`Перезаписать чат «${chats[byId].title}» данными «${chat.title}»?`)){ skipped++; continue; }
      overwrite=byId;
    } else if(mode==='ask' && byTitle>=0){
      const choice=prompt(`Чат «${chat.title}» уже есть.\n1 — заменить\n2 — добавить копию\n3 — пропустить`,'2');
      if(choice==='1') overwrite=byTitle;
      else if(choice==='2') copy=true;
      else { skipped++; continue; }
    } else if(mode==='merge' && byId>=0) overwrite=byId;
    else if(mode==='by-title' && (byId>=0 || byTitle>=0)) copy=true;
    else if(!copy && byId>=0){ skipped++; continue; }
    if(overwrite>=0){
      if(activeId===chats[overwrite].id) activeId=chat.id;
      chats[overwrite]=chat; replaced++;
    } else {
      if(copy){
        chat.id=uid();
        let k=2;
        while(chats.some(c=>c.title===chat.title)) chat.title=`${item.title} (${k++})`;
      }
      chats.unshift(chat); added++;
    }
  }
  if(!chats.some(c=>c.id===activeId)) activeId=chats[0]?.id;
  await dbWriteWorkspace(chats,projects,activeId,true);
  if(selectMode) toggleSelectMode(false);
  if(replace){ chatDrafts.clear(); composerId=null; }
  Object.assign(state,{chats,projects,activeId});
  return {added,replaced,skipped};
}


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
        title: c.title || 'Импортированный чат',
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
