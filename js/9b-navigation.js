// Индексы всегда абсолютные, даже когда открыта только последняя страница.
const Navigation = (() => {
  const rail = $('rail'), ticks = $('railTicks'), tip = $('railTip'), outline = $('msgOutline');
  const bar = $('findBar'), input = $('findInput');
  let active = 0, hits = [], pos = -1, query = '', timer, frame, targetTop;
  const messages = () => getActiveChat()?.messages || [];
  const label = i => {
    const m = messages()[i];
    return `${i+1} · ${m.role==='user'?'Вы':'AI'} — ${(m.content || m.files?.map(f=>f.name).join(', ') || m.error || '…').slice(0,120).replace(/\s+/g,' ')}`;
  };
  function draw(){
    const n = messages().length;
    rail.hidden = n<2;
    if(n<2) return;
    active = Math.max(0,Math.min(active,n-1));
    $('msgIndex').textContent = active+1;
    $('msgIndex').title = `Сообщение ${active+1} из ${n} · Открыть список`;
    $('msgPrev').disabled = active===0;
    $('msgNext').disabled = active===n-1;
    const mobile=innerWidth<=700;
    const count = Math.max(0,Math.min(n,innerWidth<=480?0:mobile?9:19,Math.floor(($messages.clientHeight-158)/(mobile?18:14))));
    const from = Math.min(n-count,Math.max(0,active-Math.floor(count/2)));
    ticks.replaceChildren();
    for(let i=from; i<from+count; i++){
      const b = el('button',messages()[i].role);
      b.setAttribute('aria-label',label(i));
      if(i===active) b.setAttribute('aria-current','true');
      b.onclick = () => jump(i);
      b.onmouseenter = () => {
        tip.textContent = label(i);
        tip.hidden = false;
        const y = b.getBoundingClientRect().top-rail.parentElement.getBoundingClientRect().top;
        tip.style.top = Math.max(0,Math.min(y-tip.offsetHeight/2,$messages.clientHeight-tip.offsetHeight))+'px';
      };
      b.onmouseleave = () => {tip.hidden=true;};
      ticks.append(b);
    }
  }
  function clearMark(){
    CSS.highlights?.delete('found');
    $messages.querySelector('.nav-current')?.classList.remove('nav-current');
  }
  // Range пересекает границы подсветки синтаксиса и встроенного Markdown.
  function highlight(node){
    if(!query) return;
    const root = node.querySelector('.bubble');
    const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const nodes = [];
    let text = '', t;
    while((t=walker.nextNode())){
      if(t.parentElement.closest('.code-header,.file-block,.msg-meta')) continue;
      nodes.push([text.length,t]);
      text+=t.data;
    }
    text = text.toLowerCase();
    let at = 0, k = 0;
    const ranges = [];
    while((at=text.indexOf(query,at))!==-1 && ranges.length<1000){
      const end = at+query.length;
      while(nodes[k+1]?.[0]<=at) k++;
      const r = new Range();
      r.setStart(nodes[k][1],Math.min(at-nodes[k][0],nodes[k][1].length));
      while(nodes[k+1]?.[0]<end) k++;
      r.setEnd(nodes[k][1],Math.min(end-nodes[k][0],nodes[k][1].length));
      ranges.push(r);
      at=end;
    }
    if(ranges.length && CSS.highlights) CSS.highlights.set('found',new Highlight(...ranges));
    return ranges[0];
  }
  function jump(i,match=false){
    if(!messages()[i]) return;
    active = i;
    outline.hidden = tip.hidden = true;
    autoScroll = isProgrammaticScroll = false;
    clearMark();
    if(!$messages.querySelector(`.msg[data-idx="${i}"]`)) prependMessages(Math.max(0,i-4));
    const node = $messages.querySelector(`.msg[data-idx="${i}"]`);
    node.classList.add('nav-current');
    if(match) node.querySelector('.bubble:not(.expanded) + .expand-btn')?.click();
    const range = match && highlight(node);
    if(range){
      const scroller = range.startContainer.parentElement.closest('pre, table');
      if(scroller){
        const hit = range.getBoundingClientRect(), box = scroller.getBoundingClientRect();
        scroller.scrollTop += hit.top-box.top-scroller.clientHeight/2;
        scroller.scrollLeft += hit.left-box.left-scroller.clientWidth/3;
      }
    }
    const ref = range || node;
    const offset = ref.getBoundingClientRect().top - $messages.getBoundingClientRect().top;
    $messages.scrollTop += offset - (range ? $messages.clientHeight*0.34 : 16);
    targetTop = $messages.scrollTop;
    draw();
    updateScrollBtn();
  }
  function step(dir){
    if(!hits.length) return;
    pos = (pos+dir+hits.length)%hits.length;
    $('findCount').textContent = (pos+1)+' / '+hits.length;
    jump(hits[pos],true);
  }
  function search(go=true){
    clearTimeout(timer);
    const previous = hits[pos];
    if(go) clearMark();
    query = input.value.trim().toLowerCase();
    hits = [];
    if(query) messages().forEach((m,i)=>{
      const text = m.content.toLowerCase();
      if(text.includes(query) || m.files?.some(f=>f.name.toLowerCase().includes(query)) ||
         (text.match(/[*_~`]/) && text.replace(/[*_~`]/g,'').includes(query))) hits.push(i);
    });
    pos = go ? -1 : hits.indexOf(previous);
    $('findPrev').disabled = $('findNext').disabled = !hits.length;
    $('findCount').textContent = query ? (hits.length ? `${pos+1} / ${hits.length}` : 'Нет совпадений') : '';
    if(go && hits.length) step(1);
    else if(!go && pos<0 && hits.length) step(1);
  }
  function close(){
    clearTimeout(timer);
    bar.hidden = true;
    input.value = query = '';
    hits = []; pos = -1;
    clearMark();
  }
  function open(){
    outline.hidden = true;
    if(bar.hidden){
      bar.hidden = false;
      search();
    }
    input.focus(); input.select();
  }
  $('findBtn').onclick = () => bar.hidden ? open() : close();
  $('findPrev').onclick = () => step(-1);
  $('findNext').onclick = () => step(1);
  $('findClose').onclick = close;
  input.oninput = () => { clearTimeout(timer); timer=setTimeout(search,100); };
  input.onkeydown = e => {
    if(e.key==='Enter' && !e.isComposing){
      e.preventDefault();
      if(query!==input.value.trim().toLowerCase()) search();
      else step(e.shiftKey?-1:1);
    }
  };
  $('msgPrev').onclick = () => jump(active-1);
  $('msgNext').onclick = () => jump(active+1);
  $('msgIndex').onclick = () => {
    outline.hidden = !outline.hidden;
    if(outline.hidden) return;
    outline.replaceChildren();
    messages().forEach((m,i) => {
      const row = el('button',i===active?'current':'');
      row.textContent=label(i);
      row.onclick = () => jump(i);
      outline.append(row);
    });
    outline.scrollTop = outline.children[active].offsetTop-outline.clientHeight/2;
  };
  document.addEventListener('pointerdown', e=>{
    if(!e.target.closest('#msgOutline,#msgIndex')) outline.hidden = true;
  });
  document.addEventListener('keydown',e=>{
    if(e.isComposing || document.querySelector('dialog[open],.modal-overlay.show')) return;
    if((e.ctrlKey || e.metaKey) && (e.key.toLowerCase()==='f' || e.code==='KeyF')){
      e.preventDefault();
      if(innerWidth<=700) applySidebarState(false);
      open();
    } else if(e.key==='Escape'){
      if(!outline.hidden) outline.hidden=true;
      else close();
    } else if(e.altKey && ['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault(); jump(active+(e.key==='ArrowDown'?1:-1));
    }
  });
  function sync(){
    frame = null;
    if(rail.hidden || targetTop===$messages.scrollTop) return;
    targetTop = undefined;
    const items = $messages.querySelectorAll('.msg');
    if(!items.length) return;
    let lo=0, hi=items.length-1;
    const top = $messages.getBoundingClientRect().top + 36;
    if(isNearBottom(3)) lo=hi;
    while(lo<hi){
      const mid = Math.ceil((lo+hi)/2);
      if(items[mid].getBoundingClientRect().top<=top) lo=mid;
      else hi=mid-1;
    }
    const idx=Number(items[lo].dataset.idx);
    if(active!==idx){ active=idx; tip.hidden=true; draw(); }
  }
  $messages.addEventListener('scroll',()=>{
    if(!frame) frame=requestAnimationFrame(sync);
  },{passive:true});
  new ResizeObserver(draw).observe($messages);
  function refresh(){
    if(autoScroll) active = messages().length-1;
    outline.hidden = tip.hidden = true;
    draw();
    if(!bar.hidden){
      search(false);
      const current=$messages.querySelector('.nav-current');
      if(current && Number(current.dataset.idx)===hits[pos]) highlight(current);
    }
  }
  function reset(){
    close(); targetTop=undefined; active=messages().length-1; refresh();
  }
  return {reset,refresh};
})();
