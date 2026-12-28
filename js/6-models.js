function getModelsList(){return MODELS.map(m=>m.id);}
function getModelObjects(){return MODELS;}

function initModels(selected){
  const chat=getActiveChat();
  if(!chat) return;
  const id=selected || chat.model;
  $modelSelect.replaceChildren();
  const provider=getProviderFor(chat);
  const models=provider==='ollama'?localModelList():MODELS.filter(m=>m.provider===provider);
  for(const model of models){
    const option=new Option(model.name,model.id);
    option.title=model.description || model.id;
    $modelSelect.add(option);
  }
  $modelSelect.setAttribute('aria-label','Модель · '+PROVIDERS[provider].name);
  if(!Array.from($modelSelect.options).some(o=>o.value===id)){
    const option=new Option(String(id || 'Выберите модель'),id);
    option.disabled=!findModel(id);
    $modelSelect.add(option);
  }
  $modelSelect.value=id;
  refreshControls();
}
function selectChatModel(id){
  const chat=getActiveChat();
  if(!chat || findModel(id)?.provider!==getProviderFor(chat)) return;
  chat.model=id;
  saveState(); initModels(id);
}
function refreshControls(){
  const chat=getActiveChat();
  if(!chat) return;
  const provider=getProviderFor(chat);
  const local=provider==='ollama', free=provider==='openrouter';
  const model=findModel(chat.model);
  const vision=isVisionModelLocal(chat.model);
  $('effortWrap').hidden=free || local;
  $('effortSelect').value=chat.effort || 'off';
  $('effortWrap').classList.toggle('on',chat.effort!=='off');
  $('main').classList.toggle('fresh',!chat.messages.length);
  const sub=$('emptySub'),project=Projects.forChat(chat);
  if(sub) sub.textContent=project ? 'Новый чат в проекте «'+project.name+'»' : '';
  const compact=window.matchMedia('(max-width: 380px)').matches;
  for(const opt of $modelSelect.options){
    const original=findModel(opt.value)?.name;
    if(original && provider==='deepseek') opt.text=compact?original.replace('DeepSeek ',''):original;
  }
  $('effortSelect').options[0].text=compact?'Выкл.':'Без раздумий';
  $modelSelect.title=model?.description || 'Выберите доступную модель';
  const hint=$('routeHint');
  hint.replaceChildren();
  const needsKey= !local && !getApiKey(chat);
  if(needsKey){
    const button=el('button');
    button.textContent='Подключить '+(free?'OpenRouter':'DeepSeek')+' →';
    button.onclick=()=>openSettings('keys');
    hint.append(button);
  } else {
    hint.textContent=free ? 'OpenRouter Free · '+({auto:'Платный резерв включён',ask:'Платный резерв с подтверждением',off:'Без платного резерва'}[CONFIG.fallback] || 'Без резерва')
      : (local?'Ollama':'DeepSeek API')+' · '+(vision?'Текст и изображения':'Только текст');
  }
  const notice=$('fileNotice');
  notice.replaceChildren();
  const conflict=pendingFiles.some(f=>f.dataUrl) && !vision;
  notice.hidden=!conflict && !loadingFiles;
  if(loadingFiles) notice.textContent='Читаю вложения…';
  else if(conflict){
    notice.textContent='Модель не принимает фото. ';
    const button=el('button');
    const compatible=Array.from($modelSelect.options).find(o=>isVisionModelLocal(o.value));
    button.textContent=provider==='deepseek'?'Выбрать Flash':compatible?'Выбрать '+compatible.text:'Настройки модели';
    button.onclick=()=>compatible?selectChatModel(compatible.value):openSettings('model');
    notice.append(button);
  }
  $('balanceBox').hidden=!getApiKey(DEFAULT_MODEL_ID);
  if(!local && currentBalance==null && !balanceState.busy && !balanceState.error && getApiKey(DEFAULT_MODEL_ID)){
    maybeRefreshBalance();
  }
  $modelSelect.disabled=$('effortSelect').disabled=isStreaming;
  updateSendBtn();
  if(conflict) $sendBtn.disabled=true;
}
