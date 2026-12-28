// Сеть заменена локальными ответами. Ключи и подписки не нужны.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const flash='deepseek-flash', pro='deepseek-v4-pro', free='openrouter/free';
const question=[{role:'user',content:'Тест'}];
function setup(fallback='off',status=429){
  const calls=[];
  const ctx={console,Blob,AbortSignal,TextDecoder,Projects:{context(){},forChat(){}},
    CONFIG:{apiKey_deepseek:'ds-test',apiKey_openrouter:'or-test',fallback,backupModel:pro},
    fetch:async (url,options)=>{
      calls.push({url,auth:options.headers.Authorization,body:JSON.parse(options.body)});
      return new Response('body',{status:calls.length===1?status:200});
    }};
  for(const name of ['1-config','10a-composer-context','10d-composer-send','10f-provider']){
    runInNewContext(readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),ctx);
  }
  const settings=ctx.requestSettings({model:free,effort:'max',detail:'low'});
  const send=(messages=question,signal=new AbortController().signal)=>
    ctx.postCompletion(settings,messages,signal,()=>{});
  return {ctx,calls,send};
}
const image={name:'1.png',mime:'image/png',dataUrl:'data:image/png;base64,QQ==',width:5500,height:2600};
test('Flash и Pro передают три уровня размышлений, температуру только при выключении',()=>{
  const {ctx}=setup();
  for(const model of [flash,pro]){
    for(const effort of ['low','high','max','off']){
      const s=ctx.requestSettings({model,effort,maxTokens:510,temperature:0.2});
      const b=ctx.completionBody(s,question);
      assert.equal(b.max_tokens,510);
      assert.equal(b.thinking.type,effort==='off'?'disabled':'enabled');
      assert.equal(b.temperature,effort==='off'?0.2:undefined);
      assert.equal(b.reasoning_effort,effort==='off'?undefined:effort);
    }
  }
  assert.equal(ctx.normalizeChatModel({model:'deepseek-reasoner'}).effort,'high');
  assert.equal(ctx.normalizeChatModel({model:'deepseek-chat'}).model,flash);
  assert.equal(ctx.requestSettings({model:'llava:latest'}).headers.Authorization,undefined);
});
test('Только HTTP 429 с включённым резервом вызывает один платный запрос',async()=>{
  for(const [mode,status] of [['off',429],['auto',401],['auto',402],['auto',500],['auto',200],['auto',429]]){
    const {calls,send}=setup(mode,status);
    await send();
    assert.equal(calls.length,status===429 && mode==='auto'?2:1);
    assert.equal(calls[0].auth,'Bearer or-test');
    assert.equal(calls[0].body.model,free);
    if(calls.length===2){
      assert.equal(calls[1].auth,'Bearer ds-test');
      assert.equal(calls[1].body.model,pro);
      assert.equal(calls[1].body.reasoning_effort,'max');
    }
  }
});
test('При отказе, отмене или сбое соединения списание не инициируется',async()=>{
  const {ctx,calls,send}=setup('ask');
  ctx.confirm=()=>false;
  await send();
  assert.equal(calls.length,1);
  const c=new AbortController();
  c.abort();
  await assert.rejects(send(question,c.signal),{name:'AbortError'});
  assert.equal(calls.length,1);
  let count=0;
  ctx.fetch=async()=>{ count++; throw Error('offline'); };
  await assert.rejects(send(),/offline/);
  assert.equal(count,1);
});
test('Фотография переключает платный резерв на Flash, данные вложения сохраняются',async()=>{
  const {ctx,calls,send}=setup('ask');
  ctx.confirm=()=>true;
  const messages=[ctx.buildApiMessage({role:'user',files:[image]})];
  await send(messages);
  assert.equal(calls[1].body.model,flash);
  assert.equal(calls[1].body.messages[0].content[0].image_url.detail,'low');
  assert.equal(calls[0].body.messages[0].content[0].image_url.detail,undefined);
  assert.equal(calls[1].body.messages[0].content[0].image_url.url,image.dataUrl);
  assert.throws(()=>ctx.encodeRequest(ctx.requestSettings({model:pro}),messages),/Flash/);
  assert.throws(()=>ctx.encodeRequest(ctx.requestSettings({model:flash}),Array(15).fill(messages[0])),/4096/);
});
test('Отдельное поле размышлений не становится частью истории',async()=>{
  const {ctx}=setup();
  const data={choices:[{message:{content:'Ответ',reasoning_content:'Фрагмент'}}]};
  let answer='',reason='';
  await ctx.readCompletion(new Response(JSON.stringify(data)),s=>answer+=s,s=>reason+=s);
  assert.equal(answer,'Ответ');
  assert.equal(reason,'Фрагмент');
  const msg=ctx.buildApiMessage({role:'assistant',content:answer,reasoning:reason});
  assert.equal(JSON.stringify(msg).includes('Фрагмент'),false);
});
test('Каталог исключает платные тарифы, чужие модели и строки без :free',async()=>{
  const {ctx}=setup();
  ctx.fetch=async()=>new Response(JSON.stringify({data:['deepseek/one:free','deepseek/two:free','deepseek/three','other/four:free']
    .map((id,i)=>({id,pricing:{prompt:'0',completion:i===1?'2':'0'},architecture:{input_modalities:['text','image']}}))}));
  const list=await ctx.discoverFreeModels();
  assert.equal(list.length,1);
  assert.equal(list[0].id,'deepseek/one:free');
  assert.equal(ctx.requestSettings({model:list[0].id}).provider,'openrouter');
  assert.equal(ctx.isVisionModelLocal(list[0].id),true);
});
