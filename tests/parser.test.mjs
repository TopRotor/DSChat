// Запуск из корня: node --test tests/parser.test.mjs (Node 20+).
// Это проверки исходных файлов без сборки, сети и API-ключей.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const ctx={
  console,TextDecoder, $messages:{addEventListener(){}},
  Projects:{forChat:c=>c.projectId,context:id=>id==='p'?'Общие':''}
};
for(const name of ['10a-composer-context','10d-composer-send','10e-composer-continue','13b-deepseek-import']){
  runInNewContext(readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),ctx);
}
async function read(data, type='text/event-stream'){
  const bytes=new TextEncoder().encode(data);
  const stream=new ReadableStream({
    start(c){
      for(const b of bytes) c.enqueue(Uint8Array.of(b));
      c.close();
    }
  });
  let text='';
  const result=await ctx.readCompletion(new Response(stream,{headers:{'Content-Type':type}}),t=>text+=t);
  return {...result,text};
}
const delta=text=>JSON.stringify({choices:[{delta:{content:text}}]});
test('SSE по одному байту, CRLF, emoji, usage, [DONE] без переноса',async()=>{
  const result=await read([
    ':keep-alive','',
    'data: {"choices":[{"delta":{"reasoning_content":"служебное"}}]}','',
    'data: '+delta('Привет 👋'),'',
    'data: '+delta([{type:'text',text:' мир'}]),'',
    'data: {"choices":[{"finish_reason":"length"}]}','',
    'data: {"choices":[],"usage":{"total_tokens":99}}','','data: [DONE]'
  ].join('\r\n'));
  assert.equal(result.text,'Привет 👋 мир');
  assert.equal(result.finish,'length');
  assert.equal(result.usage.total_tokens,99);
});
test('Соседние data и многострочное событие',async()=>{
  const result=await read('data: '+delta('A')+'\ndata: '+delta('B')+'\n\ndata: {"choices":\ndata: [{"finish_reason":"stop"}]}');
  assert.equal(result.text,'AB');
  assert.equal(result.finish,'stop');
});
test('JSON без потока и текстовые части',async()=>{
  const r=await read(JSON.stringify({choices:[{message:{content:[{type:'text',text:'a < b & c'}]}}]},null,2),'application/json');
  assert.equal(r.text,'a < b & c');
});
test('Локальные NDJSON-ответы',async()=>{
  const r=await read('{"message":{"content":"1"}}\n{"message":{"content":"2"},"done":true}','application/x-ndjson');
  assert.equal(r.text,'12');
});
test('Обрыв, повреждённый JSON, ошибка и пустой ответ не считаются успехом',async()=>{
  await assert.rejects(read('data: '+delta('часть')),/прервано/);
  await assert.rejects(read('data: {"choices":'),/JSON/);
  await assert.rejects(read('data: {"error":{"message":"отказ"}}'),/отказ/);
  await assert.rejects(read('data: [DONE]'),/не вернул текст/);
  await assert.rejects(ctx.readCompletion(new Response('{"error":{"message":"лимит"}}',{status:429}),()=>{}),/429.*лимит/);
});
test('Общий контекст не дублируется и не попадает в чужой чат',()=>{
  const messages=[{role:'user',content:'Первый'},{role:'assistant',content:'ответ'},{role:'user',content:'Второй'}];
  const chat={messages,projectId:'p',context:{mode:'min'}};
  assert.equal(ctx.buildPayload(chat).length,2);
  assert.equal(ctx.buildPayload(chat)[0].content,'Общие');
  assert.equal(ctx.buildPayload({...chat,projectId:null})[0].content,'Второй');
  const more=ctx.buildContinuePayload(chat,messages[1]);
  assert.equal(more.length,4);
  assert.equal(more[1].content,'Первый');
  assert.equal(more[2].content,'ответ');
  assert.equal(messages.length,3);
  assert.equal(ctx.buildContinuePayload(chat,{role:'assistant'}).length,0);
  messages[1].content='';
  assert.equal(ctx.buildContinuePayload(chat,messages[1]).length,2);
});
test('Старое вложение урезается только в запросе, новое сохраняет отступы',()=>{
  const file={name:'a.txt',text:'  '+'x'.repeat(700)};
  const chat={context:{mode:'full',trimFiles:true,dropImages:true},model:'llava',messages:[
    {role:'user',content:'',files:[file,{mime:'image/png',dataUrl:'data:image/png;base64,QQ=='}]},
    {role:'assistant',content:'OK'}, {role:'user',content:'  code',files:[file]}]};
  const r=ctx.buildPayload(chat);
  assert.equal(r[0].content.split('\n').at(-1).length,500);
  assert.equal(r[2].content,'  code\n\n[Файл: a.txt]\n'+file.text);
  assert.equal(file.text.length,702);
});
test('Импорт DeepSeek сохраняет ответы и пропускает служебные фрагменты',()=>{
  ctx.DEFAULT_MODEL_ID='deepseek-chat';
  const chat=ctx.convertDeepSeekSession({id:'s',messages:[
    {role:'USER',fragments:[{type:'REQUEST',content:'А'}]},
    {role:'ASSISTANT',status:'INCOMPLETE',fragments:[{type:'THINK',content:'…'},{type:'RESPONSE',content:'Б'}]}]});
  assert.equal(chat.messages[0].content,'А');
  assert.equal(chat.messages[1].content,'Б');
  assert.equal(chat.messages[1].status,'stopped');
});
