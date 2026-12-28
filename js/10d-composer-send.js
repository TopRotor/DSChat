// Одна обработка для отправки и продолжения. Декодируем UTF-8 по частям,
// разделяя сетевые пакеты, события SSE и содержимое ответа.
async function readCompletion(response, onText, onReason=()=>{}){
  if(!response.ok){
    const text = await response.text();
    let detail;
    try {detail=JSON.parse(text).error?.message;} catch {}
    throw new Error(`HTTP ${response.status} · ${String(detail || text).slice(0,300)}`);
  }
  if(!response.body) throw new Error('Сервер не вернул данные');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer='', format='', json='', event=[], done=false, usage, finish, received=false;
  let actualModel,thought=false;
  function consume(obj){
    if(typeof obj?.model==='string') actualModel=obj.model;
    if(obj?.error) throw new Error(String(obj.error.message || obj.error).slice(0,300));
    if(obj?.usage) usage=obj.usage;
    const choice=obj?.choices?.[0];
    if(choice?.finish_reason) finish=choice.finish_reason;
    const part=choice?.delta || choice?.message || obj?.message;
    // Отдельное поле reasoning_content не смешиваем с ответом и историей.
    const reason=messageText(part?.reasoning_content ?? part?.reasoning ?? part?.thinking);
    if(reason){ thought=true; onReason(reason); }
    const text=messageText(part?.content ?? part?.refusal ?? choice?.text ?? obj?.response);
    if(text){ if(text.trim()) received=true; onText(text); }
    if(obj?.done===true) done=true;
  }
  function parse(data){
    if(!data.trim()) return;
    if(data.trim()==='[DONE]'){ done=true; return; }
    let obj;
    try {obj=JSON.parse(data);}
    catch {throw new Error('Сервер вернул повреждённый или неполный JSON');}
    consume(obj);
  }
  function flush(){
    if(!event.length) return;
    const data=event.join('\n');
    event=[];
    parse(data);
  }
  function line(raw){
    const s=raw.trim();
    if(!s){ flush(); return; }
    if(/^(:|event:|id:|retry:)/.test(s)) return;
    if(s.startsWith('data:')){
      format='sse';
      // Некоторые серверы разделяют события одним переводом строки.
      if(event.length && /^(?:\{|\[DONE\])/.test(s.slice(5).trim()) && event.at(-1).endsWith('}')) flush();
      if(s.slice(5).trim()==='[DONE]'){ flush(); done=true; return; }
      event.push(s.slice(5).trimStart());
    } else if(format!=='sse'){
      if(/ndjson|jsonl/.test(response.headers.get('content-type')||'')) parse(s);
      else json+=raw+'\n';
    }
  }
  try {
    while(!done){
      const packet=await reader.read();
      buffer+=decoder.decode(packet.value,{stream:!packet.done});
      // Не разделяем пару CRLF между двумя сетевыми пакетами.
      const cr=!packet.done && buffer.endsWith('\r');
      const lines=(cr ? buffer.slice(0,-1) : buffer).split(/\r\n|\n|\r/);
      buffer=lines.pop()+(cr?'\r':'');
      for(const row of lines){
        line(row);
        if(done) break;
      }
      if(packet.done){
        if(!done && buffer.trim()) line(buffer);
        if(!done) flush();
        if(json.trim()) parse(json);
        break;
      }
    }
  } finally {
    reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
  if(!received && thought && finish==='length') throw new Error('Лимит ответа исчерпан на размышления. Увеличьте лимит или уменьшите глубину.');
  if(!received) throw new Error('Сервер не вернул текст ответа'+(finish?' ('+finish+')':''));
  if(format==='sse' && !done && !finish) throw new Error('Соединение прервано до завершения ответа');
  return {usage,finish,actualModel};
}

async function send(){
  if(isStreaming || !state.loaded || loadingFiles) return;
  const chat=getActiveChat(), text=$inp.value;
  if(!chat || (!text.trim() && !pendingFiles.length)) return;
  if(pendingFiles.some(f=>f.dataUrl) && !isVisionModelLocal(chat.model)){
    toast('Выберите модель с поддержкой изображений.','warn'); return;
  }
  const settings=requestSettings(chat);
  if(!settings) return;
  const user={role:'user',content:text,files:pendingFiles,ts:Date.now()};
  const payload=buildPayload(chat,[...chat.messages,user]);
  try { encodeRequest(settings,payload); }
  catch(err){toast(err.message,'warn');return;}
  autoScroll=true;
  chat.messages.push(user);
  chat.updatedAt=user.ts;
  if(chat.title==='Новый чат') updateChatTitle(chat.id,text.trim() || pendingFiles[0].name);
  pendingFiles=[]; $inp.value='';
  autoResizeTextarea(); renderAttachPreview();
  renderChatList(); updateHeader();
  appendMessageEl('user',text,user.files,null,true);

  const msg={role:'assistant',content:'',status:'streaming',ts:Date.now()};
  chat.messages.push(msg);
  const {bubble}=appendMessageEl('assistant','',null,null,false);
  saveState();
  return runCompletion(chat,msg,bubble,payload,settings);
}

<<<<<<< HEAD
async function runCompletion(chat,msg,bubble,messages,settings){
  const controller=new AbortController();
  controller.signal.addEventListener('abort',()=>{
    msg.status='stopped';
    if(state.chats.includes(chat)) dbPutChat(chat).catch(()=>toast('Ошибка сохранения чата','error'));
  },{once:true});
  currentAbort=controller;
  isStreaming=true;
  refreshControls();
  const content=bubble.querySelector('.content');
  const node=bubble.closest('.msg');
  bubble.querySelector('.msg-meta')?.remove();
  msg.status=node.dataset.status='streaming';
  if(!msg.content || !settings.showReason) delete msg.reasoning;
  msg.model=settings.model;
  msg.effort=settings.provider==='deepseek'?settings.effort:null;
  msg.fallback=false;
  delete msg.actualModel;
  bubble.querySelector('.reply-origin')?.remove();
  showReasoning(bubble,msg);
  delete msg.error;
  delete msg.finish_reason;
  const status=el('div','msg-status',msg.content?'Продолжает…':'Готовит ответ…');
  bubble.append(status);
  const visible=()=>state.activeId===chat.id && bubble.isConnected;
  let paintTimer,saveTimer;
  function paint(){
    paintTimer=null;
    if(!visible()) return;
    content.innerHTML=renderMarkdownSafe(msg.content);
    showReasoning(bubble,msg);
    if(autoScroll) scrollToBottomStable();
=======
  // Автозаголовок: переименовывает чат, только если он ещё «Новый чат».
  // (updateChatTitle из 7-chats-core.js до этого нигде не вызывался.)
if (typeof updateChatTitle === 'function' && chat.title === 'Новый чат') {
  updateChatTitle(chat.id, text);
}

  // Обнуляем composer и рисуем user-пузырь
  pendingFiles = [];
  $inp.value = '';
  autoResizeTextarea();
  renderAttachPreview();
  updateSendBtn();

  appendMessageEl('user', userMsg.content, userMsg.files, userMsg.fileContents, true);

  // ─────────────────────────────────────────
  // 2) Проверка «нет зрения у модели»
  // ─────────────────────────────────────────
  const hasImage = userMsg.files.some(f => f.mime && f.mime.startsWith('image/'));
  const model    = MODELS.find(m => m.id === chat.model)
                || { id: chat.model, name: chat.model, vision: null };

  if(hasImage && !isVisionModelLocal(chat.model)){
    const warnMsg = {
      role: 'assistant',
      content: `⚠️ Модель **${model.name}** не видит изображения. Выберите vision-модель.`,
      status: 'done',
      ts: Date.now()
    };
    chat.messages.push(warnMsg);
    appendMessageEl('assistant', warnMsg.content, null, null, false);
    saveState();
    return;
>>>>>>> d067ccc9ca8864110023ec9f0ab778e1e31b2ee8
  }
  function persist(){
    saveTimer=null;
    if(state.chats.includes(chat)) dbPutChat(chat).catch(()=>toast('Ошибка сохранения чата','error'));
  }
  try {
    const {response,used}=await postCompletion(settings,messages,controller.signal,backup=>{
      msg.model=backup.model;
      msg.effort=backup.effort;
      msg.fallback=true;
      status.textContent='Лимит бесплатных запросов · Платный резерв '+findModel(backup.model).name;
    });
    const result=await readCompletion(response,text=>{
      controller.signal.throwIfAborted();
      msg.content+=text;
      status.remove();
      if(!paintTimer) paintTimer=setTimeout(paint,65);
      if(!saveTimer) saveTimer=setTimeout(persist,650);
    },thought=>{
      controller.signal.throwIfAborted();
      status.textContent='Модель размышляет…';
      if(!used.showReason) return;
      msg.reasoning=(msg.reasoning||'')+thought;
      status.remove();
      if(!paintTimer) paintTimer=setTimeout(paint,90);
      if(!saveTimer) saveTimer=setTimeout(persist,650);
    });
    controller.signal.throwIfAborted();
    if(used.provider==='deepseek' && CONFIG.apiKey_deepseek) maybeRefreshBalance();
    msg.actualModel=result.actualModel;
    msg.finish_reason=result.finish;
    msg.status=result.finish==='length'?'length':'done';
    if(result.usage){
      const u=result.usage;
      const cost=used.provider==='deepseek'?calcCost(used.model,u.prompt_tokens||0,u.completion_tokens||0):0;
      msg.cost=(msg.cost||0)+cost;
      sessionSpent+=cost;
      const usage={...u};
      for(const key of ['prompt_tokens','completion_tokens','total_tokens']){
        usage[key]=(Number(msg.usage?.[key])||0)+(Number(u[key])||0);
      }
      msg.usage=usage;
      renderBalanceBox();
    }
  } catch(err){
    msg.status=controller.signal.aborted?'stopped':'error';
    if(msg.status==='error') msg.error=err.message || 'Ошибка соединения';
  } finally {
    clearTimeout(paintTimer); clearTimeout(saveTimer);
    status.remove();
    msg.ts=Date.now();
    if(currentAbort===controller){
      currentAbort=null; isStreaming=false; refreshControls();
    }
    if(!controller.signal.aborted) persist();
    if(state.activeId===chat.id && state.chats.includes(chat)){
      const idx=chat.messages.indexOf(msg);
      const current=$messages.querySelector(`.msg[data-idx="${idx}"]`);
      if(current){
        current.dataset.status=msg.status;
        current.classList.toggle('no-answer',!msg.content);
        const b=current.querySelector('.bubble');
        b.querySelector('.content').innerHTML=renderMarkdownSafe(msg.content);
        b.querySelector('.msg-meta')?.remove();
        showReasoning(b,msg);
        appendMsgMeta(b,msg);
      }
      updateStorageStatus(); Navigation.refresh();
      if(autoScroll) scrollToBottomStable();
    }
  }
}
