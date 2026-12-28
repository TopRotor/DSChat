// Проект читает только выбранные тексты. Дескриптор остаётся в IndexedDB.
const ProjectSources=(()=>{
  const maxBytes=256*1024, maxTotal=300000, maxFiles=500;
  const supportsLink=typeof window.showDirectoryPicker==='function' && window.isSecureContext;
  const supportsFolder='webkitdirectory' in $('folderInput');
  const valid=path=>typeof path==='string' && /\.(md|txt|markdown|prompt|mdx)$/i.test(path)
    && path.split('/').every(part=>part && !part.startsWith('.') && !/^(node_modules|dist|build|vendor|__pycache__|obj|bin)$/i.test(part))
    && !/[\x00-\x1f\\]/.test(path);
  const isHandle=h=>h?.kind==='directory' && typeof h.values==='function';
  let source,rows,revision=0,busy=false,notify,readProject,loadPack;
  function normalize(value){
    if(!value) return null;
    const seen=new Set(),docs=[];
    let size=0;
    for(const d of Array.isArray(value.docs)?value.docs:[]){
      if(!valid(d?.path) || typeof d.text!=='string' || seen.has(d.path) || !d.text.trim()) continue;
      if((size+=d.text.length)>maxTotal || docs.length>=maxFiles) throw Error('Превышен размер материалов проекта');
      seen.add(d.path);
      docs.push({path:d.path,text:d.text});
    }
    const handle=isHandle(value.handle)?value.handle:null;
    return handle || docs.length ? {name:String(value.name||''),updated:Number(value.updated)||0,docs,...(handle?{handle}:{})}:null;
  }
  function portable(p){
    const files=p.files?{name:p.files.name,updated:p.files.updated,docs:p.files.docs}:null;
    return {id:p.id,name:p.name,notes:p.notes,...(files?{files}:{})};
  }
  function current(){
    const docs=rows.filter(r=>r.on).map(({path,text})=>({path,text}));
    return source.handle || docs.length ? {...source,docs}:null;
  }
  function status(text='',error=false){
    $('fileStatus').textContent=text;
    $('fileStatus').classList.toggle('error',error);
  }
  function lock(value){
    busy=value;
    $('saveProject').disabled=value;
    $('removeProject').disabled=value;
    $('filePane').inert=value;
  }
  async function run(task){
    if(busy) return;
    const id=revision;
    lock(true);
    status('Читаю материалы…');
    try{ await task(()=>revision===id); }
    catch(e){
      if(id===revision) status(e.name==='AbortError'?'':e.name==='NotAllowedError'?
        'Доступ к папке не разрешён. Сохранённые копии доступны. Выберите папку повторно или добавьте файлы.':
        e.name==='NotFoundError'?'Папка или файл перемещены. Подключите папку заново.':e.message,true);
    } finally {if(id===revision) lock(false);}
  }
  function tab(files){
    $('notesPane').hidden=files;
    $('filePane').hidden=!files;
    $('filesTab').setAttribute('aria-pressed',String(files));
    $('notesTab').setAttribute('aria-pressed',String(!files));
  }
  function open(p,files=false){
    revision++;
    lock(false);
    const saved=p?.files;
    source={name:saved?.name||'',updated:saved?.updated||0};
    if(saved?.handle) source.handle=saved.handle;
    rows=(saved?.docs||[]).map(d=>({...d,on:true}));
    $('sourceFilter').value='';
    document.querySelector('.transfer').open=false;
    status(saved?.handle?'Показана сохранённая версия. Нажмите «Обновить», чтобы перечитать папку.':'');
    tab(files);
    render();
  }
  async function read(file){
    if(file.size>maxBytes) throw Error(file.name+' больше 256 КиБ');
    let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
    catch{throw Error('Не удалось прочитать '+file.name+'. Используйте текст в UTF-8.');}
    if(!text.trim() || text.includes('\0')) throw Error(file.name+' — пустой или двоичный файл');
    return text;
  }
  function checkSize(items){
    if(items.length>maxFiles) throw Error('Выберите папку поменьше. Максимум 500 текстовых файлов.');
    if(items.reduce((n,r)=>n+(r.on?r.text.length:0),0)>maxTotal)
      throw Error('Выбрано больше 300 000 символов. Снимите часть отметок.');
  }
  function render(){
    const host=$('fileRows'),query=$('sourceFilter').value.toLowerCase();
    host.replaceChildren();
    $('folderBar').hidden=!source.handle && !rows.length;
    $('folderLabel').textContent=(source.name||'Мои файлы')+(source.handle?' · подключено':' · копия');
    $('folderLabel').title=source.updated?new Date(source.updated).toLocaleString('ru-RU'):'';
    $('unlinkFolder').textContent=source.handle?'Отключить':'Убрать все';
    $('syncFolder').hidden=!source.handle;
    $('sourceFilter').hidden=rows.length<6;
    $('fileTotal').textContent=rows.filter(r=>r.on).length || '';
    for(const row of rows){
      if(!row.path.toLowerCase().includes(query)) continue;
      const line=el('div','source-line'),label=el('label'),check=el('input'),name=el('span'),size=el('small');
      const view=el('button'),preview=el('pre');
      check.type='checkbox';check.checked=row.on;
      name.textContent=row.path;
      const info=()=>size.textContent=(row.changed?'Изменён · ':'')+(row.text?fmtNum(row.text.length)+' симв.':fmtBytes(row.file.size));
      info();
      name.append(size);label.append(check,name);
      view.type='button';view.textContent='Просмотр';preview.hidden=true;
      line.append(label,view);host.append(line,preview);
      check.onchange=()=>{
        const on=check.checked;
        check.checked=row.on;
        run(async live=>{
          const text=row.text || await read(row.file);
          if(!live()) return;
          checkSize(rows.map(r=>r===row?{text,on}:r));
          Object.assign(row,{text,on});check.checked=on;info();
          $('fileTotal').textContent=rows.filter(r=>r.on).length || '';
          status();notify();
        });
      };
      view.onclick=()=>run(async live=>{
        const text=row.text || await read(row.file);
        if(!live()) return;
        preview.hidden=!preview.hidden;
        preview.textContent=preview.hidden?'':text;
        view.textContent=preview.hidden?'Просмотр':'Свернуть';
        status();
      });
    }
  }
  async function scan(dir,live,prefix='',out=[],limits={count:0}){
    for await(const entry of dir.values()){
      if(!live()) return out;
      if(++limits.count>5000) throw Error('Слишком много объектов. Выберите только папку с описаниями.');
      const path=prefix+entry.name;
      if(entry.kind==='directory'){
        if(valid(path+'/file.md')) await scan(entry,live,path+'/',out,limits);
      }else if(valid(path)){
        out.push({path,file:await entry.getFile()});
        if(out.length>maxFiles) checkSize(out);
      }
    }
    return out;
  }
  async function replaceFolder(items,name,handle,refresh,live){
    if(!live()) return;
    if(!items.length && !refresh) throw Error('Нет подходящих файлов. Выберите папку с текстами MD или TXT.');
    checkSize(items);
    const previous=new Map(rows.filter(r=>r.on).map(r=>[r.path,r.text]));
    if(!refresh && (previous.size || source.handle) &&
       !confirm('Заменить текущий набор файлов проекта? Исходники на диске не изменятся.')){
      status();return;
    }
    let missing=[];
    if(refresh){
      for(const row of items){
        if(!previous.has(row.path)) continue;
        row.text=await read(row.file);
        if(!live()) return;
        row.changed=previous.get(row.path)!==row.text;
        row.on=true;
        previous.delete(row.path);
      }
      missing=[...previous.keys()];
      if(missing.length && !confirm('Эти файлы исчезли из папки. Убрать их из проекта после сохранения?\n'+missing.join('\n'))){
        status('Обновление отменено.');return;
      }
    }
    checkSize(items);
    rows=items.sort((a,b)=>a.path.localeCompare(b.path,'ru',{numeric:true}));
    source={name,updated:Date.now(),...(handle?{handle}:{})};
    if(!$('projectName').value.trim()) $('projectName').value=name.slice(0,100);
    $('sourceFilter').value='';
    render();notify();
    status(refresh?'Изменено файлов — '+rows.filter(r=>r.changed).length+'. Проверьте выбор и сохраните.':
      'Отметьте нужные тексты. Неотмеченные файлы не сохранятся.');
  }
  $('pickFolder').hidden=!supportsLink && !supportsFolder;
  $('pickFolder').textContent=supportsLink?'Подключить папку':'Выбрать папку';
  $('sourceHint').textContent='MD, TXT, PROMPT, MDX · UTF-8. '+(supportsLink?
    'Папка открывается только для чтения. Обновляйте её вручную.':
    'Здесь сохраняется копия. При изменениях выберите материалы заново.');
  $('pickFolder').onclick=()=>{
    if(!supportsLink) return $('folderInput').click();
    run(async live=>{
      const handle=await window.showDirectoryPicker({mode:'read'});
      const same=source.handle && await handle.isSameEntry(source.handle);
      await replaceFolder(await scan(handle,live),handle.name,handle,same,live);
    });
  };
  $('syncFolder').onclick=()=>run(async live=>{
    const dir=source.handle;
    if(await dir.requestPermission({mode:'read'})!=='granted') throw new DOMException('','NotAllowedError');
    await replaceFolder(await scan(dir,live),dir.name,dir,true,live);
  });
  $('folderInput').onchange=e=>{
    const files=Array.from(e.target.files);e.target.value='';
    if(!files.length) return;
    run(async live=>{
      const name=files[0].webkitRelativePath.split('/')[0];
      const items=files.map(file=>({path:file.webkitRelativePath.split('/').slice(1).join('/'),file})).filter(r=>valid(r.path));
      const refresh=!source.handle && name===source.name && rows.length>0;
      await replaceFolder(items,name,null,refresh,live);
    });
  };
  $('pickDocs').onclick=()=>$('docsInput').click();
  $('docsInput').onchange=e=>{
    const files=Array.from(e.target.files);e.target.value='';
    if(!files.length) return;
    run(async live=>{
      if(source.handle && !confirm('Перейти на копии? Связь с папкой отключится после сохранения, отмеченные тексты останутся.')){
        status();return;
      }
      const next=new Map(rows.filter(r=>r.on).map(r=>[r.path,{path:r.path,text:r.text,on:true}]));
      for(const f of files){
        if(!valid(f.name)) throw Error('Неподдерживаемый файл — '+f.name);
        const text=await read(f);
        if(!live()) return;
        const old=next.get(f.name);
        if(old && old.text!==text && !confirm('Заменить копию «'+f.name+'»?')) continue;
        next.set(f.name,{path:f.name,text,on:true,changed:!!old && old.text!==text});
        checkSize([...next.values()]);
      }
      rows=[...next.values()];
      source={name:'',updated:Date.now()};
      $('sourceFilter').value='';render();notify();status('Проверьте выбранные файлы и сохраните проект.');
    });
  };
  $('unlinkFolder').onclick=()=>{
    if(!confirm('Убрать файлы из проекта и отключить папку? На диске всё останется без изменений.')) return;
    rows=[];source={name:'',updated:0};$('sourceFilter').value='';render();status();notify();
  };
  $('sourceFilter').oninput=render;
  $('sourceFilter').onkeydown=e=>{if(e.key==='Enter') e.preventDefault();};
  $('notesTab').onclick=()=>tab(false);
  $('filesTab').onclick=()=>tab(true);
  $('packProject').onclick=()=>{
    const p=portable(readProject());
    if(!p.name){$('projectName').focus();return;}
    const link=el('a');
    link.download=p.name.replace(/[\\/:*?"<>|]/g,'-')+'.dschat.json';
    link.href=URL.createObjectURL(new Blob([JSON.stringify({format:'DSChat.project.1',name:p.name,notes:p.notes,files:p.files},null,2)],{type:'application/json'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  $('unpackProject').onclick=()=>$('packInput').click();
  $('packInput').onchange=e=>{
    const f=e.target.files[0];e.target.value='';
    if(!f) return;
    run(async live=>{
      if(f.size>8*1024*1024) throw Error('Пакет больше 8 МиБ.');
      const data=JSON.parse(await f.text());
      if(!live()) return;
      if(data?.format!=='DSChat.project.1' || !Array.isArray(data.notes) || typeof data.name!=='string') throw Error('Нужен JSON материалов DSChat.');
      const p=Projects.normalize([{...data,id:'copy'}])[0];
      if(!p) throw Error('Некорректный проект');
      if(!confirm('Заменить общие записи и файлы текстами из «'+p.name+'»? Проверьте их перед сохранением.')){status();return;}
      loadPack(p);
      open(p,true);notify();
      status('Материалы загружены. Проверьте обе вкладки перед сохранением.');
    });
  };
  $('projectDialog').addEventListener('close',()=>{revision++;rows=[];source={};$('fileRows').replaceChildren();lock(false);});
  return {open,current,normalize,portable,get busy(){return busy;},
    bind(change,draft,load){notify=change;readProject=draft;loadPack=load;}};
})();
