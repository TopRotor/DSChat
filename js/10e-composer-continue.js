// При повторе не включаем сообщения, появившиеся после выбранного ответа.
function canContinueMessage(msg){
  return msg?.role==='assistant' && msg.status!=='streaming' &&
    (['error','stopped','length'].includes(msg.status) || msg.finish_reason==='length' || !msg.content.trim());
}

function buildContinuePayload(chat,msg){
  const index=chat.messages.indexOf(msg);
  if(index<0) return [];
  const payload=buildPayload(chat,chat.messages.slice(0,index));
  if(msg.content.trim()){
    payload.push({role:'assistant',content:msg.content});
    payload.push({role:'user',content:'Продолжи ответ с места обрыва, без повторения уже написанного и без вступления.'});
  }
  return payload;
}

async function continueGeneration(chatId,idx){
  const chat=getActiveChat();
  if(!chat || chatId!==chat.id || isStreaming || !Number.isInteger(idx)) return;
  const msg=chat.messages[idx];
  if(!canContinueMessage(msg)) return;
  const settings=requestSettings(chat);
  const bubble=$messages.querySelector(`.msg[data-idx="${idx}"] .bubble`);
  if(!settings || !bubble) return;
  if(chat.messages[idx-1]?.files?.some(f=>f.dataUrl) && !isVisionModelLocal(chat.model)){
    return toast('Для повтора с фотографией выберите Flash или другую модель с поддержкой изображений.','warn');
  }
  const payload=buildContinuePayload(chat,msg);
  if(!payload.some(m=>m.role==='user')) return toast('В истории нет запроса для повтора','warn');
  if(idx<chat.messages.length-1) autoScroll=false;
  return runCompletion(chat,msg,bubble,payload,settings);
}
$messages.addEventListener('click',e=>{
  const btn=e.target.closest('.msg-continue-btn');
  if(btn) continueGeneration(btn.dataset.chatId,Number(btn.dataset.msgIndex));
});
