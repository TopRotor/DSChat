// ============================================================
// 10b. COMPOSER — файлы: загрузка и превью вложений
// ============================================================

const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
const MAX_FILE_CHARS  = 100000;

/* ────────────────────────────────────────────
   ПРЕВЬЮ ВЛОЖЕНИЙ
   ──────────────────────────────────────────── */
function renderAttachPreview(){
  const preview = document.getElementById('attachPreview');
  if(!preview) return;
  refreshControls();
  preview.innerHTML = '';
  if(!pendingFiles.length){ preview.classList.remove('show'); return; }
  preview.classList.add('show');

  pendingFiles.forEach((f) => {
    const chip = document.createElement('div');
    chip.className = 'attach-chip';

    if(f.dataUrl && f.mime && f.mime.startsWith('image/')){
      const img = document.createElement('img');
      img.src = f.dataUrl;
      img.alt=f.name;
      img.onclick = () => openImg(f.dataUrl);
      chip.appendChild(img);
    } else {
      const icon = document.createElement('span');
      icon.className = 'attach-chip-icon';
      icon.innerHTML='<svg class="icon"><use href="#i-file"/></svg>';
      chip.appendChild(icon);
    }

    const name = document.createElement('span');
    name.className = 'attach-chip-name';
    name.title=f.name;
    name.textContent = f.name || 'файл';
    const info=el('div','file-info'), meta=el('small');
    meta.textContent=f.dataUrl?f.width+' × '+f.height+' · '+fmtBytes(f.size):
      fmtNum(f.text?.length||0)+' симв.'+(f.truncated?' · обрезан':'');
    info.append(name,meta);
    chip.append(info);

    const rm = document.createElement('button');
    rm.className = 'attach-chip-rm';
    rm.type = 'button';
    rm.textContent = '×';
    rm.setAttribute('aria-label','Убрать '+f.name);
    rm.onclick = (e) => {
      e.stopPropagation();
      const idx = pendingFiles.indexOf(f);
      if(idx >= 0) pendingFiles.splice(idx, 1);
      renderAttachPreview();
      updateSendBtn();
    };
    chip.appendChild(rm);

    preview.appendChild(chip);
  });
}

/* ────────────────────────────────────────────
   ИЗВЛЕЧЕНИЕ ТЕКСТА: PDF (pdf.js) и DOCX (mammoth)
   Библиотеки подключены в index.html. Если библиотека недоступна —
   файл не отправляем: лучше показать ошибку, чем отправить в API
   бинарный мусор (он ещё и деньги сжигает).
   ──────────────────────────────────────────── */
function isPdfFile(file){
  return /\.pdf$/i.test(file.name || '') || file.type === 'application/pdf';
}
function isDocxFile(file){
  return /\.docx$/i.test(file.name || '') ||
         file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
}

