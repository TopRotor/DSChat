// ============================================================
// 1-config.js — конфиг + IndexedDB для API-ключа
// Зависит от: 0-utils.js
// Объявляет: THEME_KEY, DEFAULT_MODEL_ID, DEFAULT_CONFIG, PRESETS,
//            MODELS, NO_VISION_MODELS, PROVIDERS,
//            findModel, getEndpoint, getApiKey, getActiveProvider,
//            isProviderConfigured, getAvailableModels,
//            loadConfig, saveConfig, parsePricesText,
//            loadApiKey, saveApiKey, clearApiKey
// НЕ объявляет: $  (это 0-utils), CONFIG (const, 2-state), state, DOM-кэш
// ============================================================

const THEME_KEY = 'chatd_theme';

const DEFAULT_MODEL_ID = 'deepseek-chat';

const DEFAULT_CONFIG = {
  prices: {
    'llama3.2:latest':   { in: 0, out: 0 },
    'deepseek-chat':     { in: 0.27, out: 1.10 },
    'deepseek-reasoner': { in: 0.55, out: 2.19 }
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

const PRESETS = {
  ollama: {
    label: 'Ollama (локально)',
    url: 'http://localhost:11434/v1',
    needsKey: false,
    dynamicModels: true,
    models: []
  },
  deepseek: {
    label: 'DeepSeek (API)',
    url: 'https://api.deepseek.com/v1',
    needsKey: true,
    dynamicModels: false,
    models: ['deepseek-chat', 'deepseek-reasoner']
  }
};

// ============================================================
//  Модели
// ============================================================
const MODELS = [
  // ═══════════════════════════════════════════════════════════
  //  DeepSeek (облако)
  // ═══════════════════════════════════════════════════════════
  {
    id: 'deepseek-chat',
    name: 'DeepSeek Chat',
    provider: 'deepseek',
    vision: false,
    reasoning: false,
    context: 64_000,
    description: 'Быстрый и дешёвый, для обычных задач'
  },
  {
    id: 'deepseek-reasoner',
    name: 'DeepSeek R1 (reasoner)',
    provider: 'deepseek',
    vision: false,
    reasoning: true,
    context: 64_000,
    description: 'С цепочкой размышлений, для сложных задач'
  },

  // ═══════════════════════════════════════════════════════════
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
  deepseek: {
    name: 'DeepSeek (облако)',
    baseUrl: 'https://api.deepseek.com/v1',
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
  const norm = normalizeModelId(id);
  return MODELS.find(m => normalizeModelId(m.id) === norm) || null;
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
  if(override) return override;
  return (PROVIDERS[provider] && PROVIDERS[provider].baseUrl)
      || PROVIDERS.deepseek.baseUrl;
}

function getApiKey(chat){
  const provider = getProviderFor(chat);
  const p = PROVIDERS[provider];
  if(p && p.needsKey === false) return '';
  return CONFIG['apiKey_' + provider] || CONFIG.apiKey || '';
}

// ============================================================
// Доступность провайдера
//   ollama — всегда "настроен" (локальная)
//   deepseek — нужен ключ ИЛИ baseUrl
// ============================================================
function isProviderConfigured(provider){
  if(!provider) return false;
  const p = PROVIDERS[provider];
  if(!p) return false;
  if(p.needsKey === false) return true;
  const hasKey = !!CONFIG['apiKey_' + provider] || !!CONFIG.apiKey;
  const hasUrl = !!CONFIG['baseUrl_' + provider];
  return hasKey || hasUrl;
}

// ============================================================
// Модели, доступные для выбора в композере
//   ФИЛЬТР: только модели активного провайдера
//   + fallback: модель текущего чата (чтобы не сломать старый чат)
// ============================================================
function getAvailableModels(chat){
  const active = getActiveProvider();

  // 1) модели активного провайдера
  let available = MODELS.filter(m => m.provider === active);

  // 2) если активный провайдер не настроен (нет ключа у deepseek) —
  //    fallback на все настроенные (чтобы не остаться с пустым списком)
  if(!available.length){
    available = MODELS.filter(m => isProviderConfigured(m.provider));
  }

  // 3) fallback: модель текущего чата всегда в списке
  const currentId = (chat && typeof chat === 'object') ? chat.model
                  : (typeof chat === 'string' ? chat : null);
  const current = findModel(currentId);

  if(current && !available.find(m => m.id === current.id)){
    return [current, ...available];
  }
  return available;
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
  return base;
}

function saveConfig(cfg){
  try {
    localStorage.setItem(LS_CONFIG_KEY, JSON.stringify({
      prices: cfg.prices,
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
// API-ключ (IndexedDB с фолбэком на localStorage)
// ============================================================
async function loadApiKey(){
  let key = '', keyDs = '', keyOl = '';
  let baseDs = '', baseOl = '', provider = '';
  try {
    if(typeof dbGetMeta === 'function'){
      key      = (await dbGetMeta('apiKey', ''))            || '';
      keyDs    = (await dbGetMeta('apiKey_deepseek', ''))   || '';
      keyOl    = (await dbGetMeta('apiKey_ollama', ''))     || '';
      baseDs   = (await dbGetMeta('baseUrl_deepseek', ''))  || '';
      baseOl   = (await dbGetMeta('baseUrl_ollama', ''))    || '';
      provider = (await dbGetMeta('provider', ''))          || '';
    } else {
      key      = localStorage.getItem('chatd_apikey')       || '';
      keyDs    = localStorage.getItem('apiKey_deepseek')    || '';
      keyOl    = localStorage.getItem('apiKey_ollama')      || '';
      baseDs   = localStorage.getItem('baseUrl_deepseek')   || '';
      baseOl   = localStorage.getItem('baseUrl_ollama')     || '';
      provider = localStorage.getItem('chatd_provider')     || '';
    }
  } catch(e){ console.warn('[config] loadApiKey err', e); }

  if(baseDs)   CONFIG.baseUrl_deepseek = baseDs;
  if(baseOl)   CONFIG.baseUrl_ollama   = baseOl;
  if(provider) CONFIG.provider         = provider;

  CONFIG.apiKey          = keyDs || key || '';
  CONFIG.apiKey_deepseek = keyDs || key || '';
  CONFIG.apiKey_ollama   = keyOl || '';

  console.log('[config] loadApiKey:',
              CONFIG.apiKey ? 'ключ есть (…' + CONFIG.apiKey.slice(-4) + ')' : 'ключа нет',
              '| provider:', CONFIG.provider || '(default)');
  return CONFIG.apiKey;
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

// ============================================================
// Сохранить ключ + baseUrl + активного провайдера
// ============================================================
async function saveApiKey(key, url, provider){
  provider = provider || getActiveProvider();
  const trimmed = (key || '').trim();

  CONFIG.apiKey = trimmed;
  CONFIG['apiKey_' + provider] = trimmed;

  if(url !== undefined && url !== null && String(url).trim()){
    CONFIG['baseUrl_' + provider] = String(url).trim();
  }
  CONFIG.provider = provider;

  try {
    if(typeof dbSetMeta === 'function'){
      await dbSetMeta('apiKey', trimmed);
      await dbSetMeta('apiKey_' + provider, trimmed);
      await dbSetMeta('baseUrl_deepseek', CONFIG.baseUrl_deepseek || '');
      await dbSetMeta('baseUrl_ollama',   CONFIG.baseUrl_ollama   || '');
      await dbSetMeta('provider',         CONFIG.provider);
    } else {
      localStorage.setItem('chatd_apikey', trimmed);
      localStorage.setItem('apiKey_' + provider, trimmed);
      localStorage.setItem('baseUrl_deepseek', CONFIG.baseUrl_deepseek || '');
      localStorage.setItem('baseUrl_ollama',   CONFIG.baseUrl_ollama   || '');
      localStorage.setItem('chatd_provider',   CONFIG.provider);
    }
  } catch(e){ console.warn('[config] saveApiKey err', e); }

  saveConfig(CONFIG);
  console.log('[config] saveApiKey:', trimmed ? 'ok' : 'empty', '| provider:', provider);
}


async function clearApiKey(){
  CONFIG.apiKey = '';
  try {
    if(typeof dbSetMeta === 'function') await dbSetMeta('apiKey', '');
    else localStorage.removeItem('chatd_apikey');
  } catch(_){}
}

console.log('[1-config] ok');
