// ============================================================
// Провайдеры, настройки по умолчанию и локальные модели.
const THEME_KEY = 'chatd_theme';

const DEFAULT_MODEL_ID = 'deepseek-flash';
const PRO_MODEL_ID = 'deepseek-v4-pro';
const FREE_MODEL_ID = 'openrouter/free';
const DEFAULT_CONFIG = {
  defaults:{model:DEFAULT_MODEL_ID,effort:'off',temperature:0.7,detail:'auto',maxTokens:null,showReason:true},
  prices: {
    'deepseek-flash': {in:0.30,out:1.20},
    'deepseek-v4-pro': {in:1.32,out:3.96}
  },
  // контекст
  ctxMode: 'normal',
  ctxDepth: 6,
  ctxTrimFiles: true,
  ctxDropImages: false,
  ctxShowUsage: true,
  // дефолт температуры (использует 10-composer)
  temperature: 0.7,
  // активный провайдер (deepseek | ollama) — задаётся в настройках
  provider: 'deepseek'
};

const MODELS = [
  {id:DEFAULT_MODEL_ID, name:'DeepSeek Flash', provider:'deepseek', vision:true, reasoning:true,context:1000000,description:'Текст и изображения'},
  {id:PRO_MODEL_ID, name:'DeepSeek V4 Pro', provider:'deepseek', vision:false, reasoning:true,context:1000000,description:'Только текст'},
  {id:FREE_MODEL_ID, name:'OpenRouter Free', provider:'openrouter', vision:true,description:'Автовыбор бесплатной модели'},
  //  Локальные (Ollama) — id = имя модели из `ollama list`
  // ═══════════════════════════════════════════════════════════
  {
    id: 'deepseek-r1:7b',
    name: 'DeepSeek R1 7B (local)',
    provider: 'ollama',
    vision: false,
    reasoning: true,
    context: 32_000,
    description: 'Локальная, ~5 ГБ, работает без интернета'
  },
  {
    id: 'deepseek-r1:14b',
    name: 'DeepSeek R1 14B (local)',
    provider: 'ollama',
    vision: false,
    reasoning: true,
    context: 32_000,
    description: 'Локальная, ~9 ГБ, умнее, но медленнее'
  },
  {
    id: 'deepseek-coder-v2:16b',
    name: 'DeepSeek Coder V2 16B (local)',
    provider: 'ollama',
    vision: false,
    reasoning: false,
    context: 32_000,
    description: 'Локальная, для кода'
  },
  {
    id: 'llama3.2:latest',
    name: 'Llama 3.2 3B (local)',
    provider: 'ollama',
    vision: false,
    reasoning: false,
    context: 32_000,
    description: 'Лёгкая локальная, быстрая'
  },
  {
    id: 'llava:latest',
    name: 'LLaVA (local, vision)',
    provider: 'ollama',
    vision: true,
    reasoning: false,
    context: 8_000,
    description: 'Локальная, понимает картинки'
  }
];

// Провайдеры — куда слать запрос
const PROVIDERS = {
  openrouter:{ name:'OpenRouter Free',baseUrl:'https://openrouter.ai/api/v1',needsKey:true },
  deepseek: {
    name: 'DeepSeek (облако)',
    baseUrl: 'https://api.deepseek.com',
    needsKey: true,
    keyHint: 'sk-... (получить на platform.deepseek.com)'
  },
  ollama: {
    name: 'Ollama (локально)',
    baseUrl: 'http://localhost:11434/v1',
    needsKey: false,
    keyHint: 'не нужен'
  }
};

const NO_VISION_MODELS = MODELS.filter(m => !m.vision).map(m => m.id);

