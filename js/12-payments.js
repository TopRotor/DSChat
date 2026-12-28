// ============================================================
// 12. ПЛАТЕЖИ / БАЛАНС / ЦЕНЫ
// Считает стоимость запросов, показывает баланс, рисует мета под сообщениями
// Зависит от: 1-config.js (CONFIG.prices), 2-state.js (sessionSpent, currentBalance, lastBalanceRefresh)
// ============================================================

/* ---------- Цены ---------- */
function getPriceFor(model){
  if(!model) return null;
  const prices = (CONFIG && CONFIG.prices) || null;
  if(!prices) return null;

  // В DEFAULT_CONFIG цены хранятся как { in, out }, в старых конфигах
  // могли сохраняться как { prompt, completion } — поддерживаем оба вида.
  const p = prices[model] || prices[normalizeModelId(model)] || null;
  if(!p) return null;

  const prompt     = (p.in  != null) ? p.in  : (p.prompt     != null ? p.prompt     : 0);
  const completion = (p.out != null) ? p.out : (p.completion != null ? p.completion : 0);

  return {
    prompt: Number(prompt) || 0,
    completion: Number(completion) || 0
  };
}

function calcCost(model, promptTokens, completionTokens){
  const p = getPriceFor(model);
  if(!p) return 0;
  return (promptTokens * p.prompt + completionTokens * p.completion) / 1_000_000;
}

/* Баланс аккаунта и оценка затрат считаются раздельно.
   В истории суммы всегда в USD, пересчёт происходит только при показе. */
