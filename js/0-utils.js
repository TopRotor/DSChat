// ============================================================
// 0-utils.js — базовые утилиты. Ничего не знает о других файлах.
// Грузится ПЕРВЫМ.
// ============================================================

// --- DOM ---
function $(id){ return document.getElementById(id); }
function $$(sel, root){ return Array.from((root || document).querySelectorAll(sel)); }
function el(tag, cls, html){
  const n = document.createElement(tag);
  if(cls) n.className = cls;
  if(html !== undefined) n.innerHTML = html;
  return n;
}

// --- Строки / HTML ---
function esc(s){
  return String(s ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function uid(){
  return Date.now().toString(36) + Math.random().toString(36).slice(2,8);
}

// --- Числа ---
function fmtMoney(n){
  if(!isFinite(n)) return '—';
  return '$' + Number(n).toFixed(2);
}
function fmtNum(n){
  if(!isFinite(n)) return '—';
  return Number(n).toLocaleString('ru-RU');
}
function fmtBytes(b){
  if(!b) return '0 B';
  const u = ['B','KB','MB','GB'];
  let i = 0; while(b >= 1024 && i < u.length-1){ b/=1024; i++; }
  return b.toFixed(b < 10 && i > 0 ? 1 : 0) + ' ' + u[i];
}

// --- Функции ---
function debounce(fn, ms){
  let t; return function(...a){ clearTimeout(t); t = setTimeout(()=>fn.apply(this,a), ms); };
}
function throttle(fn, ms){
  let last = 0, t;
  return function(...a){
    const now = Date.now();
    if(now - last >= ms){ last = now; fn.apply(this,a); }
    else { clearTimeout(t); t = setTimeout(()=>{ last=Date.now(); fn.apply(this,a); }, ms-(now-last)); }
  };
}

// --- Токены (очень грубая оценка, но стабильная) ---
function estimateTokens(text){
  if(!text) return 0;
  // ~4 символа на токен для англ., ~2 для кириллицы — берём среднее
  return Math.ceil(String(text).length / 3);
}

// --- Тост (небольшой, чтобы не тянуть целый модуль) ---
function toast(msg, type){
  let host = document.getElementById('toastHost');
  if(!host){
    host = document.createElement('div');
    host.id = 'toastHost';
    host.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:9999;display:flex;flex-direction:column;gap:8px;pointer-events:none;';
    document.body.appendChild(host);
  }
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText =
    'pointer-events:auto;background:' +
    (type === 'error' ? '#7f1d1d' : type === 'warn' ? '#78350f' : '#1e3a1e') +
    ';color:#fff;padding:10px 16px;border-radius:8px;font-size:13px;' +
    'box-shadow:0 4px 16px rgba(0,0,0,.4);opacity:0;transition:opacity .2s;';
  host.appendChild(t);
  requestAnimationFrame(()=>{ t.style.opacity = '1'; });
  setTimeout(()=>{ t.style.opacity = '0'; setTimeout(()=>t.remove(), 250); }, 2600);
}

console.log('[0-utils] ok');
