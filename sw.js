// ============================================================
// sw.js — Service Worker для ChatD (PWA)
// ============================================================

<<<<<<< HEAD
const CACHE_NAME = 'chatd-v1.9.0-dev';
=======
const APP_VERSION = 'v1.5.1';

// Метка времени сборки
const d = new Date();
const timeStamp = d.getFullYear() + '.' +
  String(d.getMonth() + 1).padStart(2, '0') + '.' +
  String(d.getDate()).padStart(2, '0') + '_' +
  String(d.getHours()).padStart(2, '0') + '-' +
  String(d.getMinutes()).padStart(2, '0');

const CACHE_NAME = `chatd-${APP_VERSION}-${timeStamp}`;
>>>>>>> d067ccc9ca8864110023ec9f0ab778e1e31b2ee8

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/1-variables.css',
  './css/2-base.css',
  './css/3-layout.css',
  './css/4-messages.css',
  './css/5-components.css',
  './css/6-responsive.css',
  './css/3-layout/_sidebar.css',
  './css/3-layout/_header.css',
  './css/3-layout/_composer.css',
  './css/3-layout/_misc.css',
  './css/4-messages/_msg-base.css',
  './css/4-messages/_msg-actions.css',
  './css/4-messages/_markdown.css',
  './css/4-messages/_attachments.css',
  './css/5-components/_chat-item.css',
  './css/5-components/_chat-section.css',
  './css/5-components/_header-chips.css',
  './css/7-workspace.css',
  './css/8-studio.css',
  './css/9-sources.css',
  './css/5-components/_menu.css',
  './css/5-components/_modal.css',
  './css/5-components/_overlay.css',
  './version.js',
  './js/0-utils.js',
  './js/1-config.js',
  './js/2-state.js',
  './js/3-markdown.js',
  './js/4-db.js',
  './js/5-theme.js',
  './js/6-models.js',
  './js/7-chats-core.js',
  './js/7a-sources.js',
  './js/7b-projects.js',
  './js/8-sidebar.js',
  './js/9-messages.js',
  './js/9b-navigation.js',
  './js/10a-composer-context.js',
  './js/10b-composer-files.js',
  './js/10c-composer-ui.js',
  './js/10f-provider.js',
  './js/10d-composer-send.js',
  './js/10e-composer-continue.js',
  './js/11-modals.js',
  './js/12-payments.js',
  './js/13-import-export.js',
  './js/13b-deepseek-import.js',
  './js/14-init.js',
  './js/15-mobile.js',
  './icons/icon-28.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',

  // ── Внешние библиотеки (CDN) ──
  // Без них приложение не рендерит markdown/код и не читает PDF/DOCX,
  // поэтому кэшируем их при установке — иначе первый офлайн-запуск «пустой».
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/atom-one-dark.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/atom-one-light.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/markdown-it/13.0.2/markdown-it.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.0.8/purify.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'
];

// Установка
// Кэшируем по одному файлу: один недоступный ассет (или заблокированный CDN)
// больше не ломает установку всего Service Worker (раньше addAll падал целиком).
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(CORE_ASSETS.map(async (asset) => {
      try {
        await cache.add(new Request(asset, { cache: 'reload' }));
      } catch (err) {
        console.warn('[SW] пропущен ассет:', asset, err && err.message);
      }
    }));
    await self.skipWaiting();
  })());
});

// Активация
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
        .filter((key) => key.startsWith('chatd-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// ── Стратегии кэширования ──────────────────────────────────
// Сеть → кэш. Сеть приоритетна, поэтому после деплоя на GitHub Pages
// пользователь сразу получает новую версию, а офлайн — берёт из кэша.
function networkFirst(req){
  return fetch(req).then((response) => {
    if (response && (response.ok || response.type === 'opaque')) {
      const clone = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(req, clone).catch(() => {}));
    }
    return response;
  }).catch(async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    if (req.mode === 'navigate') {
      const index = await caches.match('./index.html');
      if (index) return index;
    }
    return new Response('', { status: 503, statusText: 'Offline' });
  });
}

// Кэш сразу, обновление — в фоне (быстро + само свежеет)
function staleWhileRevalidate(req){
  return caches.match(req).then((cached) => {
    const network = fetch(req).then((response) => {
      if (response && (response.ok || response.type === 'opaque')) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, clone).catch(() => {}));
      }
      return response;
    }).catch(() => cached || new Response('', { status: 503, statusText: 'Offline' }));
    return cached || network;
  });
}

// Кэш → сеть (иконки, картинки и прочая статика)
function cacheFirst(req){
  return caches.match(req).then((cached) => {
    if (cached) return cached;
    return fetch(req).then((response) => {
      if (response && (response.ok || response.type === 'opaque')) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, clone).catch(() => {}));
      }
      return response;
    }).catch(async () => {
      if (req.mode === 'navigate') {
        const index = await caches.match('./index.html');
        if (index) return index;
      }
      return new Response('', { status: 503, statusText: 'Offline' });
    });
  });
}

// Перехват запросов
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (!url.protocol.startsWith('http')) return;

  // 1. API не кэшируем никогда (DeepSeek и Ollama)
  if (
    url.hostname==='api.frankfurter.dev' ||
    url.pathname.includes('/chat/completions') ||
    url.pathname.includes('/user/balance') ||
    url.pathname.includes('/models') ||
    url.pathname.includes('/api/') ||
    url.port === '11434'
  ) return;

  const isDev = url.hostname === 'localhost' ||
                url.hostname === '127.0.0.1' ||
                url.hostname === '0.0.0.0';
  const isAsset = url.pathname.endsWith('.js') || url.pathname.endsWith('.css');

  // 2. Разработка: JS/CSS/HTML — всегда сначала сеть (всегда свежие правки)
  if (isDev && (isAsset || req.mode === 'navigate')) {
    event.respondWith(networkFirst(req));
    return;
  }

  // 3. Навигация (сам index.html): сеть → кэш.
  //    Cache-first здесь оставлял пользователей на устаревшей версии.
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req));
    return;
  }

  // 4. Локальные модули загружаем той же стратегией, что и HTML.
  if (isAsset) {
    event.respondWith(url.origin===self.location.origin ? networkFirst(req) : staleWhileRevalidate(req));
    return;
  }

  // 5. Остальная статика: кэш → сеть
  event.respondWith(cacheFirst(req));
});

// Сообщения
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'CLEAR_CACHE') {
    caches.delete(CACHE_NAME).then(() => {
      if (event.source && event.source.postMessage) {
        event.source.postMessage({ type: 'CACHE_CLEARED' });
      }
    });
  }
});