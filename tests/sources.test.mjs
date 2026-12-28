import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const node={addEventListener(){}};
const ctx={window:{},$:()=>node,$chatList:node,state:{projects:[]}};
for(const name of ['7a-sources','7b-projects','10a-composer-context']){
  runInNewContext(readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),ctx);
}
const projects=runInNewContext('Projects',ctx);
const files=runInNewContext('ProjectSources',ctx);
const source={name:'Проект',updated:1,docs:[
  {path:'docs/цель.md',text:'Задача'},
  {path:'prompt.txt',text:'Отвечать кратко'},
  {path:'prompt.txt',text:'Повтор'},
  {path:'../private.txt',text:'Закрыто'},
  {path:'node_modules/no.md',text:'Служебное'},
  {path:'bad.exe',text:'Иное'}
]};
test('При восстановлении остаются только уникальные текстовые материалы',()=>{
  const result=files.normalize(source);
  assert.equal(result.docs.length,2);
  assert.equal(result.docs[0].path,'docs/цель.md');
  assert.throws(()=>files.normalize({docs:[{path:'long.txt',text:'a'.repeat(300001)}]}),/размер/);
});
test('Локальный доступ к папке не переносится в пакет',()=>{
  const handle={kind:'directory',values(){}};
  const result=files.normalize({...source,handle});
  assert.equal(result.handle,handle);
  const p=files.portable({name:'Проект',id:'1',notes:[],files:result});
  assert.equal('handle' in p.files,false);
  assert.equal(p.files.docs.length,2);
});
test('Вложения проекта и записи входят в контекст один раз и только в нужном чате',()=>{
  ctx.state.projects=projects.normalize([{id:'1',name:'Проект',files:source,notes:[
    {title:'Запись',text:'Общие сведения'},{text:'Отключено',enabled:false}]}]);
  const chat={projectId:'1',context:{mode:'min'},messages:[{role:'user',content:'Вопрос'}]};
  const payload=ctx.buildPayload(chat);
  assert.equal(payload.length,2);
  assert.equal(payload[0].role,'system');
  assert.equal(payload[0].content.split('Отвечать кратко').length,2);
  assert.match(payload[0].content,/Общие сведения/);
  assert.doesNotMatch(payload[0].content,/Отключено|Служебное|Повтор/);
  assert.equal(ctx.buildPayload({...chat,projectId:null}).length,1);
  assert.equal(projects.context({notes:[],files:files.normalize(source)}).includes('Задача'),true);
});
