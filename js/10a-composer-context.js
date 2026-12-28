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
  const msgs = chat.messages.filter(m => !m.localOnly && (m.content || m.files?.length || m.fileContents));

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
  /qwen[\d.]*[-.]?vl|gemma[-.]?3|llama3\.2-vision/i,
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
// Метаданные храним отдельно от полей сообщения, которые уходят по сети.
const imageDimensions=new WeakMap();
function buildApiMessage(m){
  const hasImages    = m.files && m.files.some(f => f.dataUrl && f.mime && f.mime.startsWith('image/'));
  const hasTextFiles = m.files && m.files.some(f => f.text);

  // Текстовые файлы → приклеиваем к content
  let textContent = m.content || '';
  if(hasTextFiles){
    const txts = m.files.filter(f => f.text);
    textContent += '\n\n' + txts.map(f => `[Файл: ${f.name}]\n${f.text}`).join('\n\n');
  }

  if(!hasTextFiles && typeof m.fileContents==='string' && m.fileContents){
    textContent += '\n\n'+m.fileContents;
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
    .forEach(f=>{
      const part={type:'image_url',image_url:{url:f.dataUrl}};
      imageDimensions.set(part,Math.max(f.width||0,f.height||0));
      parts.push(part);
    });

  return { role: m.role, content: parts };
}

console.log('[10a-composer-context] ok');
// OpenAI-совместимые ответы бывают строкой или набором текстовых частей.
function messageText(content){
  if(typeof content==='string') return content;
  if(!Array.isArray(content)) return '';
  return content.map(part => {
    if(typeof part==='string') return part;
    if(!part || (part.type && !['text','output_text','input_text'].includes(part.type))) return '';
    return typeof part.text==='string' ? part.text : (typeof part.text?.value==='string' ? part.text.value : '');
  }).join('');
}
function normalizeMessages(items){
  return items.filter(m=>['user','assistant'].includes(m?.role)).map(m=>{
    const files = Array.isArray(m.files) ? m.files.filter(f=>f && typeof f.name==='string').map(f=>({
      ...f, mime:typeof f.mime==='string'?f.mime:'', text:typeof f.text==='string'?f.text:null,
      dataUrl:typeof f.dataUrl==='string' && f.dataUrl.startsWith('data:image/')?f.dataUrl:null
    })) : [];
    if(Array.isArray(m.content)) for(const part of m.content){
      const src = part?.image_url?.url;
      if(typeof src==='string' && src.startsWith('data:image/')){
        files.push({name:'Изображение',mime:src.slice(5).split(';')[0],dataUrl:src});
      }
    }
    const fileContents = typeof m.fileContents==='string'?m.fileContents:'';
    if(fileContents && !files.some(f=>f.text)) files.push({name:'Вложение',text:fileContents,mime:'text/plain'});
    return {...m,files,fileContents, content:messageText(m.content),
      cost:Number(m.cost)||0,status:m.status==='streaming'?'stopped':m.status};
  }).filter(m=>m.content || m.files.length || (m.role==='assistant' && ['stopped','error','length'].includes(m.status)));
}

// Общие записи создаются заново один раз за запрос, вне лимита истории.
// Никогда не записываем их в массив сообщений или в пользовательский текст.
function buildPayload(chat, history=chat.messages){
  const messages = buildContextMessages({...chat,messages:history});
  const result = [];
  const common = Projects.context(Projects.forChat(chat));
  if(common) result.push({role:'system',content:common});
  const last = messages.at(-1);
  for(const m of messages){
    const old = m!==last;
    const files = (m.files || []).filter(f=>!f.dataUrl ||
      (m.role==='user' && (!old || !chat.context?.dropImages) && isVisionModelLocal(chat.model)))
      .map(f=>old && chat.context?.trimFiles && f.text?.length>500 ? {...f,text:f.text.slice(0,500)} : f);
    const item = buildApiMessage({...m,files,fileContents:old && chat.context?.trimFiles ?
      m.fileContents?.slice(0,500) : m.fileContents});
    if(item.content.length) result.push(item);
    else if(m.files?.length) result.push({role:m.role,content:'[Вложение пропущено]'});
  }
  return result;
}