const balanceState={rows:[],busy:false,request:0,error:'',updated:0};
const fxState={rates:{USD:1},date:'',checked:0,busy:false,error:''};
const fxCacheKey='dschat.fx.USD';
function validMoney(value){
  return (typeof value==='number' || typeof value==='string' && value.trim()!=='') && Number.isFinite(Number(value));
}
function parseBalances(data){
  const rows=Array.isArray(data?.balance_infos)?data.balance_infos:[data];
  return rows.filter(r=>validMoney(r?.total_balance) && ['USD','CNY'].includes(r.currency || 'USD'))
    .map(r=>({currency:r.currency || 'USD',total:Number(r.total_balance),
      grant:validMoney(r.granted_balance)?Number(r.granted_balance):null,
      topup:validMoney(r.topped_up_balance)?Number(r.topped_up_balance):null}));
}
function walletRow(){
  const rows=balanceState.rows;
  return rows.find(r=>r.currency===CONFIG.currency) || rows.find(r=>r.total>0) || rows[0];
}
function money(value,currency){
  const n=Math.abs(value);
  const digits=n && n<0.01?Math.min(8,Math.max(4,1-Math.floor(Math.log10(n)))):n && n<1?4:2;
  const amount=value.toFixed(digits);
  return currency==='USD'?'$'+amount:amount+' '+currency;
}
function displayAmount(value,from,estimate=false){
  const target=CONFIG.currency==='auto'?from:CONFIG.currency;
  const rates=fxState.rates;
  const converted=from!==target && rates[from]>0 && rates[target]>0;
  const amount=converted?value*rates[target]/rates[from]:value;
  return (estimate || converted?'≈ ':'')+money(amount,converted?target:from);
}
function refreshCostLabels(){
  for(const label of document.querySelectorAll('.cost-label')){
    label.textContent=displayAmount(Number(label.dataset.usd),'USD',true);
  }
}
function useRates(snapshot){
  const rates=snapshot?.rates;
  if(!rates || ![rates.CNY,rates.JPY].every(n=>Number.isFinite(n) && n>0) ||
     !/^\d{4}-\d\d-\d\d$/.test(snapshot.date) || !Number.isFinite(snapshot.checked)) return false;
  fxState.rates={USD:1,CNY:rates.CNY,JPY:rates.JPY};
  fxState.date=snapshot.date;
  fxState.checked=snapshot.checked;
  return true;
}
function needsRates(){
  return CONFIG.currency==='CNY' || CONFIG.currency==='JPY' ||
    CONFIG.currency==='USD' && walletRow()?.currency==='CNY';
}
async function refreshRates(force=false){
  if(!needsRates() || fxState.busy || (!force && Date.now()-fxState.checked<86400000)) return;
  fxState.busy=true;
  fxState.error='';
  renderBalanceBox();
  try{
    // Только названия валют. Ключ, история и суммы не передаются.
    const response=await fetch('https://api.frankfurter.dev/v2/rates?base=USD&quotes=JPY,CNY',{
      signal:AbortSignal.timeout(9000),credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'
    });
    if(!response.ok) throw Error();
    const data=await response.json();
    const rows=['JPY','CNY'].map(code=>data.find(x=>x.base==='USD' && x.quote===code));
    const snapshot={date:rows.map(r=>r.date).sort()[0],checked:Date.now(),
      rates:{JPY:rows[0].rate,CNY:rows[1].rate}};
    if(!useRates(snapshot)) throw Error();
    try {localStorage.setItem(fxCacheKey,JSON.stringify(snapshot));}catch{}
  } catch {
    fxState.error=fxState.date?'Не удалось обновить курс. Используется сохранённый.':'Курс недоступен. Суммы показаны в исходной валюте.';
  } finally {
    fxState.busy=false;
    renderBalanceBox();
    refreshCostLabels();
  }
}
function renderBalanceBox(){
  const b=balanceState, box=$('balanceBox'), row=walletRow();
  currentBalance=row?.total ?? null;
  const amount=row?displayAmount(row.total,row.currency):b.busy?'…':b.error?'Ошибка':'Баланс';
  const updated=b.updated?new Date(b.updated).toLocaleTimeString('ru-RU'):'';
  const status=b.busy?'Запрашиваю баланс…':b.error || (updated?'Обновлено в '+updated:'Для запроса нужен сохранённый ключ DeepSeek.');
  $('balanceVal').textContent=amount+(b.error && row?' !':'');
  box.classList.toggle('loading',b.busy);
  box.classList.toggle('failed',!!b.error);
  box.title='Нажмите для обновления. Удерживайте для просмотра деталей. '+status;
  box.setAttribute('aria-label','Обновить баланс DeepSeek · '+amount+' · '+status+' · Для подробностей нажмите Alt и стрелку вниз');
  $('walletAmount').textContent=row?amount:'—';
  $('walletStatus').textContent=status+(b.error && updated?' Последние данные на '+updated+'.':'');
  $('walletStatus').classList.toggle('failed',!!b.error);
  const raw=b.rows.map(r=>[
    'Счёт '+money(r.total,r.currency),
    r.grant!=null?'бонусы '+money(r.grant,r.currency):'',
    r.topup!=null?'пополнения '+money(r.topup,r.currency):''
  ].filter(Boolean).join(' · ')).join('\n');
  $('walletRaw').textContent=raw;
  $('grantInfo').hidden=!raw && !b.error;
  $('grantInfo').textContent=[b.error,raw].filter(Boolean).join(' ');
  $('spentVal').textContent=displayAmount(sessionSpent,'USD',true);
  $('fxNote').textContent=needsRates()?[fxState.busy?'Получаю курс…':fxState.error,
    fxState.date?'Курс Frankfurter за '+fxState.date+' · 1 USD = '+fxState.rates.JPY+' JPY = '+fxState.rates.CNY+' CNY':''
  ].filter(Boolean).join(' '):'Счёт показан в валюте API. Оценка затрат — в USD.';
  $('walletSettings').hidden=getProviderFor(getActiveChat())!=='deepseek' && !$('settingsModal').classList.contains('show');
  $('walletReload').disabled=b.busy || fxState.busy || !getApiKey(DEFAULT_MODEL_ID);
}
function resetBalance(){
  balanceState.request++;
  Object.assign(balanceState,{rows:[],busy:false,updated:0,error:''});
  lastBalanceRefresh=0;
  renderBalanceBox();
}
async function refreshBalance(){
  const key=getApiKey(DEFAULT_MODEL_ID);
  if(!key){resetBalance();return;}
  const b=balanceState,request=++b.request;
  b.busy=true;
  b.error='';
  lastBalanceRefresh=Date.now();
  renderBalanceBox();
  let problem='Нет ответа от API. Проверьте сеть и разрешение браузера на доступ к DeepSeek.';
  try {
    const endpoint=new URL(getEndpoint(DEFAULT_MODEL_ID));
    if(endpoint.origin!=='https://api.deepseek.com'){
      problem='Для этого адреса баланс недоступен. Проверьте адрес API в подключениях DeepSeek.';
      throw Error();
    }
    const response=await fetch('https://api.deepseek.com/user/balance',{
      headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(12000),
      redirect:'error',credentials:'omit',cache:'no-store'
    });
    if(!response.ok){
      problem=({401:'Ключ DeepSeek отклонён. Проверьте его в подключениях.',
        403:'Доступ к балансу запрещён. Проверьте разрешения ключа.',
        429:'Слишком много запросов. Повторите позже.'})[response.status] || 'Сервис не вернул баланс.';
      problem+=' (HTTP '+response.status+')';
      throw Error();
    }
    problem='В ответе DeepSeek нет корректной суммы баланса.';
    const rows=parseBalances(await response.json());
    if(!rows.length) throw Error();
    if(request!==b.request) return;
    b.rows=rows;
    b.updated=Date.now();
    refreshRates();
  } catch(err){
    if(request===b.request) b.error=err.name==='TimeoutError'?'Время ожидания баланса истекло. Попробуйте ещё раз.':problem;
  } finally {
    if(request===b.request){
      b.busy=false;
      renderBalanceBox();
    }
  }
}
function bindBalance(){
  const dialog=$('wallet'), selector=$('currencySelect');
  selector.value=CONFIG.currency;
  try {useRates(JSON.parse(localStorage.getItem(fxCacheKey)));}catch{}
  selector.onchange=()=>{
    CONFIG.currency=selector.value;
    saveConfig(CONFIG);
    renderBalanceBox();
    refreshCostLabels();
    refreshRates();
  };
  $('walletReload').onclick=()=>{refreshRates(true);refreshBalance();};
  $('walletClose').onclick=()=>dialog.close();
  $('walletSettings').onclick=()=>{
    dialog.close();
    if(!$('settingsModal').classList.contains('show')){
      openSettings('keys');
    }
    $('cfgKey').focus();
  };
  const box=$('balanceBox');
  function openDetails(){
    if(dialog.open) return;
    dialog.showModal();
    renderBalanceBox();
    if(!balanceState.busy && !balanceState.error) maybeRefreshBalance();
    refreshRates();
  }
  $('openWallet').onclick=openDetails;
  // Один жест даёт одно действие, даже если браузер создаёт click после удержания.
  let press=null, suppressClick=false;
  function endPress(cancelled=false){
    if(!press) return;
    clearTimeout(press.timer);
    press=null;
    if(cancelled) suppressClick=true;
  }
  box.addEventListener('pointerdown',e=>{
    if(e.button!==0 || !e.isPrimary) return;
    endPress();
    suppressClick=false;
    press={id:e.pointerId,x:e.clientX,y:e.clientY};
    press.timer=setTimeout(()=>{
      endPress(true);
      openDetails();
    },500);
  });
  box.addEventListener('pointermove',e=>{
    if(press?.id===e.pointerId && Math.hypot(e.clientX-press.x,e.clientY-press.y)>10) endPress(true);
  });
  for(const name of ['pointerup','pointercancel','pointerleave','lostpointercapture']){
    box.addEventListener(name,e=>{
      if(press?.id===e.pointerId) endPress(name!=='pointerup');
    });
  }
  window.addEventListener('blur',()=>endPress(true));
  box.addEventListener('contextmenu',e=>e.preventDefault());
  box.addEventListener('keydown',e=>{
    if(e.altKey && e.key==='ArrowDown'){
      e.preventDefault();
      openDetails();
    }
  });
  box.onclick=async e=>{
    if(suppressClick && e.detail!==0) return;
    if(balanceState.busy || dialog.open) return;
    await refreshBalance();
    if(balanceState.error) toast(balanceState.error,'warn');
    else if(!balanceState.busy && balanceState.rows.length) toast('Баланс обновлён');
  };
  renderBalanceBox();
  refreshCostLabels();
  if(getActiveChat() && getProviderFor(getActiveChat())!=='ollama') refreshRates();
}