async function extractPdfText(file){
  const lib = window.pdfjsLib;
  if(!lib) throw new Error('pdf.js не загружен (нет интернета?)');

  // worker подключаем явно: без workerSrc pdf.js уходит в fallback
  try{
    if(lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc){
      lib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
  }catch(_){}

  const data = new Uint8Array(await file.arrayBuffer());
  const doc  = await lib.getDocument({ data, isEvalSupported:false }).promise;
  let out = '';
  try{
    for(let i = 1; i <= doc.numPages; i++){
      const page    = await doc.getPage(i);
      const content = await page.getTextContent();
      out += content.items.map(it => (it && it.str) ? it.str : '').join(' ') + '\n\n';
      if(out.length > MAX_FILE_CHARS) break;
    }
  } finally {
    try { doc.destroy(); } catch(_){}
  }
  return out;
}

async function extractDocxText(file){
  if(!window.mammoth) throw new Error('mammoth не загружен (нет интернета?)');
  const res = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return (res && res.value) ? res.value : '';
}

/* Общий путь для текстовых вложений (txt/md/code, а также PDF/DOCX) */
function pushTextFile(file, rawText){
  let txt = String(rawText || '');
  if(!txt.trim()){
    toast('В «'+file.name+'» нет текста. Для скана прикрепите страницу как фото.','warn');
    return;
  }
  let truncated = false;
  if(txt.length > MAX_FILE_CHARS){
    txt = txt.slice(0, MAX_FILE_CHARS);
    truncated = true;
  }
  pendingFiles.push({
    name: file.name,
    mime: file.type || 'text/plain',
    size: file.size,
    dataUrl: null,
    text: txt,
    truncated
  });
  renderAttachPreview();
  updateSendBtn();
}

/* ────────────────────────────────────────────
   ЗАГРУЗКА ФАЙЛОВ
   ──────────────────────────────────────────── */
let loadingFiles=0;
let composerId=null;
const chatDrafts=new Map();

// Черновики и вложения остаются в текущей вкладке, отдельно для каждого чата.
function syncComposer(){
  if(composerId===state.activeId) return;
  if(composerId && ($inp.value || pendingFiles.length)){
    chatDrafts.set(composerId,{text:$inp.value,files:pendingFiles});
  }
  for(const id of chatDrafts.keys()) if(!state.chats.some(c=>c.id===id)) chatDrafts.delete(id);
  composerId=state.activeId;
  const draft=chatDrafts.get(composerId);
  chatDrafts.delete(composerId);
  pendingFiles=draft?.files || [];
  $inp.value=draft?.text || '';
  autoResizeTextarea(); renderAttachPreview(); updateSendBtn();
}

// Расширение и MIME у скриншотов из буфера могут отсутствовать.
// Сначала проверяем сигнатуру, затем декодирование средствами браузера.
async function imageType(file){
  const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const s=String.fromCharCode(...b);
  if(b[0]===255 && b[1]===216 && b[2]===255) return 'image/jpeg';
  if(s.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if(/^GIF8[79]a/.test(s)) return 'image/gif';
  if(s.startsWith('RIFF') && s.endsWith('WEBP')) return 'image/webp';
  if(file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|heic|avif|bmp)$/i.test(file.name)){
    throw new Error('Нужно корректное изображение JPEG, PNG, GIF или WebP');
  }
  return '';
}
async function readImage(file,mime){
  if(file.size>MAX_IMAGE_BYTES) throw new Error('Изображение больше 32 МиБ');
  const src=file.slice(0,file.size,mime);
  const objectUrl=URL.createObjectURL(src);
  const img=new Image();
  try {
    img.src=objectUrl;
    await img.decode();
  } catch {throw new Error('Не удалось прочитать изображение');}
  finally {URL.revokeObjectURL(objectUrl);}
  const width=img.naturalWidth,height=img.naturalHeight;
  if(Math.max(width,height)>8192) throw new Error('Сторона изображения превышает 8192 пикселя');
  const dataUrl=await new Promise((resolve,reject)=>{
    const r=new FileReader();
    r.onload=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
    r.readAsDataURL(src);
  });
  return {name:file.name || 'Фото',size:file.size,mime,width,height,dataUrl};
}
async function handleFiles(fileList){
  const files=Array.from(fileList || []), owner=composerId;
  loadingFiles++;
  refreshControls();
  try {
    for(const file of files){
      if(owner!==composerId) break;
      if(pendingFiles.length>=10){ toast('Максимум 10 вложений','warn'); break; }
      try {
        const mime=await imageType(file);
        if(mime){
          const image=await readImage(file,mime);
          if(owner!==composerId) break;
          if(pendingFiles.length<10) pendingFiles.push(image);
        } else {
          if(file.size>32*1024*1024) throw new Error('Файл больше 32 МиБ');
          let raw;
          if(isPdfFile(file)) raw=await extractPdfText(file);
          else if(isDocxFile(file)) raw=await extractDocxText(file);
          else {
            if(/\.(zip|7z|rar|exe|doc|xls|xlsx|pptx?|bin|mp[34])$/i.test(file.name)) throw new Error('Формат не поддерживается');
            try { raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()); }
            catch {throw new Error('Нужен файл в UTF-8, PDF или DOCX');}
            if(raw.includes('\0')) throw new Error('Бинарный файл не поддерживается');
          }
          if(owner!==composerId) break;
          if(pendingFiles.length<10) pushTextFile(file,raw);
          if(raw.length>MAX_FILE_CHARS) toast('Текст ограничен 100 000 символами','warn');
        }
      } catch(err){toast(file.name+' · '+err.message,'error');}
    }
  } finally { loadingFiles--; renderAttachPreview(); }
}
