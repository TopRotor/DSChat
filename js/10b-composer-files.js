// ============================================================
// 10b. COMPOSER — файлы: загрузка и превью вложений
// ============================================================

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_FILE_CHARS  = 100000;

/* ────────────────────────────────────────────
   ПРЕВЬЮ ВЛОЖЕНИЙ
   ──────────────────────────────────────────── */
function renderAttachPreview(){
  const preview = document.getElementById('attachPreview');
  if(!preview) return;
  preview.innerHTML = '';
  if(!pendingFiles.length){ preview.classList.remove('show'); return; }
  preview.classList.add('show');

  pendingFiles.forEach((f) => {
    const chip = document.createElement('div');
    chip.className = 'attach-chip';

    if(f.dataUrl && f.mime && f.mime.startsWith('image/')){
      const img = document.createElement('img');
      img.src = f.dataUrl;
      img.onclick = () => openPreview(f.name || 'image', `<img src="${f.dataUrl}" style="max-width:100%">`);
      chip.appendChild(img);
    } else {
      const icon = document.createElement('span');
      icon.className = 'attach-chip-icon';
      icon.textContent = '📄';
      chip.appendChild(icon);
    }

    const name = document.createElement('span');
    name.className = 'attach-chip-name';
    name.textContent = f.name || 'файл';
    chip.appendChild(name);

    const rm = document.createElement('button');
    rm.className = 'attach-chip-rm';
    rm.type = 'button';
    rm.textContent = '×';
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
  const doc  = await lib.getDocument({ data }).promise;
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
  let txt = String(rawText || '').trim();
  if(!txt){
    alert(`Не удалось извлечь текст из «${file.name}»`);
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
function handleFiles(fileList){
  const files = Array.from(fileList || []);
  files.forEach(file => {
    if(pendingFiles.length >= 10) return;

    const isImage = file.type && file.type.startsWith('image/');

    if(isImage){
      if(file.size > MAX_IMAGE_BYTES){
        alert(`Картинка ${file.name} слишком большая (макс. 5 МБ)`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        pendingFiles.push({
          name: file.name,
          mime: file.type,
          size: file.size,
          dataUrl: reader.result,
          text: null
        });
        renderAttachPreview();
        updateSendBtn();
      };
      reader.readAsDataURL(file);
    } else if(isPdfFile(file) || isDocxFile(file)){
      // PDF/DOCX нельзя читать как текст (readAsText даёт бинарный мусор)
      const kind = isPdfFile(file) ? 'PDF' : 'DOCX';
      const job  = isPdfFile(file) ? extractPdfText(file) : extractDocxText(file);
      job
        .then(txt => pushTextFile(file, txt))
        .catch(err => {
          console.warn(`[files] ${kind} extract failed:`, err);
          alert(`Не удалось прочитать ${kind} «${file.name}»: ${(err && err.message) || err}`);
        });
    } else {
      const reader = new FileReader();
      reader.onload = () => pushTextFile(file, reader.result);
      if(file.size > 1024 * 1024 * 5){
        console.warn(`Файл ${file.name} большой (${(file.size/1024/1024).toFixed(1)} МБ) — читаю первые ${MAX_FILE_CHARS} символов`);
      }
      reader.readAsText(file);
    }
  });
}

console.log('[10b-composer-files] ok');