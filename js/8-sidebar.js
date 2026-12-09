/* ============================================================
   8-sidebar.js — список чатов, pin, переименование, copy,
   массовые действия, меню экспорта/импорта.
   ============================================================ */
(function () {
  const $list      = document.getElementById('chatList');
  const $newChat   = document.getElementById('newChat');
  const $moreBtn   = document.getElementById('moreBtn');
  const $sbMenu    = document.getElementById('sbMenu');
  const $sb        = document.getElementById('sidebar');
  const $toggle    = document.getElementById('toggleSidebar');

  if (!$list) return;

  /* ★ Доступ к state */
  function getState() {
    if (window.state) return window.state;
    if (typeof state !== 'undefined') return state;
    return { chats: [], activeId: null };
  }

  /* ---------- Выбор чатов (bulk) ----------
     Используем ГЛОБАЛЬНЫЕ selectMode / selectedChatIds и функции
     toggleSelectMode / toggleChatSelection / updateBulkBar из 7-chats-core.js. */

  /* ---------- Рендер одного чата ---------- */
  function chatItemHTML(chat, activeId) {
    const isActive = chat.id === activeId;
    const isSel    = selectedChatIds.has(chat.id);
    const title    = escapeHtml(chat.title || 'Новый чат');
    const pinned   = !!chat.pinned;
    const source   = chat.source || 'local';
        /* Короткий код источника для бейджа (полное имя — в title) */
        const srcCode  = source === 'deepseek' ? 'DS'
                       : source !== 'local'    ? source.slice(0, 2).toUpperCase()
                       : '';
        const badge    = srcCode
          ? `<span class="source-badge" title="${escapeHtml(source)}">${escapeHtml(srcCode)}</span>`
          : '';
    return `
      <div class="chat-item${isActive ? ' active' : ''}${isSel ? ' selected' : ''}${pinned ? ' pinned' : ''}"
           data-id="${chat.id}">
        ${selectMode ? `<span class="sel ${isSel ? 'checked' : ''}" role="checkbox"></span>` : ''}
        <span class="ci-pin" title="${pinned ? 'Открепить' : 'Закрепить'}">
          <svg class="icon icon-sm"><use href="#i-pin"/></svg>
        </span>
        <span class="ci-title">${badge}<span class="ci-name">${title}</span></span>
        <span class="ci-copy" title="Копировать чат">
          <svg class="icon icon-sm"><use href="#i-copy"/></svg>
        </span>
        <button class="ci-more" title="Ещё">⋯</button>
      </div>`;
  }

/* ---------- Достаём время чата из любого возможного поля ---------- */
function chatTs(c) {
  const raw = c.updatedAt ?? c.updated_at ?? c.createdAt ?? c.created_at
           ?? c.time ?? c.date ?? c.timestamp ?? 0;
  const n = typeof raw === 'string' ? Date.parse(raw) : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/* ---------- Группировка: Сегодня / Вчера / Неделя / <Месяц Год> ---------- */
const MONTHS_RU = ['января','февраля','марта','апреля','мая','июня',
                   'июля','августа','сентября','октября','ноября','декабря'];

function dateGroupKey(ts) {
  const now = new Date();
  const startOfToday     = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOfWeek      = startOfToday - 6 * 86400000; // последние 7 дней включая сегодня

  if (ts >= startOfToday)     return 'today';
  if (ts >= startOfYesterday) return 'yesterday';
  if (ts >= startOfWeek)      return 'week';

  const d = new Date(ts);
  return `m:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function dateGroupLabel(key, ts) {
  if (key === 'today')     return 'Сегодня';
  if (key === 'yesterday') return 'Вчера';
  if (key === 'week')      return 'На этой неделе';

  const d       = new Date(ts);
  const month   = MONTHS_RU[d.getMonth()];
  const year    = d.getFullYear();
  const nowYear = new Date().getFullYear();
  return year === nowYear ? `${month}` : `${month} ${year}`;
}

function groupByDate(chats) {
  const buckets = new Map();
  for (const c of chats) {
    const ts = chatTs(c);
    const k  = dateGroupKey(ts);
    if (!buckets.has(k)) buckets.set(k, { key: k, ts, chats: [] });
    buckets.get(k).chats.push(c);
  }
  const keys = [...buckets.keys()];
  keys.sort((a, b) => {
    const rank = k => k === 'today' ? 0 : k === 'yesterday' ? 1 : k === 'week' ? 2 : 3;
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra - rb;
    return buckets.get(b).ts - buckets.get(a).ts;
  });
  return keys.map(k => {
    const b = buckets.get(k);
    return { key: k, label: dateGroupLabel(k, b.ts), chats: b.chats };
  });
}

/* ---------- Отсечка-заголовок даты (без сворачивания) ---------- */
function dateDividerEl(group) {
  return `
    <div class="date-divider" data-date-key="${group.key}">
      <span class="dd-title">${group.label}</span>
      <span class="dd-line"></span>
    </div>`;
}

/* ---------- Сворачиваемая подгруппа (только для закреплённых) ---------- */
function pinnedGroupEl(pinnedChats, activeId, storageKey) {
  const collapsed = localStorage.getItem(storageKey) === '1';
  return `
    <div class="date-group${collapsed ? ' collapsed' : ''}"
         data-collapsed-key="${storageKey}">
      <div class="date-group-header">
        <span class="dg-arrow"><svg class="icon icon-sm"><use href="#i-arrow-down"/></svg></span>
        <span class="dg-title">Закреплённые</span>
        <span class="count">${pinnedChats.length}</span>
      </div>
      <div class="date-group-body">
        ${pinnedChats.map(c => chatItemHTML(c, activeId)).join('')}
      </div>
    </div>`;
}

/* ---------- Рендер секции ---------- */
function chatSectionEl(title, chats, activeId, collapsedKey) {
  if (!chats.length) return '';
  const collapsed = localStorage.getItem(collapsedKey) === '1';

  const pinned   = chats.filter(c => c.pinned);
  const unpinned = chats.filter(c => !c.pinned);

  let bodyHTML = '';

  if (pinned.length) {
    bodyHTML += pinnedGroupEl(pinned, activeId, collapsedKey + '.pinned');
  }

  for (const g of groupByDate(unpinned)) {
    bodyHTML += dateDividerEl(g);
    bodyHTML += g.chats.map(c => chatItemHTML(c, activeId)).join('');
  }

  return `
    <div class="chat-section${collapsed ? ' collapsed' : ''}" data-collapsed-key="${collapsedKey}">
      <div class="chat-section-header">
        <span class="arrow"><svg class="icon icon-sm"><use href="#i-arrow-down"/></svg></span>
        <span class="section-title">${title}</span>
        <span class="count">${chats.length}</span>
      </div>
      <div class="chat-section-body">
        ${bodyHTML}
      </div>
    </div>`;
}

  /* ---------- Рендер всего списка ---------- */
  function renderChatList() {
    const s = getState();
    if (!s || !Array.isArray(s.chats)) {
      $list.innerHTML = '';
      return;
    }
    const activeId = s.activeId;
    if (!s.chats.length) {
      $list.innerHTML = `<div class="empty-list">Пока нет чатов</div>`;
      return;
    }
    const sortFn = (a, b) => chatTs(b) - chatTs(a);
    const local    = s.chats.filter(c => (c.source || 'local') === 'local').sort(sortFn);
    const imported = s.chats.filter(c => (c.source || 'local') !== 'local').sort(sortFn);

    let html = '';
    html += chatSectionEl('Мои чаты',        local,    activeId, 'cs.local');
    html += chatSectionEl('Импортированные', imported, activeId, 'cs.imported');
    $list.innerHTML = html;
  }

  /* ---------- Копирование чата ---------- */
  function copyChat(chatId) {
    const chat = getState().chats.find(c => c.id === chatId);
    if (!chat) return;
    const lines = (chat.messages || []).map(m => {
      const who = m.role === 'user' ? '🧑' : (m.role === 'assistant' ? '🤖' : '⚙️');
      return `${who} ${m.content || ''}`;
    });
    const text = `# ${chat.title || 'Чат'}\n\n${lines.join('\n\n')}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => window.toast && toast('Скопировано'))
        .catch(() => window.toast && toast('Не удалось скопировать'));
    } else {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta);
      ta.select(); try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
    }
  }

  /* ---------- Переименование ---------- */
  async function renameChat(chatId) {
    const s = getState();
    const chat = s.chats.find(c => c.id === chatId);
    if (!chat) return;
    const name = prompt('Название чата:', chat.title || '');
    if (name === null) return;
    const t = name.trim();
    if (!t) return;
    chat.title = t;
    if (window.db && db.saveChat) await db.saveChat(chat);
    renderChatList();
    if (s.activeId === chatId) {
      const el = document.getElementById('chatTitle');
      if (el) el.textContent = t;
    }
  }

  /* ---------- Пин ---------- */
  async function pinChat(chatId) {
    const chat = getState().chats.find(c => c.id === chatId);
    if (!chat) return;
    chat.pinned = !chat.pinned;
    chat.updatedAt = Date.now();
    if (window.db && db.saveChat) await db.saveChat(chat);
    renderChatList();
  }

  /* ---------- Делегирование кликов по списку ---------- */
  $list.addEventListener('click', async (e) => {
    /* 1) клик по заголовку СЕКЦИИ — collapse/expand */
    const sectionHeader = e.target.closest('.chat-section-header');
    if (sectionHeader) {
      const section = sectionHeader.closest('.chat-section');
      const key = section && section.dataset.collapsedKey;
      if (key) {
        const isCollapsed = section.classList.toggle('collapsed');
        localStorage.setItem(key, isCollapsed ? '1' : '0');
      }
      return;
    }

    /* 1b) клик по заголовку ПОДГРУППЫ (дата / закреплённые) — collapse/expand */
    const dgHeader = e.target.closest('.date-group-header');
    if (dgHeader) {
      const dg = dgHeader.closest('.date-group');
      const key = dg && dg.dataset.collapsedKey;
      const isCollapsed = dg.classList.toggle('collapsed');
      if (key) localStorage.setItem(key, isCollapsed ? '1' : '0');
      return;
    }

    /* 2) клик по элементу чата */
    const item = e.target.closest('.chat-item');
    if (!item) return;
    const id = item.dataset.id;

    if (e.target.closest('.ci-pin')) {
      e.stopPropagation();
      await pinChat(id);
      return;
    }

    if (e.target.closest('.ci-copy')) {
      e.stopPropagation();
      copyChat(id);
      return;
    }

    if (e.target.closest('.ci-more')) {
      e.stopPropagation();
      showChatMenu(e, id);
      return;
    }

    if (selectMode) {
      toggleChatSelection(id);
      return;
    }

    if (typeof switchChat === 'function') switchChat(id);
  });

  /* ---------- Контекстное меню чата ---------- */
  function showChatMenu(e, id) {
    closeChatMenu();
    const menu = document.createElement('div');
    menu.className = 'chat-ctx-menu show';
    menu.id = 'chatCtxMenu';
    const chat = getState().chats.find(c => c.id === id);
    const pinned = chat && chat.pinned;
    menu.innerHTML = `
      <button data-act="pin">
        <svg class="icon icon-sm"><use href="#i-pin"/></svg>
        <span>${pinned ? 'Открепить' : 'Закрепить'}</span>
      </button>
      <button data-act="rename">
        <svg class="icon icon-sm"><use href="#i-pencil"/></svg>
        <span>Переименовать</span>
      </button>
      <button data-act="copy">
        <svg class="icon icon-sm"><use href="#i-copy"/></svg>
        <span>Копировать</span>
      </button>
      <button data-act="delete" class="danger">
        <svg class="icon icon-sm"><use href="#i-trash"/></svg>
        <span>Удалить</span>
      </button>
    `;
    const trigger = e.target.closest('.ci-more');
    const rect = trigger ? trigger.getBoundingClientRect() : { bottom: e.clientY, left: e.clientX };
    menu.style.position = 'fixed';
    menu.style.top  = (rect.bottom + 4) + 'px';
    menu.style.left = Math.min(rect.left, window.innerWidth - 200) + 'px';
    document.body.appendChild(menu);

    menu.addEventListener('click', async (ev) => {
      const act = ev.target.closest('button')?.dataset.act;
      if (!act) return;
      closeChatMenu();
      if (act === 'pin')    await pinChat(id);
      if (act === 'rename') await renameChat(id);
      if (act === 'copy')   copyChat(id);
      if (act === 'delete') {
                if (typeof openDelete === 'function') openDelete(id);
        else if (confirm('Удалить чат?')) {
          const s = getState();
          if (typeof dbDeleteChat === 'function') {
            try { await dbDeleteChat(id); } catch (e) { console.warn('deleteChat:', e); }
          }
          if (typeof dirtyChatIds !== 'undefined' && dirtyChatIds) dirtyChatIds.delete(id);
          s.chats = s.chats.filter(c => c.id !== id);
          if (s.activeId === id) {
            s.activeId = s.chats[0] ? s.chats[0].id : null;
            if (typeof dbSetMeta === 'function') dbSetMeta('activeId', s.activeId || '').catch(() => {});
          }
          renderChatList();
        }
      }
    });
  }

  function closeChatMenu() {
    const m = document.getElementById('chatCtxMenu');
    if (m) m.remove();
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#chatCtxMenu') && !e.target.closest('.ci-more')) {
      closeChatMenu();
    }
  }, true);

  /* ---------- Кнопка "Новый чат" ---------- */
  if ($newChat) {
    $newChat.addEventListener('click', () => {
      if (typeof newChat === 'function') newChat();
    });
  }

  /* ---------- Меню "⋯" в футере ----------
     Обработчик #moreBtn и закрытие меню — в 14-init.js (toggleSbMenu/closeSbMenu
     из 11-modals.js). Здесь НЕ дублируем, иначе один клик даёт toggle+toggle
     и меню не открывается. */

  /* ---------- Массовые действия ----------
     #selectModeBtn, #bulkCancel, #bulkExport, #bulkDelete и #confirmBulkDelete
     обрабатываются ТОЛЬКО в 14-init.js. Здесь не дублируем: addEventListener
     + onclick на одном элементе дают ДВОЙНОЙ вызов (например, двойной экспорт). */

  /* ---------- Статус хранилища (футер) ---------- */
  function updateStorageStatus(){
    const box = document.getElementById('storageStatus');
    if (!box) return;
    const nameEl = box.querySelector('.name');
    const s = getState();
    const chats = Array.isArray(s.chats) ? s.chats : [];
    const msgs = chats.reduce((n, c) => n + ((c.messages && c.messages.length) || 0), 0);
    if (nameEl) nameEl.textContent = '💾 ' + chats.length + ' чатов · ' + msgs + ' сообщ.';
    box.classList.toggle('active', chats.length > 0);
    box.classList.remove('error');
  }

  /* ---------- Публичный API ---------- */
  window.renderChatList = renderChatList;
  window.copyChat       = copyChat;
  window.pinChat        = pinChat;
  window.renameChat     = renameChat;
  window.updateStorageStatus = updateStorageStatus;

  /* ---------- Старт ---------- */
  renderChatList();
})();
