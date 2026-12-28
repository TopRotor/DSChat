// ============================================================
// 11. МОДАЛКИ (настройки / изображение / превью / контекст) + МЕНЮ «⋯»
// ============================================================

/* ============================================================
   МЕНЮ «⋯» В ФУТЕРЕ САЙДБАРА
   ============================================================ */
function toggleSbMenu(force){
  const menu = document.getElementById('sbMenu');
  const btn = document.getElementById('moreBtn');
  if(!menu || !btn) return;
  const willOpen = (force === undefined) ? !menu.classList.contains('visible') : !!force;
  if(willOpen){
    menu.classList.add('visible');
    btn.classList.add('active');
  } else {
    menu.classList.remove('visible');
    btn.classList.remove('active');
  }
}

function closeSbMenu(){
  toggleSbMenu(false);
}

// ============================================================
// НАСТРОЙКИ
// ============================================================
let selectedCloud=DEFAULT_MODEL_ID;
function settingsTab(name){
  $$('#settingsForm [data-page]').forEach(n=>n.hidden=n.dataset.page!==name);
  $$('#settingsForm [data-tab]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.tab===name)));
  document.querySelector('.setting-scroll').scrollTop=0;
}
function settingsState(){
  const provider=$('cfgPreset').value, cloud=provider==='deepseek', free=provider==='openrouter';
  const backup=free && $('cfgFallback').value!=='off';
  document.querySelector('[data-tab=backup]').hidden=!free;
  $('dsConnect').hidden=$('pricePanel').hidden=!cloud && !backup;
  $('dsConnectTitle').textContent=cloud?'DeepSeek API':'Резерв · DeepSeek API';
  $('freeConnect').hidden=!free;
  $('localConnect').hidden=cloud || free;
  $('keyHelp').hidden=!cloud && !free;
  $('cloudModels').hidden=!cloud;
  $('freeModels').hidden=!free;
  $('localModels').hidden=provider!=='ollama';
  $$('#cloudModels button').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.model===selectedCloud)));
  $('providerInfo').textContent=cloud?'Обе модели поддерживают размышления. Контекст до 1 млн токенов.':
    free?($('cfgFreeModel').value===FREE_MODEL_ID?'Автовыбор может использовать любую совместимую бесплатную модель. ':'')+
      'Запрос и вложения получат OpenRouter и выбранный провайдер.':
    'Для локального запуска задайте адрес сервера и список моделей в «Подключениях».';
  $('generation').hidden=!cloud && !backup;
  $('tempRow').hidden=!cloud || $('cfgEffort').value!=='off';
  $('detailRow').hidden=!backup && (!cloud || selectedCloud!==DEFAULT_MODEL_ID);
  $('effortHelp').textContent=free?'Эти параметры относятся к резервному DeepSeek.':
    ({off:'Ответ без отдельного этапа размышлений.',low:'Короткие размышления для простых вопросов.',high:'Подходит для анализа документов и кода.',max:'Больше времени и токенов для сложных задач.'})[$('cfgEffort').value];
  $('backupFields').hidden=$('cfgFallback').value==='off';
}
function freeOptions(id,available){
  const models=MODELS.filter(m=>m.provider==='openrouter' && (!available || m.id===id ||
    m.id===FREE_MODEL_ID || available.some(row=>row.id===m.id)));
  $('cfgFreeModel').replaceChildren(...models.map(m=>new Option(m.id===FREE_MODEL_ID?'Автовыбор · OpenRouter Free':
      m.name+(m.vision?' · с фото':' · текст'),m.id)));
  $('cfgFreeModel').value=models.some(m=>m.id===id)?id:FREE_MODEL_ID;
}
function localOptions(id){
  const ids=$('cfgModels').value.split(',').map(s=>s.trim()).filter(Boolean);
  if(!ids.length && findModel(id)?.provider==='ollama') ids.push(id);
  $('cfgLocal').replaceChildren(...ids.map(s=>new Option(s,s)));
  if(!ids.length) $('cfgLocal').add(new Option('Задайте модели в «Подключениях»',''));
  $('cfgLocal').disabled=!ids.length;
  if(ids.includes(id)) $('cfgLocal').value=id;
}
function openSettings(tab){
  const chat=getActiveChat();
  if(!chat) return;
  $('cfgPreset').value=getProviderFor(chat);
  selectedCloud=chat.model===PRO_MODEL_ID?PRO_MODEL_ID:DEFAULT_MODEL_ID;
  $('cfgUrl').value=getEndpoint(DEFAULT_MODEL_ID);
  $('cfgKey').value=getApiKey(DEFAULT_MODEL_ID);
  $('openWallet').disabled=false;
  renderBalanceBox();
  $('cfgFreeKey').value=getApiKey(FREE_MODEL_ID);
  $('cfgLocalUrl').value=getEndpoint('llava:latest');
  $('cfgModels').value=CONFIG.ollamaModels.join(', ');
  localOptions(chat.model);
  freeOptions(chat.model);
  $('discoverInfo').textContent='Наличие моделей зависит от текущего каталога OpenRouter.';
  $('cfgTemp').value=chat.temperature ?? 0.7;
  $('cfgEffort').value=chat.effort || 'off';
  $('cfgTokens').value=chat.maxTokens || '';
  $('cfgReason').checked=chat.showReason!==false;
  $('cfgDefault').checked=false;
  $('moreGeneration').open=false;
  $('dsAddress').open=false;
  $('pricePanel').open=false;
  $('cfgDetail').value=chat.detail||'auto';
  $('cfgFallback').value=CONFIG.fallback;
  $('cfgBackupModel').value=CONFIG.backupModel;
  $('cfgPrices').value=Object.entries(CONFIG.prices).map(([m,p])=>m+':'+(p.in??p.prompt??0)+':'+(p.out??p.completion??0)).join(', ');
  $('settingsError').hidden=true;
  settingsTab(typeof tab==='string'?tab:'model');
  settingsState();
  $('settingsModal').classList.add('show');
  document.querySelector('.setting-tabs [aria-pressed=true]').focus();
}
function closeSettings(){
  $('settingsModal').classList.remove('show');
  $('cfgKey').value=$('cfgFreeKey').value='';
}
function settingsError(text,tab){
  settingsTab(tab);
  $('settingsError').hidden=false;
  $('settingsError').textContent=text;
}
async function saveSettings(e){
  e.preventDefault();
  const provider=$('cfgPreset').value;
  const model=provider==='ollama'?$('cfgLocal').value:provider==='deepseek'?selectedCloud:$('cfgFreeModel').value;
  const ids=$('cfgModels').value.split(',').map(s=>s.trim()).filter(Boolean);
  if(provider==='ollama' && (!model || (ids.length && !ids.includes(model)))){
    return settingsError('Загрузите список моделей или введите их названия через запятую.','keys');
  }
  if(ids.some(id=>isFreeDeepSeek(id) || MODELS.some(m=>m.id===id && m.provider!=='ollama'))){
    return settingsError('Укажите локальное имя с тегом, отличное от облачной модели.','keys');
  }
  const addr=$('cfgUrl').value.trim().replace(/\/+$/,''), local=$('cfgLocalUrl').value.trim().replace(/\/+$/,'');
  try{
    for(const url of [addr,local]){
      const u=new URL(url);
      if(!['http:','https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw Error();
    }
  } catch { return settingsError('Проверьте адреса DeepSeek и Ollama.','keys'); }
  const key=cleanApiKey($('cfgKey').value), freeKey=cleanApiKey($('cfgFreeKey').value);
  if(key && key===freeKey) return settingsError('Для OpenRouter и DeepSeek нужны разные ключи.','keys');
  const fallback=provider!=='openrouter' && (!key || !freeKey)?'off':$('cfgFallback').value;
  if(fallback!=='off' && (!key || !freeKey)) return settingsError('Для платного резерва укажите оба ключа.','keys');
  if(key && new URL(addr).origin!==new URL(getEndpoint(DEFAULT_MODEL_ID)).origin &&
     !confirm('Использовать ключ DeepSeek и отправлять запросы на '+addr+'?')) return;
  const prefs={model,effort:$('cfgEffort').value,showReason:$('cfgReason').checked,
    maxTokens:$('cfgTokens').value===''?null:Number($('cfgTokens').value),detail:$('cfgDetail').value,
    temperature:$('cfgTemp').value===''?0.7:Number($('cfgTemp').value)};
  if(provider==='deepseek' && prefs.effort==='off' && (prefs.temperature<0 || prefs.temperature>2 || $('cfgTemp').validity.badInput)){
    return settingsError('Укажите температуру от 0 до 2.','model');
  }
  if($('cfgTokens').validity.badInput || prefs.maxTokens!==null && (!Number.isInteger(prefs.maxTokens) || prefs.maxTokens<1 || prefs.maxTokens>384000)){
    return settingsError('Лимит ответа должен быть от 1 до 384 000 токенов.','model');
  }
  const chat=getActiveChat();
  const applyDefault=$('cfgDefault').checked;
  const prices=parsePricesText($('cfgPrices').value);
  const btn=$('settingsForm').querySelector('.primary');
  btn.disabled=true;
  try {
    const newAccount=key!==getApiKey(DEFAULT_MODEL_ID) || addr!==getEndpoint(DEFAULT_MODEL_ID);
    await saveConnections({apiKey:key,apiKey_deepseek:key,apiKey_openrouter:freeKey,
      baseUrl_deepseek:addr,baseUrl_ollama:local,fallback,backupModel:$('cfgBackupModel').value,
      provider:applyDefault?provider:getActiveProvider()});
    if(newAccount) resetBalance();
    CONFIG.ollamaModels=ids;
    CONFIG.ollamaKnown=[...new Set([...CONFIG.ollamaKnown,...ids])];
    registerOllamaModels(ids);
    CONFIG.prices={...CONFIG.prices,...prices};
    if(applyDefault) CONFIG.defaults={...prefs};
    saveConfig(CONFIG);
    Object.assign(chat,prefs);
    await dbPutChat(chat);
    initModels(chat.model);
    closeSettings();
    if(key && provider!=='ollama' && !balanceState.busy) refreshBalance();
  } catch {settingsError('Не удалось сохранить настройки в браузере.','keys');}
  finally {btn.disabled=false;}
}
function bindSettings(){
  $('settingsForm').noValidate=true;
  $('settingsForm').onsubmit=saveSettings;
  $('discoverFree').onclick=async()=>{
    const btn=$('discoverFree'), label=$('discoverInfo');
    btn.disabled=true;
    label.textContent='Проверяю каталог…';
    try {
      const models=await discoverFreeModels();
      freeOptions($('cfgFreeModel').value,models);
      label.textContent=models.length?'Доступно моделей DeepSeek — '+models.length+'. Выберите модель в списке.':
        'Бесплатных DeepSeek в каталоге сейчас нет. Автовыбор может использовать другие модели.';
      settingsState();
    } catch { label.textContent='Не удалось проверить каталог. Проверьте соединение и повторите попытку.'; }
    finally {btn.disabled=false;}
  };
  $('cfgPreset').onchange=()=>{
    $('cfgDefault').checked=$('cfgPreset').value!==getProviderFor(getActiveChat());
    $('settingsError').hidden=true;
    settingsState();
  };
  $('cfgKey').oninput=()=>{
    const same=cleanApiKey($('cfgKey').value)===getApiKey(DEFAULT_MODEL_ID);
    $('openWallet').disabled=!same;
    if(same) renderBalanceBox();
    else {
      $('grantInfo').hidden=false;
      $('grantInfo').textContent='После сохранения чат обновит баланс для нового ключа.';
    }
  };
  $('cfgFreeModel').onchange=$('cfgFallback').onchange=$('cfgEffort').onchange=settingsState;
  $('cfgModels').oninput=()=>localOptions($('cfgModels').value.trim()?$('cfgLocal').value:'');
  for(const b of $$('.setting-tabs button')) b.onclick=()=>settingsTab(b.dataset.tab);
  for(const b of $$('#cloudModels button')) b.onclick=()=>{selectedCloud=b.dataset.model;settingsState();};
  $('loadModels').onclick=async()=>{
    const addr=$('cfgLocalUrl').value.trim(), btn=$('loadModels');
    btn.disabled=true;
    const list=await fetchModels(addr,'');
    btn.disabled=false;
    if(addr!==$('cfgLocalUrl').value.trim()) return;
    if(!list.length) return settingsError('Список не загружен. Проверьте адрес или введите модели вручную.','keys');
    $('settingsError').hidden=true;
    $('cfgModels').value=list.map(m=>m.id).join(', ');
    localOptions($('cfgLocal').value);
  };
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && $('settingsModal').classList.contains('show')) closeSettings();});
}