// ============================================================
// Поиск модели по id (с нормализацией)
// ============================================================
function normalizeModelId(id){
  return String(id || '')
    .replace(/^[^/]+\//, '')
    .replace(/:latest$/, '');
}

function findModel(id){
  if(!id) return null;
  const exact=MODELS.find(m=>m.id===id);
  if(exact) return exact;
  const norm = normalizeModelId(id);
  return MODELS.find(m => m.provider==='ollama' && normalizeModelId(m.id) === norm) || null;
}

// ============================================================
// Активный провайдер — тот, что выбран в настройках (cfgPreset)
// Если не задан — определяем по модели чата, иначе deepseek
// ============================================================
function getActiveProvider(){
  if(CONFIG && CONFIG.provider && PROVIDERS[CONFIG.provider]){
    return CONFIG.provider;
  }
  return 'deepseek';
}

function setActiveProvider(provider){
  if(!PROVIDERS[provider]) return;
  CONFIG.provider = provider;
  try { saveConfig(CONFIG); } catch(_){}
}

// ============================================================
// Endpoint / ключ — по модели чата (или активному провайдеру)
// ============================================================
function getProviderFor(chat){
  const modelId = (chat && typeof chat === 'object') ? chat.model
                : (typeof chat === 'string' ? chat : null);
  const m = findModel(modelId);
  if(m && m.provider) return m.provider;
  return getActiveProvider();
}

function getEndpoint(chat){
  const provider = getProviderFor(chat);
  const override = CONFIG['baseUrl_' + provider];
  if(override && provider!=='openrouter') return override;
  return (PROVIDERS[provider] && PROVIDERS[provider].baseUrl)
      || PROVIDERS.deepseek.baseUrl;
}

function getApiKey(chat){
  const provider = getProviderFor(chat);
  const p = PROVIDERS[provider];
  if(p && p.needsKey === false) return '';
  return provider==='deepseek' ? CONFIG.apiKey_deepseek || CONFIG.apiKey || '' : CONFIG.apiKey_openrouter || '';
}

function normalizeChatModel(c){
  if(c.model==='deepseek-reasoner' && !c.effort) c.effort='high';

  if(findModel(c.model)?.provider!=='ollama' && ['deepseek-chat','deepseek-reasoner','deepseek-v4-flash','deepseek-v4-flash-vision-exp'].includes(c.model)){
    c.model=DEFAULT_MODEL_ID;
  }
  if(!['low','high','max','off'].includes(c.effort)) c.effort='off';
  return c;
}

// Список от локального сервера (или из поля настроек) сохраняется без ключей.
// Первой показываем установленную модель. Старые чаты сохраняют свой выбор.
function registerOllamaModels(ids){
  if(!Array.isArray(ids)) return;
  for(const id of ids){
    if(typeof id!=='string' || !id.trim() || MODELS.some(m=>m.id===id)) continue;
    MODELS.push({id,name:id,provider:'ollama',vision:isVisionModelLocal(id)});
  }
}
function localModelList(){
  const local=MODELS.filter(m=>m.provider==='ollama');
  const list=CONFIG.ollamaModels.map(id=>local.find(m=>m.id===id)).filter(Boolean);
  return list;
}

// Удобные «прайс-хелперы»
const DEFAULTS = {
  temperature: 0.7,
  prices: DEFAULT_CONFIG.prices
};

// ============================================================
// LocalStorage config
// ============================================================
const LS_CONFIG_KEY = 'chatd_config';

function loadConfig(){
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LS_CONFIG_KEY) || 'null'); } catch(_){}
  const base = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  if(saved && typeof saved === 'object'){
    for(const k of ['apiUrl','models','prices','ctxMode','ctxDepth',
                    'ctxTrimFiles','ctxDropImages','ctxShowUsage',
                    'temperature','provider']){
      if(saved[k] !== undefined) base[k] = saved[k];
    }
  }
  base.currency=['USD','JPY','CNY'].includes(saved?.currency)?saved.currency:'auto';
  base.freeCatalog=Array.isArray(saved?.freeCatalog)?saved.freeCatalog:[];
  base.ollamaModels=Array.isArray(saved?.ollamaModels)?saved.ollamaModels.filter(x=>typeof x==='string'):[];
  base.ollamaKnown=Array.isArray(saved?.ollamaKnown)?saved.ollamaKnown.filter(x=>typeof x==='string'):[];
  base.prices={...DEFAULT_CONFIG.prices,...base.prices};
  base.defaults={...DEFAULT_CONFIG.defaults,...saved?.defaults};
  return base;
}

function saveConfig(cfg){
  try {
    localStorage.setItem(LS_CONFIG_KEY, JSON.stringify({
      currency:cfg.currency, defaults:cfg.defaults, freeCatalog:cfg.freeCatalog, prices: cfg.prices, ollamaModels:cfg.ollamaModels, ollamaKnown:cfg.ollamaKnown,
      ctxMode: cfg.ctxMode, ctxDepth: cfg.ctxDepth,
      ctxTrimFiles: cfg.ctxTrimFiles, ctxDropImages: cfg.ctxDropImages,
      ctxShowUsage: cfg.ctxShowUsage,
      temperature: cfg.temperature,
      provider: cfg.provider
    }));
  } catch(_){}
}

// Разбор строки цен из настроек: "model:in:out, model2:in:out".
// id модели может содержать двоеточие (deepseek-r1:7b), поэтому два
// числовых хвоста отрезаем с конца, остаток — id модели.
function parsePricesText(text){
  const out = {};
  String(text == null ? '' : text).split(',').forEach(chunk => {
    const raw = chunk.trim();
    if(!raw) return;
    const parts = raw.split(':').map(s => s.trim());
    if(parts.length < 3) return;
    const outVal = Number(parts.pop().replace(',', '.'));
    const inVal  = Number(parts.pop().replace(',', '.'));
    const model  = parts.join(':').trim();
    if(!model || !isFinite(inVal) || !isFinite(outVal)) return;
    out[model] = { in: inVal, out: outVal };
  });
  return out;
}

