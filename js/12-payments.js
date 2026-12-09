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

function fmtUsd(v){
  if(v == null || !isFinite(v)) return '—';
  if(v === 0) return '0.00';
  if(v < 0.01) return '' + v.toFixed(4);
  if(v < 1) return '' + v.toFixed(3);
  return '' + v.toFixed(2);
}

/* ---------- Баланс ---------- */
function renderBalanceBox(){
  const b = $('balanceVal');
  const s = $('spentVal');
  if(b) b.textContent = currentBalance == null ? '—' : fmtUsd(currentBalance);
  if(s) s.textContent = sessionSpent > 0 ? fmtUsd(sessionSpent) : '0.00';
  const box = $('balanceBox');
  if(box) box.title = 'Баланс ($/¥): ' + (currentBalance == null ? '?' : fmtUsd(currentBalance)) +
                      '\nПотрачено за сессию: ' + fmtUsd(sessionSpent);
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

/* Баланс DeepSeek: /user/balance */
async function refreshBalance(){
  const activeChat = (typeof getActiveChat === 'function') ? getActiveChat() : null;
  const apiKey  = (typeof getApiKey === 'function') ? getApiKey(activeChat) : (CONFIG.apiKey || '');
  const endpoint = (typeof getEndpoint === 'function') ? getEndpoint(activeChat) : '';
  if(!apiKey) return;
  const box = $('balanceBox');
  if(box) box.classList.add('loading');
  try {
    const base = String(endpoint || '').replace(/\/+$/, '');
    // DeepSeek поддерживает /user/balance
    if(!/deepseek\.com/i.test(base)){ renderBalanceBox(); return; }
    const resp = await fetch(base + '/user/balance', {
      headers: { 'Authorization': 'Bearer ' + apiKey }
    });
    if(!resp.ok){ renderBalanceBox(); return; }
    const data = await resp.json();
    let total = null;
    if(Array.isArray(data.balance_infos)){
      total = data.balance_infos.reduce((sum, b) => sum + Number(b.total_balance || 0), 0);
    } else if(data.total_balance != null){
      total = Number(data.total_balance);
    }
    currentBalance = isFinite(total) ? total : null;
  } catch(e){
    console.warn('balance:', e);
  } finally {
    if(box) box.classList.remove('loading');
    renderBalanceBox();
  }
}

/* ---------- Мета после сообщения (usage + cost) + троттлинг баланса ---------- */
/* ---------- Мета после сообщения (usage + cost) + кнопка «Продолжить» ---------- */
function appendMsgMeta(bubble, msg){
  if(!bubble || !msg) return;
  if(bubble.querySelector('.msg-meta')) return;
  const chat = getActiveChat();
  if(chat && chat.context && chat.context.showUsage === false) return;

  const u = msg.usage;
  const needsContinue = (typeof canContinueMessage === 'function') && canContinueMessage(msg);

  // если ни usage, ни cost, ни «продолжить» — мета не нужна
  if(!u && !msg.cost && !needsContinue) return;

  const meta = document.createElement('div');
  meta.className = 'msg-meta';

  // 1) usage / cost
  const parts = [];
  if(u){
    parts.push('↑ ' + (u.prompt_tokens||0));
    parts.push('↓ ' + (u.completion_tokens||0));
    if(u.total_tokens) parts.push('∑ ' + u.total_tokens);
  }
  if(msg.cost) parts.push(fmtUsd(msg.cost));

  if(parts.length){
    const span = document.createElement('span');
    span.className = 'msg-meta-usage';
    span.textContent = parts.join('  ·  ');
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
    <span>continue</span>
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
  if(now - lastBalanceRefresh < 30000) return;
  lastBalanceRefresh = now;
  refreshBalance();
}