function openImg(src){
  const pic   = $('imgModalPic');
  const modal = $('imgModal');
  if(!pic || !modal) return;
  pic.src = src;
  modal.classList.add('show');
}

function closeImg(){
  const pic   = $('imgModalPic');
  const modal = $('imgModal');
  if(modal) modal.classList.remove('show');
  if(pic)   pic.src = '';
}

// ============================================================
// ПРЕВЬЮ HTML
// ============================================================
function openPreview(name, html){
  const nameEl = $('previewName');
  if(nameEl) nameEl.textContent = name;

  const allowJs = $('allowJs');
  if(allowJs) allowJs.checked = false;

  const frame = $('previewFrame');
  if(!frame) return;
  frame.setAttribute('sandbox', '');
  frame.srcdoc = html;

  const modal = $('previewModal');
  if(modal) modal.classList.add('show');
}

function closePreview(){
  const modal = $('previewModal');
  if(modal) modal.classList.remove('show');
  const frame = $('previewFrame');
  if(frame) frame.srcdoc = '';
}

function reloadPreview(){
  const frame = $('previewFrame');
  if(!frame) return;
  const html = frame.srcdoc;
  frame.srcdoc = '';
  setTimeout(() => { frame.srcdoc = html; }, 50);
}

/* Инициализация переключателя JS в превью — один раз */
function initPreviewJsToggle(){
  const cb = $('allowJs');
  const frame = $('previewFrame');
  if(!cb || !frame) return;
  if(cb._bound) return;
  cb._bound = true;

  cb.addEventListener('change', () => {
    if(cb.checked){
      frame.setAttribute('sandbox', 'allow-scripts');
    } else {
      frame.setAttribute('sandbox', '');
    }
    reloadPreview();
  });
}