// ============================================================
// Ключи и настройка платного резерва не экспортируются вместе с чатами.
function cleanApiKey(value){
  return String(value || '').trim().replace(/^Bearer\s+/i,'').trim();
}
async function loadApiKey(){
  const names=['apiKey','apiKey_deepseek','apiKey_openrouter','baseUrl_deepseek','baseUrl_ollama','provider','fallback','backupModel'];
  const entries=await Promise.all(names.map(async k=>[k,await dbGetMeta(k,'')]));
  Object.assign(CONFIG,Object.fromEntries(entries));
  CONFIG.apiKey_deepseek=cleanApiKey(CONFIG.apiKey_deepseek || CONFIG.apiKey);
  CONFIG.apiKey_openrouter=cleanApiKey(CONFIG.apiKey_openrouter);
  CONFIG.apiKey=CONFIG.apiKey_deepseek;
  CONFIG.fallback ||= 'off';
  CONFIG.backupModel=CONFIG.backupModel===PRO_MODEL_ID ? PRO_MODEL_ID:DEFAULT_MODEL_ID;
  if(CONFIG.provider==='ollama' && !CONFIG.ollamaKnown.includes(CONFIG.defaults.model) && findModel(CONFIG.defaults.model)?.provider!=='ollama'){
    CONFIG.defaults.model=CONFIG.ollamaModels[0] || 'deepseek-r1:7b';
  }
  return CONFIG.apiKey;
}

async function saveConnections(values){
  const db=await openDb();
  await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE_META,'readwrite');
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error);
    for(const [key,value] of Object.entries(values)) tx.objectStore(STORE_META).put({key,value});
  });
  Object.assign(CONFIG,values);
}

// ============================================================
// Динамический список моделей (OpenAI-совместимый /models)
// ============================================================
async function fetchModels(apiUrl, apiKey){
  const base = (apiUrl || '').replace(/\/+$/, '');
  if(!base) return [];
  const ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
  try {
    const headers = {};
    if(apiKey) headers['Authorization'] = 'Bearer ' + apiKey;
    const res = await fetch(base + '/models', {
      method: 'GET',
      headers,
      signal: ctrl ? ctrl.signal : undefined
    });
    if(!res.ok) { console.warn('[config] fetchModels', 'HTTP ' + res.status); return []; }
    let json = null;
    try { json = await res.json(); } catch(_){ console.warn('[config] fetchModels', 'not json'); return []; }
    const data = (json && Array.isArray(json.data)) ? json.data : [];
    return data
      .filter(m => m && typeof m.id === 'string')
      .map(m => ({
        id: m.id,
        name: m.id.replace(/:latest$/, ''),
        vision: /vision|llava|minicpm-v|qwen2?-vl/i.test(m.id)
      }));
  } catch(e){
    console.warn('[config] fetchModels', e);
    return [];
  } finally {
    if(timer) clearTimeout(timer);
  }
}

// Каталог запрашиваем только по кнопке. Учитываем только бесплатные варианты
// с явным суффиксом и нулевой ценой входа и выхода.
function isFreeDeepSeek(id){
  return typeof id==='string' && /^deepseek\/[a-z0-9._-]+:free$/.test(id);
}
function registerFreeModels(rows){
  for(const row of rows){
    if(!isFreeDeepSeek(row?.id)) continue;
    const id=row.id, vision=row.vision===true;
    const old=MODELS.find(m=>m.id===id);
    if(old && old.provider!=='openrouter') continue;
    const model={id,provider:'openrouter',vision,name:id.slice(9,-5)+' · Free',
      description:'OpenRouter · '+(vision?'Текст и изображения':'Только текст')};
    if(old) Object.assign(old,model);
    else MODELS.push(model);
  }
}
async function discoverFreeModels(){
  const response=await fetch(PROVIDERS.openrouter.baseUrl+'/models?q=deepseek',
    {signal:AbortSignal.timeout(10000),redirect:'error',credentials:'omit'});
  if(!response.ok) throw Error();
  const {data}=await response.json();
  const free=data.filter(m=>isFreeDeepSeek(m?.id) &&
    parseFloat(m.pricing?.prompt)===0 && parseFloat(m.pricing?.completion)===0)
    .map(m=>({id:m.id,vision:m.architecture?.input_modalities?.includes('image')===true}));
  registerFreeModels(free);
  // Сохраняем также прежние идентификаторы для истории. Подмена модели при
  // исчезновении из каталога могла бы передать переписку другому поставщику.
  CONFIG.freeCatalog=MODELS.filter(m=>m.provider==='openrouter' && isFreeDeepSeek(m.id))
    .map(({id,vision})=>({id,vision}));
  saveConfig(CONFIG);
  return free;
}
