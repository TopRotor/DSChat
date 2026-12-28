// Проекты и их записи живут в meta. В чате хранится только projectId.
const Projects = (() => {
  const dialog = $('projectDialog'), form = $('projectForm'), list = $('notesList');
  const moveDialog = $('moveDialog');
  let editing, moving, changed = false;
  const icon = name => `<svg class="icon"><use href="#i-${name}"/></svg>`;
  const defaultNotes=()=>['Цель проекта','Архитектура','Задачи'].map(title=>({title,text:'',enabled:true}));
  const find = id => state.projects.find(p => p.id === id);
  const forChat = chat => find(chat?.projectId);
  const activeNotes = p => (p?.notes || []).filter(n => n.enabled && n.text.trim());
  const docs=p=>p?.files?.docs || [];
  const countAll=p=>activeNotes(p).length+docs(p).length;
  const context = p => {
    const notes = [...activeNotes(p),...docs(p).map(d=>({title:'Файл · '+d.path,text:d.text}))];
    if(!notes.length) return '';
    return `Проект «${p.name}». Общие сведения пользователя:\n\n` +
      notes.map(n => `## ${n.title}\n${n.text}`).join('\n\n');
  };
  function normalize(items){
    const ids = new Set();
    if(!Array.isArray(items)) return [];
    return items.filter(p => {
      if(!p || typeof p.id !== 'string' || !p.id || ids.has(p.id) ||
         typeof p.name !== 'string' || !p.name.trim()) return false;
      ids.add(p.id);
      return true;
    }).map(p => {
      const files=ProjectSources.normalize(p.files);
      return {
      id:p.id, name:p.name.trim(),
      notes:(Array.isArray(p.notes) ? p.notes : []).filter(n => typeof n?.text === 'string')
        .map(n => ({title:String(n.title || 'Запись'), text:n.text, enabled:n.enabled !== false})),
      ...(files?{files}:{})
      };
    });
  }

  function tree(row, sort){
    const groups = new Map(state.projects.map(p => [p.id, []]));
    state.chats.forEach(c => groups.get(c.projectId)?.push(c));
    return `<div class="projects-heading">Проекты<button id="newProject" title="Создать проект" aria-label="Создать проект">${icon('plus')}</button></div>` +
      (state.projects.length ? state.projects.map(p => {
        const chats = groups.get(p.id).sort((a,b) => Number(b.pinned)-Number(a.pinned) || sort(a,b));
        const count = activeNotes(p).length;
        const open = localStorage.getItem('project.'+p.id) !== 'closed';
        return `<div class="project" data-project="${esc(p.id)}">
          <div class="project-head">
            <button data-project-action="toggle" aria-expanded="${open}" title="${esc(p.name)}">
              ${icon('chevron')}${icon('folder')}<b>${esc(p.name)}</b><small>${chats.length}</small>
            </button>
            <button data-project-action="chat" title="Новый чат в проекте" aria-label="Новый чат в проекте">${icon('plus')}</button>
          </div>
          <div class="project-children" ${open?'':'hidden'}>
            <button class="project-notes" data-project-action="notes" title="Общие записи и настройки проекта">${icon('pencil')}Общие <small>${count || ''}</small></button>
            <button class="project-notes" data-project-action="files" title="Папка и файлы проекта">${icon('folder')}Файлы <small>${docs(p).length || ''}</small></button>
            ${chats.map(c => row(c,state.activeId)).join('')}
          </div>
        </div>`;
      }).join('') : `<button class="project-create" data-project-action="create">${icon('folder')} Создать проект</button>`);
  }

  function badge(){
    const p = forChat(getActiveChat()), btn = $('projectBadge');
    btn.hidden = !p;
    const starter=$('startProject');
    starter.lastChild.textContent=p?'Общие записи':'Создать проект';
    starter.onclick=()=>open(p);
    $('timeline').classList.toggle('has-project', !!p);
    if(p){
      const count = countAll(p);
      btn.innerHTML = icon('folder')+`<span>${esc(p.name)}</span><small>${count}</small>`;
      btn.title = `${p.name} · Записи и файлы в запросе: ${count}`;
      btn.onclick = () => open(p);
    }
  }

  function readDraft(){
    const files=ProjectSources.current();
    return {
      ...(files?{files}:{}),
      id:editing?.id, name:$('projectName').value.trim(),
      notes:$$('.note',list).map(n => ({
        title:n.querySelector('.note-name').value.trim() || 'Запись',
        text:n.querySelector('textarea').value,
        enabled:n.querySelector('input[type=checkbox]').checked
      }))
    };
  }
  function stats(){
    const p = readDraft();
    $('notesStats').textContent = `Записей ${activeNotes(p).length} · файлов ${docs(p).length} · ≈ ${fmtNum(estimateTokens(context(p)))} токенов`;
  }
  function appendNote(note, expanded){
    const node = el('details','note');
    node.open = expanded;
    node.innerHTML = `<summary>${icon('chevron')}<b></b><small></small></summary>
      <div class="note-fields">
        <input class="note-name" aria-label="Заголовок записи" type="text" placeholder="Заголовок записи">
        <textarea rows="5" aria-label="Текст записи" placeholder="Что важно учитывать во всех чатах проекта?"></textarea>
        <div><label><input type="checkbox"> Включать в запросы</label>
        <button type="button" aria-label="Удалить запись" title="Удалить запись">${icon('trash')}</button></div>
      </div>`;
    const name = node.querySelector('.note-name'), text = node.querySelector('textarea');
    const on = node.querySelector('[type=checkbox]');
    name.value = note.title; text.value = note.text; on.checked = note.enabled;
    function update(){
      node.querySelector('b').textContent = name.value.trim() || 'Запись';
      node.querySelector('small').textContent = !on.checked ? 'Выключена' : text.value.trim() ? 'В запросе' : 'Пусто';
      node.classList.toggle('included', on.checked && !!text.value.trim());
    }
    node.oninput = update;
    update();
    node.querySelector('button').onclick = () => {
      if(text.value.trim() && !confirm('Удалить эту запись из проекта?')) return;
      node.remove(); changed = true; stats();
    };
    list.append(node);
    return name;
  }
  ProjectSources.bind(()=>{changed=true;stats();},readDraft,p=>{
    if(!editing) $('projectName').value=p.name.slice(0,100);
    list.replaceChildren();
    p.notes.forEach((n,i)=>appendNote(n,i===0));
  });
  function open(p,files=false){
    editing = p;
    ProjectSources.open(p,files);
    changed = false;
    $('projectTitle').textContent = p ? 'Материалы проекта' : 'Новый проект';
    $('projectName').value = p?.name || '';
    $('removeProject').hidden = !p;
    $('saveProject').textContent = p ? 'Сохранить' : 'Создать';
    list.replaceChildren();
    const notes = p ? p.notes : defaultNotes();
    notes.forEach((n,i) => appendNote(n, i===0));
    stats();
    dialog.showModal();
    dialog.scrollTop = 0;
    if(!p) $('projectName').focus();
  }
  form.oninput = e => {
    if(e.target.closest('#filePane')) return;
    changed=true;
    stats();
  };
  $('addNote').onclick = () => {
    const name = appendNote({title:'',text:'',enabled:true},true);
    changed = true; name.focus(); name.scrollIntoView({block:'center'});
  };
  const cancel = () => {
    if(!changed || confirm('Закрыть без сохранения изменений?')) dialog.close();
  };
  $('cancelProject').onclick = cancel;
  dialog.oncancel = e => { e.preventDefault(); cancel(); };

  async function commit(projects, updates=[]){
    const db = await openDb();
    await new Promise((resolve,reject) => {
      const tx = db.transaction([STORE_CHATS,STORE_META],'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      tx.objectStore(STORE_META).put({key:'projects',value:projects});
      for(const [chat,projectId] of updates) tx.objectStore(STORE_CHATS).put({...chat,projectId});
    });
    state.projects = projects;
    for(const [chat,id] of updates) chat.projectId = id;
    renderChatList(); badge(); refreshControls();
  }
  const fail = err => { console.error(err); alert('Не удалось сохранить изменения. Проверьте свободное место в браузере.'); };
  form.onsubmit = async e => {
    e.preventDefault();
    if(ProjectSources.busy || $('saveProject').disabled) return;
    const draft = readDraft();
    if(!draft.name){ $('projectName').focus(); return; }
    if(state.projects.some(p=>p.id!==draft.id && p.name.toLowerCase()===draft.name.toLowerCase())){
      alert('Проект с таким названием уже есть'); return;
    }
    const create = !editing;
    if(create) draft.id = uid();
    $('saveProject').disabled = true;
    try {
      const save=()=>commit(create ? [draft,...state.projects] : state.projects.map(p => p===editing ? draft : p));
      try { await save(); }
      catch(err){
        if(!draft.files?.handle || err.name!=='DataCloneError') throw err;
        if(!confirm('Браузер не может запомнить папку. Сохранить только отмеченные тексты?')) return;
        delete draft.files.handle;
        await save();
      }
      dialog.close();
      if(create) startChat(draft.id);
    } catch(err){ fail(err); }
    finally { $('saveProject').disabled = false; }
  };
  $('removeProject').onclick = async () => {
    if(!editing || !confirm(`Удалить папку «${editing.name}» и её материалы из DSChat? Чаты сохранятся вне проекта. Файлы на диске останутся.`)) return;
    const updates = state.chats.filter(c => c.projectId===editing.id).map(c=>[c,null]);
    try {
      await commit(state.projects.filter(p=>p!==editing),updates);
      dialog.close();
    } catch(err){ fail(err); }
  };
  function move(ids){
    if(!ids.length) return toast('Сначала выберите чаты');
    moving = new Set(ids);
    const target = $('moveTarget');
    target.replaceChildren(new Option('Без проекта',''));
    for(const p of state.projects) target.add(new Option(p.name,p.id));
    target.add(new Option('＋ Создать проект…',''));
    target.value = ids.length===1 ? state.chats.find(c=>c.id===ids[0])?.projectId || '' : '';
    if(!state.projects.length) target.selectedIndex = target.length-1;
    moveDialog.showModal();
  }
  $('cancelMove').onclick = () => moveDialog.close();
  $('moveForm').onsubmit = async e => {
    e.preventDefault();
    const target = $('moveTarget');
    let projects = state.projects, id = target.value || null;
    if(target.selectedIndex===target.length-1){
      const name = prompt('Название нового проекта')?.trim();
      if(!name) return;
      if(projects.some(p=>p.name.toLowerCase()===name.toLowerCase())) return alert('Такой проект уже есть');
      id = uid();
      projects = [{id,name,notes:defaultNotes()},...projects];
    }
    try {
      if(id) localStorage.removeItem('project.'+id);
      else {
        localStorage.removeItem('cs.local');
        localStorage.removeItem('cs.imported');
      }
      await commit(projects,state.chats.filter(c=>moving.has(c.id)).map(c=>[c,id]));
      if(selectMode) toggleSelectMode(false);
      moveDialog.close();
    } catch(err){ fail(err); }
  };
  $('bulkMove').onclick = () => move([...selectedChatIds]);
  function startChat(id){
    localStorage.removeItem('project.'+id);
    createChat(true,id);
    if(innerWidth<=700) applySidebarState(false);
    else $inp.focus();
  }
  $chatList.addEventListener('click', e => {
    const btn = e.target.closest('[data-project-action],#newProject');
    if(!btn) return;
    const root = btn.closest('.project'), id = root?.dataset.project;
    switch(btn.dataset.projectAction){
      case 'toggle': {
        const closed = btn.getAttribute('aria-expanded')==='true';
        btn.setAttribute('aria-expanded', String(!closed));
        root.querySelector('.project-children').hidden = closed;
        localStorage.setItem('project.'+id,closed?'closed':'open');
        break;
      }
      case 'chat': startChat(id); break;
      case 'files': open(find(id),true);break;
      case 'notes': open(find(id)); break;
      default: open();
    }
  });
  function fromMessage(idx){
    const chat=getActiveChat();
    const p=forChat(chat), m=chat?.messages[idx];
    if(!p || !m?.content || m.status==='streaming') return;
    open(p);
    for(const n of list.children) n.open=false;
    const field=appendNote({title:chat.title,text:m.content,enabled:true},true);
    changed=true;
    stats();
    field.focus(); field.select(); field.scrollIntoView({block:'center'});
  }
  return {tree, normalize, forChat, context, badge, move, fromMessage};
})();