// ============================================================
// КОНТЕКСТ
// ============================================================

/* Делегированный обработчик — навешивается ОДИН раз */
let _ctxLiveBound = false;
function bindCtxLive(){
  if(_ctxLiveBound) return;
  const modal = $('contextModal');
  if(!modal) return;
  _ctxLiveBound = true;

  const live = () => {
    const chatNow = (typeof getActiveChat === 'function')
      ? getActiveChat()
      : (typeof state !== 'undefined' ? state.chats.find(x => x.id === state.activeId) : null);
    if(!chatNow) return;

    // показать/скрыть custom-блок
    const customBlock = $('ctxCustom');
    const modeVal = $('ctxMode')?.value || 'normal';
    if(customBlock){
      customBlock.style.display = (modeVal === 'custom') ? 'block' : 'none';
    }

    // черновик — не трогаем state
    const draftCtx = {
      mode:      modeVal,
      depth:     parseInt($('ctxDepth')?.value, 10) || 10,
      trimFiles: !!$('ctxTrimFiles')?.checked,
      dropImages:!!$('ctxDropImages')?.checked,
      showUsage: !!$('ctxShowUsage')?.checked
    };
    const draft = Object.assign({}, chatNow, { context: draftCtx });

    if(typeof updateCtxStats    === 'function') updateCtxStats(draft);
    if(typeof updateCtxEstimate === 'function') updateCtxEstimate(draft);
  };

  modal.addEventListener('change', live);
  modal.addEventListener('input',  live);
}

