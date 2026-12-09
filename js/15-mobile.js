// ============================================================
// 15. МОБИЛЬНАЯ UI: visualViewport + свайп + overlay
// Зависит от: 2-state.js ($sidebar, $inp, $messages, isTouchDevice, autoScroll)
//             9-messages.js (isNearBottom)
// ============================================================

function setupMobileUI(){
  /* ---------- 1. visualViewport ---------- */
  if(window.visualViewport){
    const vv = window.visualViewport;
    let rafId = null;

  function applyViewportHeight(){
  if(rafId) cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(() => {
    rafId = null;

    // FIX: читаем "был ли пользователь внизу" ДО изменения layout
    const wasAtBottom = isNearBottom(120);

    // FIX: --vh = 1% от высоты (не удаляй, если CSS использует calc(var(--vh)*100))
    const vh = (vv.height > 0 ? vv.height : window.innerHeight) * 0.01;
    document.documentElement.style.setProperty('--vh', vh + 'px');

    // FIX: инлайн height на body — ТОЛЬКО при валидном vv.height
    if(window.innerWidth <= 700){
      if(vv.height > 100){
        document.body.style.height = vv.height + 'px';
      } else {
        document.body.style.height = '';
      }
    } else {
      document.body.style.height = '';
    }

    // FIX: автоскролл — по состоянию ДО resize, без зависимости от autoScroll
    if(wasAtBottom){
      $messages.scrollTop = $messages.scrollHeight;
    }
  });
}

    vv.addEventListener('resize', applyViewportHeight);
    vv.addEventListener('scroll', applyViewportHeight);
    window.addEventListener('orientationchange', () => {
      // FIX: после поворота vv обновляется асинхронно — пересчитываем ещё раз
      setTimeout(applyViewportHeight, 100);
      setTimeout(applyViewportHeight, 300);
    });
    applyViewportHeight();
  }

  /* ---------- 2. Sidebar class sync ---------- */
  function syncSidebarClass(){
    const isHidden = $sidebar.classList.contains('hidden');
    document.body.classList.toggle('sidebar-open', !isHidden && window.innerWidth <= 700);
  }
  const sidebarObserver = new MutationObserver(syncSidebarClass);
 sidebarObserver.observe($sidebar, { attributes: true, attributeFilter: ['class'] });
window.addEventListener('resize', syncSidebarClass);   // ← ДОБАВИТЬ


  /* Overlay click (только на мобиле) */
  document.addEventListener('click', (e) => {
    if(window.innerWidth > 700) return;
    if($sidebar.classList.contains('hidden')) return;
    if($sidebar.contains(e.target)) return;
    if(e.target.closest('#toggleSidebar')) return;
    applySidebarState(false);
  });

  /* ---------- 3. Свайпы ---------- */
  if(isTouchDevice){
    let startX = 0, startY = 0, startTime = 0, tracking = false;
    const EDGE = 25, SWIPE = 60, MAX_TIME = 800;

    document.addEventListener('touchstart', (e) => {
      if(window.innerWidth > 700) return;
      if(e.touches.length !== 1) return;
      const t = e.touches[0];
      startX = t.clientX; startY = t.clientY;
      startTime = Date.now(); tracking = true;
    }, { passive: true });

    document.addEventListener('touchend', (e) => {
      if(!tracking) return;
      tracking = false;
      if(Date.now() - startTime > MAX_TIME) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - startX;
      const dy = Math.abs(t.clientY - startY);
      if(dy > Math.abs(dx) + 10) return;

      const isHidden = $sidebar.classList.contains('hidden');
      if(isHidden && startX < EDGE && dx > SWIPE){
        applySidebarState(true);
      } else if(!isHidden && dx < -SWIPE){
        applySidebarState(false);
      }
    }, { passive: true });

    $sidebar.addEventListener('touchstart', (e) => {
      if(window.innerWidth > 700) return;
      if(e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startTime = Date.now();
    }, { passive: true });

    $sidebar.addEventListener('touchend', (e) => {
      if(window.innerWidth > 700) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - startX;
      const dy = Math.abs(t.clientY - startY);
      if(dy < Math.abs(dx) - 10 && dx < -SWIPE){
        applySidebarState(false);
      }
    }, { passive: true });
  }

  console.log('📱 Mobile UI activated');
}
