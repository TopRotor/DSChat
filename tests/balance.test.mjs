// Синтетические ответы. Сетевых обращений нет.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
function setup(){
  const nodes={};
  const ctx={URL,AbortSignal,console,sessionSpent:0,currentBalance:null,lastBalanceRefresh:0,
    CONFIG:{apiKey_deepseek:'example',currency:'auto',ollamaModels:['llava:latest']},
    getActiveChat:()=>({model:'deepseek-flash'}),
    $:id=>nodes[id]??={classList:{toggle(){},contains(){return false;}},setAttribute(){}},
    document:{querySelectorAll:()=>[]}
  };
  for(const name of ['1-config','12-payments']){
    runInNewContext(readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),ctx);
  }
  return ctx;
}
test('Пустой ответ не принимается за нулевой баланс',()=>{
  const ctx=setup();
  for(const value of [null,undefined,'',' ',false,'abc']){
    assert.equal(ctx.parseBalances({total_balance:value}).length,0);
  }
  assert.equal(ctx.parseBalances({balance_infos:[{currency:'USD',total_balance:'0.00'}]})[0].total,0);
  assert.equal(ctx.cleanApiKey(' Bearer sample  '),'sample');
});
test('Раздельные счета и отказ API с сохранением последнего результата',async()=>{
  const ctx=setup();
  ctx.fetch=async (url,opt)=>{
    assert.equal(url,'https://api.deepseek.com/user/balance');
    assert.equal(opt.headers.Authorization,'Bearer example');
    return Response.json({balance_infos:[{currency:'USD',total_balance:'0.00'},{currency:'CNY',total_balance:'70'}]});
  };
  await ctx.refreshBalance();
  assert.equal(ctx.currentBalance,70);
  ctx.CONFIG.currency='USD';ctx.renderBalanceBox();
  assert.equal(ctx.currentBalance,0);
  ctx.fetch=async()=>new Response('',{status:401});
  await ctx.refreshBalance();
  assert.match(ctx.$('walletStatus').textContent,/401/);
  assert.equal(ctx.currentBalance,0);
  ctx.resetBalance();
  assert.equal(ctx.currentBalance,null);
});
test('Пересчёт USD, JPY и CNY и возврат к исходной валюте без курса',()=>{
  const ctx=setup();
  ctx.CONFIG.currency='JPY';
  assert.equal(ctx.displayAmount(70,'CNY'),'70.00 CNY');
  assert.equal(ctx.useRates({date:'2026-12-24',checked:1,rates:{CNY:7,JPY:150}}),true);
  assert.equal(ctx.displayAmount(70,'CNY'),'≈ 1500.00 JPY');
  ctx.CONFIG.currency='CNY';
  assert.equal(ctx.displayAmount(10,'USD'),'≈ 70.00 CNY');
  ctx.CONFIG.currency='USD';
  assert.equal(ctx.displayAmount(70,'CNY'),'≈ $10.00');
});
test('Запрос курса не содержит ключей или сумм',async()=>{
  const ctx=setup();
  ctx.CONFIG.currency='JPY';
  let request;
  ctx.fetch=async(url,opt)=>{
    request={url,opt};
    return Response.json([{base:'USD',quote:'JPY',date:'2026-12-24',rate:150},
      {base:'USD',quote:'CNY',date:'2026-12-24',rate:7}]);
  };
  await ctx.refreshRates();
  assert.equal(request.url,'https://api.frankfurter.dev/v2/rates?base=USD&quotes=JPY,CNY');
  assert.equal(request.opt.credentials,'omit');
  assert.equal(request.opt.headers,undefined);
  assert.equal(ctx.displayAmount(1,'USD'),'≈ 150.00 JPY');
});
test('При смене адреса ключ не пересылается, локальный список ограничен заданными моделями',async()=>{
  const ctx=setup();
  ctx.CONFIG.baseUrl_deepseek='https://example.org/v1';
  let sent=false;
  ctx.fetch=async()=>{sent=true;};
  await ctx.refreshBalance();
  assert.equal(sent,false);
  assert.match(ctx.$('walletStatus').textContent,/адреса/);
  assert.equal(ctx.localModelList().length,1);
  assert.equal(ctx.localModelList()[0].id,'llava:latest');
});