function openContext(){
  const chat = (typeof getActiveChat === 'function')
    ? getActiveChat()
    : (typeof state !== 'undefined' ? state.chats.find(c => c.id === state.activeId) : null);
  if(!chat) return;

  const c = chat.context || {};

  const modeEl  = $('ctxMode');
  const depthEl = $('ctxDepth');
  if(modeEl)  modeEl.value  = c.mode  || 'normal';
  if(depthEl) depthEl.value = c.depth || 10;

  const trimEl   = $('ctxTrimFiles');
  const dropEl   = $('ctxDropImages');
  const usageEl  = $('ctxShowUsage');
  if(trimEl)  trimEl.checked  = !!c.trimFiles;
  if(dropEl)  dropEl.checked  = !!c.dropImages;
  if(usageEl) usageEl.checked = !!c.showUsage;

  const customBlock = $('ctxCustom');
  if(customBlock) customBlock.style.display = (c.mode === 'custom') ? 'block' : 'none';

  if(typeof updateCtxStats    === 'function') updateCtxStats(chat);
  if(typeof updateCtxEstimate === 'function') updateCtxEstimate(chat);

  const modal = $('contextModal');
  if(modal) modal.classList.add('show');

  // Обработчики — один раз на всю жизнь
  bindCtxLive();
}

