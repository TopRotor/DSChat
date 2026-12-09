// ============================================================
// 10a. COMPOSER — контекст, vision-проверка, сборка сообщения
// ============================================================

/* ────────────────────────────────────────────
   КОНТЕКСТ — отбор сообщений для API по chat.context.mode
   ──────────────────────────────────────────── */
const CONTEXT_MODES = {
  min:    1,   // только последнее сообщение
  normal: 6,   // последние 6 (3 пары)
  coder:  10,  // последние 10 (5 пар)
  full:  -1    // всё
};

function buildContextMessages(chat){
  if(!chat || !Array.isArray(chat.messages) || !chat.messages.length) return [];
  const msgs = chat.messages;

  const mode  = chat.context?.mode || 'normal';
  const total = msgs.length;

  let limit;
  if(mode === 'full'){
    limit = total;
  } else if(mode === 'custom'){
    const d = Number(chat.context?.depth);
    limit = Number.isFinite(d) && d > 0 ? d : 6;
  } else {
    limit = CONTEXT_MODES[mode] ?? 6;
  }

  if(limit <= 0 || limit >= total) return msgs.slice();

  let slice = msgs.slice(total - limit);

  // Не разрываем пару user→assistant, но НЕ допускаем пустоты
  while(slice.length > 1 && slice[0].role === 'assistant'){
    slice.shift();
  }
  if(!slice.length) return msgs.slice();

  return slice;
}

/* ────────────────────────────────────────────
   VISION — определение «видит ли модель картинки»
   ──────────────────────────────────────────── */
const VISION_PATTERNS = [
  /vision/i,
  /llava/i,
  /bakllava/i,
  /minicpm-?v/i,
  /qwen[\d.]*-?vl/i,
  /deepseek-vl/i,
  /moondream/i,
  /gemma3/i,
  /cogvlm/i,
  /internvl/i,
  /pixtral/i,
  /idefics/i,
  /phi-?3.*vision/i
];

function isVisionModelLocal(id){
  if(!id) return false;
  // 1) явная запись в MODELS
  const m = (typeof MODELS !== 'undefined' ? MODELS : []).find(x => x.id === id);
  if(m && m.vision === true)  return true;
  if(m && m.vision === false) return false;
  // 2) динамические модели — по regex
  return VISION_PATTERNS.some(p => p.test(id));
}

/* ────────────────────────────────────────────
   СООБЩЕНИЕ → OpenAI-совместимый формат
   (работает и с Ollama /v1, и с OpenRouter, и с OpenAI)
   ──────────────────────────────────────────── */
function buildApiMessage(m){
  const hasImages    = m.files && m.files.some(f => f.dataUrl && f.mime && f.mime.startsWith('image/'));
  const hasTextFiles = m.files && m.files.some(f => f.text);

  // Текстовые файлы → приклеиваем к content
  let textContent = m.content || '';
  if(hasTextFiles){
    const txts = m.files.filter(f => f.text);
    textContent += '\n\n' + txts.map(f => `[Файл: ${f.name}]\n${f.text}`).join('\n\n');
  }

  // Нет картинок — обычный string content
  if(!hasImages){
    return { role: m.role, content: textContent };
  }

  // Есть картинки — OpenAI vision-формат
  const parts = [];
  if(textContent) parts.push({ type: 'text', text: textContent });
  m.files
    .filter(f => f.dataUrl && f.mime && f.mime.startsWith('image/'))
    .forEach(f => parts.push({
      type: 'image_url',
      image_url: { url: f.dataUrl }
    }));

  return { role: m.role, content: parts };
}

console.log('[10a-composer-context] ok');