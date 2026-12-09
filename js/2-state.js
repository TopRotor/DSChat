// ============================================================
// 2. СОСТОЯНИЕ
// Зависит от: 1-config.js (loadConfig), 0-utils.js ($)
// ============================================================

const CONFIG = loadConfig();

// --- состояние (единый объект) ---
const state = { chats: [], activeId: null, loaded: false };
window.state = state;

// --- флаги и рабочие переменные ---
let isStreaming = false;
let pendingFiles = [];
let currentAbort = null;
let autoScroll = true;
let scrollBtnEl = null;
let deleteTargetId = null;
let bulkDeleteIds = null;
let selectMode = false;
let selectedChatIds = new Set();
let sessionSpent = 0;
let currentBalance = null;
let lastBalanceRefresh = 0;
let dirtyChatIds = new Set();

const isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

// --- DOM-кэш (НЕ объявляем $ — он в 0-utils.js) ---
const $messages    = $('messages');
const $chatList    = $('chatList');
const $inp         = $('inp');
const $sendBtn     = $('sendBtn');
const $modelSelect = $('modelSelect');
const $chatTitle   = $('chatTitle');
const $sidebar     = $('sidebar');
const $stopBtn     = $('stopBtn');
const $themeBtn    = $('themeBtn');

console.log('[2-state] ok, activeId =', state.activeId);