function closeContext(){
  const modal = $('contextModal');
  if(modal) modal.classList.remove('show');
}

/* ============================================================
   СТАТИСТИКА КОНТЕКСТА — под текущий HTML:
     <b id="ctxStats">—</b>
     <b id="ctxEstimate">—</b>
   ============================================================ */

function updateCtxStats(chat){
  const el = document.getElementById('ctxStats');
  if(!el || !chat) return;

  const ctxMsgs = buildContextMessages(chat);
  el.textContent = ctxMsgs.length + ' из ' + chat.messages.length;

}

function updateCtxEstimate(chat){
  const el = document.getElementById('ctxEstimate');
  if(!el || !chat) return;

  const payload = buildPayload(chat);
  const chars=payload.reduce((total,m)=>total+messageText(m.content).length,0);
  const extra=payload[0]?.role==='system' ? ' · с общими записями' : '';
  el.textContent = payload.length+' сообщ. · ≈ '+fmtNum(Math.ceil(chars/3))+' токенов текста'+extra;

}

// ============================================================
// СОХРАНЕНИЕ КОНТЕКСТА
// ============================================================
function saveContext(){
  const chat = (typeof getActiveChat === 'function')
    ? getActiveChat()
    : (typeof state !== 'undefined' ? state.chats.find(c => c.id === state.activeId) : null);

  if(!chat){ closeContext(); return; }

  const mode      = $('ctxMode')?.value || 'normal';
  const depth     = parseInt($('ctxDepth')?.value, 10) || 10;
  const trimFiles = !!$('ctxTrimFiles')?.checked;
  const dropImages= !!$('ctxDropImages')?.checked;
  const showUsage = !!$('ctxShowUsage')?.checked;

  chat.context = {
    mode,
    depth,
    trimFiles,
    dropImages,
    showUsage
  };

  if(typeof saveState        === 'function') saveState();
  if(typeof updateContextBtn === 'function') updateContextBtn();
  if(typeof updateHeader     === 'function') updateHeader();

  $messages.querySelectorAll('.ai-msg').forEach(node=>{
    const msg=chat.messages[Number(node.dataset.idx)];
    const bubble=node.querySelector('.bubble');
    bubble.querySelector('.msg-meta')?.remove();
    if(msg && msg.status!=='streaming') appendMsgMeta(bubble,msg);
  });
  closeContext();
}

// ============================================================
// ИНИЦИАЛИЗАЦИЯ (вызывается из 14-init.js)
// ============================================================
function initModals(){
  // #allowJs — один раз
  initPreviewJsToggle();

  // Делегирование для контекста — один раз
  bindCtxLive();
}
