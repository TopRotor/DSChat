// Снимок параметров запроса. Заголовки и ключи не попадают в историю.
function requestSettings(chat){
  const model=chat.model;
  if(!findModel(model)){
    toast('Выберите известную модель в настройках.','warn');
    return null;
  }
  const provider=getProviderFor(chat);
  if(provider==='openrouter' && model!==FREE_MODEL_ID && !isFreeDeepSeek(model)){
    toast('Выберите бесплатную модель OpenRouter.','warn'); return null;
  }
  const local=provider==='ollama';
  const key=getApiKey(chat);
  const endpoint=getEndpoint(chat).replace(/\/+$/,'');
  const loopback=/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.[\d.]+|10\.[\d.]+)(?=[:/]|$)/i.test(endpoint);
  if(!key && !local && !loopback){ openSettings('keys'); return null; }
  const headers={'Content-Type':'application/json'};
  if(key) headers.Authorization='Bearer '+key;
  const settings={model,provider,local,headers,url:endpoint+'/chat/completions',
    effort:['low','high','max'].includes(chat.effort)?chat.effort:'off',
    detail:['auto','low','original'].includes(chat.detail)?chat.detail:'auto',
    temperature:Math.min(2,Math.max(0,Number(chat.temperature??0.7))),
    maxTokens:Number.isInteger(chat.maxTokens) && chat.maxTokens>0 ? Math.min(chat.maxTokens,384000):null,
    showReason:chat.showReason!==false};
  if(provider==='openrouter' && ['ask','auto'].includes(CONFIG.fallback) && getApiKey(DEFAULT_MODEL_ID)){
    settings.fallback=CONFIG.fallback;
    settings.backup=requestSettings({...chat,model:CONFIG.backupModel===PRO_MODEL_ID?PRO_MODEL_ID:DEFAULT_MODEL_ID});
  }
  return settings;
}
function hasPhotos(messages){
  return messages.some(m=>Array.isArray(m.content) && m.content.some(p=>p.type==='image_url'));
}
function completionBody(s,messages){
  const body={model:s.model,messages,stream:true};
  if(s.maxTokens) body.max_tokens=s.maxTokens;
  if(s.provider==='deepseek'){
    body.stream_options={include_usage:true};
    const think=s.effort!=='off';
    body.thinking={type:think?'enabled':'disabled'};
    if(think) body.reasoning_effort=s.effort;
    else body.temperature=s.temperature;
    if(hasPhotos(messages)){
      if(s.model!==DEFAULT_MODEL_ID) throw new Error('Для изображений выберите Flash');
      body.messages=messages.map(m=>!Array.isArray(m.content)?m:{...m,content:m.content.map(p=>
        p.type==='image_url'?{...p,image_url:{...p.image_url,detail:s.detail}}:p)});
    }
  } else if(s.local) body.temperature=s.temperature;
  return body;
}
function encodeRequest(s,messages){
  if(s.provider==='deepseek'){
    const images=messages.flatMap(m=>Array.isArray(m.content)?m.content.filter(p=>p.type==='image_url'):[]);
    if(images.length>600) throw new Error('В запросе больше 600 изображений. Уменьшите историю.');
    if(images.length>=15 && images.some(p=>imageDimensions.get(p)>4096)){
      throw new Error('При 15 и более фото сторона ограничена 4096 пикселями. Отключите старые картинки в контексте.');
    }
  }
  const json=JSON.stringify(completionBody(s,messages));
  if(new Blob([json]).size>48*1024*1024){
    throw new Error('Запрос превышает 48 МиБ. Уберите часть вложений или отключите старые фото в контексте.');
  }
  return json;
}
async function postCompletion(settings,messages,signal,onFallback){
  const send=s=>{
    signal.throwIfAborted();
    return fetch(s.url,{method:'POST',headers:s.headers,body:encodeRequest(s,messages),signal,redirect:'error'});
  };
  const response=await send(settings);
  signal.throwIfAborted();
  // Только исходный HTTP 429 от бесплатного маршрута, до чтения каких-либо токенов.
  if(response.status!==429 || settings.provider!=='openrouter' || !settings.backup ||
      !['auto','ask'].includes(settings.fallback)) return {response,used:settings};
  const backup={...settings.backup};
  if(hasPhotos(messages)) backup.model=DEFAULT_MODEL_ID;
  if(settings.fallback==='ask' && !confirm('Лимит OpenRouter Free. Отправить этот запрос с историей, вложениями и общими записями в платный '+findModel(backup.model).name+'?')){
    return {response,used:settings};
  }
  signal.throwIfAborted();
  response.body?.cancel().catch(()=>{});
  onFallback(backup);
  return {response:await send(backup),used:backup};
}

// Этот блок выводит только данные, полученные от выбранной внешней модели.
function showReasoning(bubble,msg){
  const old=bubble.querySelector('.thinking');
  if(!msg.reasoning){old?.remove();return;}
  const block=old || el('details','thinking','<summary></summary><div></div>');
  if(!old) bubble.prepend(block);
  block.querySelector('summary').textContent=msg.status==='streaming' && !msg.content ?
    'Модель размышляет…':'Размышления модели';
  block.querySelector('div').textContent=msg.reasoning;
}
function showOrigin(bubble,msg){
  if(!msg.model) return;
  const origin=bubble.querySelector('.reply-origin') || el('div','reply-origin');
  if(!origin.isConnected && !origin.parentNode) bubble.append(origin);
  const name=findModel(msg.model)?.name || msg.model;
  origin.textContent=(msg.fallback?'Платный резерв · ':'')+name+
    (findModel(msg.model)?.provider==='openrouter' && msg.actualModel && msg.actualModel!==msg.model?' · '+msg.actualModel:'')+
    (msg.effort && msg.effort!=='off'?' · '+({low:'Низкая',high:'Высокая',max:'Максимум'})[msg.effort]:'');
  origin.classList.toggle('paid-switch',!!msg.fallback);
}
