// ============================================================
// 10c. COMPOSER — UI: textarea, кнопки, подсказки, стоп
// ============================================================

function autoResizeTextarea(){
  if(!$inp) return;
  $inp.style.height = 'auto';
  const maxH = 240;
  $inp.style.height = Math.min($inp.scrollHeight, maxH) + 'px';
}

function updateSendBtn(){
  if(!$sendBtn) return;
  const $stopBtn = document.getElementById('stopBtn');

  const hasText  = $inp.value.trim().length > 0;
  const hasFiles = pendingFiles.length > 0;
  const canSend  = hasText || hasFiles;

  if(isStreaming){
    $sendBtn.style.display = 'none';
    $sendBtn.disabled = true;
    if($stopBtn){
      $stopBtn.classList.add('show');
      $stopBtn.style.display = 'flex';
    }
  } else {
    $sendBtn.style.display = '';
    $sendBtn.disabled = !canSend;
    $sendBtn.classList.toggle('disabled', !canSend);
    $sendBtn.setAttribute('aria-label', 'Отправить');
    if($stopBtn){
      $stopBtn.classList.remove('show');
      $stopBtn.style.display = 'none';
    }
  }
}

function updateComposerHint(){
  const hint = document.getElementById('composerHint');
  if(!hint) return;
  const chat = state.chats.find(c => c.id === state.activeId);
  if(!chat){ hint.textContent = ''; return; }
  const model = (MODELS.find(m => m.id === chat.model) || MODELS[0]);
  hint.textContent = model ? model.name : chat.model;
}

/* ────────────────────────────────────────────
   СТОП СТРИМИНГА
   ──────────────────────────────────────────── */
function stopStreaming(){
  if(currentAbort){
    try { currentAbort.abort(); } catch(_) {}
  }
  isStreaming = false;
  updateSendBtn();
}

// Клик по «Стоп»
(function(){
  const $stopBtn = document.getElementById('stopBtn');
  if($stopBtn){
    $stopBtn.addEventListener('click', stopStreaming);
  }
})();

console.log('[10c-composer-ui] ok');