/* ---------- Бейдж контекста в шапке ---------- */
function updateContextBtn(){
  const badge = document.getElementById('ctxBadge');
  if(!badge) return;
  const chat = getActiveChat();
  if(!chat || !chat.context){ badge.textContent = '∞'; return; }
  const c = chat.context;
  const map = { min:'1', normal:'6', coder:'10', full:'∞', custom: String(c.depth || 10) };
  badge.textContent = map[c.mode] || '∞';
}

/* ---------- Мета после сообщения (usage + cost) + кнопка «Продолжить» ---------- */
function appendMsgMeta(bubble, msg){
  if(!bubble || !msg) return;
  if(bubble.querySelector('.msg-meta')) return;
  const chat = getActiveChat();
  showOrigin(bubble,msg);
  const showUsage = chat?.context?.showUsage!==false;
  const u = showUsage && msg.usage;
  const needsContinue = canContinueMessage(msg);
  if(!u && !(showUsage && msg.cost) && !needsContinue) return;
  const meta = document.createElement('div');
  meta.className = 'msg-meta';

  // 1) usage / cost
  if(msg.status==='error' || msg.status==='stopped'){
    const error=el('span','reply-error');
    error.textContent=msg.status==='error' ? msg.error || 'Ошибка ответа' : 'Остановлено';
    meta.append(error);
  }
  const parts = [];
  if(u){
    parts.push('↑ ' + (u.prompt_tokens||0));
    parts.push('↓ ' + (u.completion_tokens||0));
    if(u.total_tokens) parts.push('∑ ' + u.total_tokens);
  }
  if(parts.length || showUsage && msg.cost){
    const span = document.createElement('span');
    span.className = 'msg-meta-usage';
    span.textContent = parts.join('  ·  ');
    if(showUsage && msg.cost){
      const label=el('span','cost-label');
      label.dataset.usd=msg.cost;
      label.textContent=displayAmount(msg.cost,'USD',true);
      if(parts.length) span.append('  ·  ');
      span.append(label);
    }
    meta.appendChild(span);
  }

  // 2) кнопка «Продолжить» для оборванных ответов
  if(needsContinue && chat && Array.isArray(chat.messages)){
    let idx = chat.messages.indexOf(msg);

    // fallback: если msg — «живой» объект, ещё не попавший в массив (маловероятно)
    if(idx < 0 && bubble.dataset && bubble.dataset.idx !== undefined){
      const parsed = Number(bubble.dataset.idx);
      if(Number.isInteger(parsed) && parsed >= 0) idx = parsed;
    }

    if(Number.isInteger(idx) && idx >= 0){
  const contBtn = document.createElement('button');
  contBtn.className = 'msg-continue-btn';
  contBtn.type = 'button';
  contBtn.title = 'Продолжить генерацию';
  // Иконка "play/continue" + текст
  contBtn.innerHTML = `
    <svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px;margin-right:4px;">
      <polygon points="5 3 19 12 5 21 5 3"></polygon>
    </svg>
    <span>${msg.content ? 'Продолжить' : 'Повторить'}</span>
  `;
  contBtn.dataset.chatId   = chat.id;
  contBtn.dataset.msgIndex = idx;
  
  if(parts.length){
    const sep = document.createElement('span');
    sep.className = 'msg-meta-sep';
    sep.textContent = '  ·  ';
    meta.appendChild(sep);
  }
  meta.appendChild(contBtn);
}
  }

  bubble.appendChild(meta);
}

function maybeRefreshBalance(){
  const now = Date.now();
  if(balanceState.busy || now - lastBalanceRefresh < 30000) return;
  lastBalanceRefresh = now;
  refreshBalance();
}