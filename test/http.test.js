import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {makeServer} from '../server.js';
import {INTERVAL_MS,newGame} from '../src/game.js';
const host='a'.repeat(48),guest='b'.repeat(48),other='c'.repeat(48),invite='d'.repeat(48),id='1'.repeat(32);
async function fixture(t){
 const folder=mkdtempSync(join(tmpdir(),'soty-real-')),file=join(folder,'board.sqlite');
 let server,base,now=100000;
 async function close(){if(!server?.listening)return;const done=once(server,'close');server.close();server.closeAllConnections();await done}
 async function wait(ms){const due=now+ms;await new Promise(r=>setTimeout(r,ms));now=Math.max(now,due)}
 async function listen(){server=makeServer(file,()=>now,wait);server.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port}
 await listen();t.after(async()=>{await close();rmSync(folder,{recursive:true,force:true})});
 async function api(key,path='',body){
   const r=await fetch(base+'/api/games/'+id+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
   return {status:r.status,...await r.json()};
 }
 return {api,file,advance:(ms=INTERVAL_MS)=>{now+=ms},restart:async()=>{await close();await listen()}};
}
const order=(from,building,sequence=1)=>({kind:'build',from,building,sequence});
const march=(from,to,sequence=1,targetSide=0)=>({kind:'march',from,to,amount:'all',sequence,targetSide});
test('приглашение и дальняя переброска сразу, до первого снабжения',async t=>{
 const f=await fixture(t),{api}=f;
 let r=await api(host,'',{invite});assert.equal(r.nextAt,null);assert.equal(r.ready,false);
 assert.equal((await api(host,'/move',order(0,'field'))).status,409);
 assert.equal((await api(other)).status,403);assert.equal((await api(other,'/join',{invite:other})).status,403);
 f.advance(60000);r=await api(guest,'/join',{invite});assert.equal(r.nextAt-r.serverTime,INTERVAL_MS);assert.equal(r.state.pulse,0);
 assert.equal((await api(other,'/join',{invite})).status,409);
 const first=await api(host,'/move',march(8,3));assert.equal(first.status,200);assert.equal(first.state.pulse,0);
 assert.equal(first.state.cells[8].units,1);assert.equal(first.state.cells[3].units,10);
 assert.deepEqual((await api(guest)).state,first.state);
 const captured=await api(host,'/move',march(3,35,2,1));assert.equal(captured.status,200);
 assert.equal(captured.state.cells[35].side,0);assert.equal(captured.state.cells[35].units,5);assert.equal(captured.state.pulse,0);
 await f.restart();assert.deepEqual((await api(guest)).state,captured.state);
});
test('встречные атаки двух клиентов обрабатываются вместе и сразу',async t=>{
 const {api}=await fixture(t);await api(host,'',{invite});await api(guest,'/join',{invite});
 const [one,two]=await Promise.all([api(host,'/move',march(3,35,1,1)),api(guest,'/move',march(35,3,1,0))]);
 assert.equal(one.status,200);assert.equal(two.status,200);assert.equal(one.state.pulse,0);
 assert.deepEqual(one.state,two.state);
 for(const id of [3,35])assert.equal(one.state.cells[id].units,1);
 for(const event of one.state.lastOrders)assert.match(event.description,/Встречный/);
});
test('повтор приказа не двигает бойцов дважды, дальняя атака запрещена',async t=>{
 const {api}=await fixture(t);await api(host,'',{invite});await api(guest,'/join',{invite});
 assert.equal((await api(host,'/move',order(0,'field'))).status,422);
 assert.equal((await api(host,'/move',{...march(8,3),amount:1})).status,422);
 const repeats=await Promise.all([api(host,'/move',march(8,3)),api(host,'/move',march(8,3))]);
 assert.deepEqual(repeats.map(x=>x.status).sort(),[200,409]);
 assert.equal((await api(guest)).state.cells[3].units,10);
 assert.equal((await api(host,'/move',march(0,26,2,1))).status,422);
 assert.equal((await api(host,'/move',march(3,35,2,0))).status,409);
 const valid=await api(host,'/move',march(0,17,2));assert.equal(valid.status,200);assert.equal(valid.sequence,2);
});
test('сохранённый приказ прежней версии исполняется один раз',async t=>{
 const {api,file}=await fixture(t);await api(host,'',{invite});await api(guest,'/join',{invite});
 const db=new DatabaseSync(file);const row=db.prepare('SELECT state FROM games WHERE id=?').get(id);
 const stored=JSON.parse(row.state);delete stored.settleAt;delete stored.pending;delete stored.completed;
 stored.orders=[{kind:'march',from:0,to:1,amount:1},null];stored.sequence=[1,0];
 db.prepare('UPDATE games SET state=? WHERE id=?').run(JSON.stringify(stored),id);db.close();
 const moved=await api(host);assert.equal(moved.state.cells[1].units,4);
 assert.deepEqual((await api(guest)).state,moved.state);
});
test('бот начинает по часам, не видит приказ игрока и сам добирается до столицы',async t=>{
 const {api,advance}=await fixture(t);let r=await api(host,'',{mode:'bot'});
 assert.equal((await api(guest,'/join',{invite})).status,409);
 for(let i=1;i<=65 && r.state.winner===null;i++){
   advance();r=await api(host);assert.equal(r.state.pulse,i);assert.ok(r.state.lastOrders[1]);
 }
 assert.equal(r.state.winner,1);assert.equal(r.nextAt,null);assert.equal((await api(host,'/move',order(0,'field'))).status,409);
});
test('старое сохранение продолжает игру с тем же гарнизоном, долгий перерыв не прокручивает всю партию',async t=>{
 const {api,advance,file}=await fixture(t);await api(host,'',{mode:'bot'});
 const old=newGame();old.cells[0].units=27;
 const db=new DatabaseSync(file);db.prepare('UPDATE games SET state=? WHERE id=?').run(JSON.stringify({cells:old.cells,turn:1,round:7,last:null,winner:null}),id);db.close();
 const migrated=await api(host);assert.equal(migrated.state.cells[0].units,27);assert.equal(migrated.state.pulse,6);assert.ok(migrated.nextAt);
 advance(10*60*1000);let r=await api(host);assert.equal(r.state.pulse,7);assert.equal(r.nextAt-r.serverTime,INTERVAL_MS);
 r=await api(host);assert.equal(r.state.pulse,7);
});

test('бот действует до пополнения, одновременные опросы не удваивают приказ и анимацию',async t=>{
  const {api,advance,restart}=await fixture(t);
  const initial=await api(host,'',{mode:'bot'});
  const strength=board=>board.cells.reduce((sum,c)=>sum+c.units,0);
  advance(2400);
  const [a,b]=await Promise.all([api(host),api(host)]);
  assert.equal(a.revision,b.revision);
  assert.deepEqual(a.effects,b.effects);
  assert.equal(a.effects.length,1);
  assert.equal(a.effects[0].revision,a.revision);
  assert.equal(a.effects[0].moves[0].result,'transfer');
  assert.equal(a.effects[0].moves[0].side,1);
  assert.equal(a.effects[0].fed.length,0);
  assert.equal(strength(a.state),strength(initial.state));
  assert.equal(a.state.pulse,0);
  assert.equal(a.state.cells[26].units,initial.state.cells[26].units);
  await restart();
  advance(2400);
  const second=await api(host);
  assert.equal(second.effects.length,2);
  assert.equal(second.state.pulse,0);
  advance(1200);
  const supplied=await api(host);
  assert.equal(supplied.state.pulse,1);
  assert.equal(supplied.effects.at(-1).fed.length,6);
  assert.deepEqual(supplied.effects.at(-1).moves,[]);
  assert.equal(strength(supplied.state),strength(initial.state)+6);
});

test('клиент видит два быстрых приказа между опросами ровно в порядке исполнения',async t=>{
  const {api}=await fixture(t);
  await api(host,'',{invite});
  await api(guest,'/join',{invite});
  const first=await api(host,'/move',march(8,3));
  const second=await api(host,'/move',march(3,35,2,1));
  const latest=await api(guest);
  assert.deepEqual(latest.effects.map(e=>e.revision),[first.revision,second.revision]);
  assert.deepEqual(latest.effects.map(e=>e.moves.map(m=>[m.result,m.amount])),[[['transfer',6]],[['capture',9]]]);
  assert.deepEqual((await api(guest)).effects,latest.effects);
});

const parallel=(from,to,n,targetSide=0)=>({kind:'march',from,to,amount:'all',targetSide,orderId:n.toString(16).padStart(24,'0')});
test('18 одновременных приказов одного игрока исполняются вместе, независимо от номеров и без потери бойцов',async t=>{
  const {api,restart}=await fixture(t);
  await api(host,'',{invite});
  const initial=await api(guest,'/join',{invite});
  const requests=Array.from({length:18},(_,i)=>parallel(i,(i+1)%18,18-i));
  const results=await Promise.all(requests.map(order=>api(host,'/move',order)));
  for(const r of results) {
    assert.equal(r.status,200);
    assert.equal(r.sequence,18);
    assert.equal(r.effects.length,1);
    assert.equal(r.effects[0].moves.length,18);
    assert.equal(r.completed.length,18);
    for(let i=0;i<18;i++)assert.equal(r.state.cells[(i+1)%18].units,initial.state.cells[i].units);
  }
  await restart();
  const view=await api(guest);
  assert.deepEqual(view.completed,[]);
  assert.deepEqual(view.state,results[0].state);
  assert.deepEqual(view.effects,results[0].effects);
  const retry=await api(host,'/move',requests[3]);
  assert.equal(retry.revision,view.revision);
  assert.deepEqual(retry.state,view.state);
  assert.equal((await api(host,'/move',{...requests[3],to:9})).status,409);
});
test('два игрока одновременно подкрепляют фронт и атакуют, без двойного учёта повторной отправки',async t=>{
  const {api}=await fixture(t);
  await api(host,'',{invite});await api(guest,'/join',{invite});
  const a=parallel(8,3,1),b=parallel(2,3,2),c=parallel(17,21,3,1);
  const orders=[[host,a],[guest,parallel(35,3,1)],[host,b],[host,c],[guest,parallel(21,17,2)],[host,a]];
  const results=await Promise.all(orders.map(([key,cmd])=>api(key,'/move',cmd)));
  for(const r of results){
    assert.equal(r.status,200);
    assert.deepEqual(r.state,results[0].state);
    assert.equal(r.effects.length,1);
    assert.equal(r.effects[0].moves.length,5);
    assert.equal(r.state.cells[3].units,12);
    assert.equal(r.state.cells[17].units,1);
    assert.equal(r.state.cells[21].units,1);
  }
});
test('один отряд нельзя потратить дважды, независимый приказ исполняется даже при конфликте',async t=>{
  const {api}=await fixture(t);
  await api(host,'',{mode:'bot'});
  const replies=await Promise.all([parallel(8,3,5),parallel(8,4,6),parallel(16,17,7)].map(cmd=>api(host,'/move',cmd)));
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,200,409]);
  const final=await api(host);
  assert.equal(final.state.cells[8].units,1);
  assert.equal(final.state.cells[17].units,9);
  assert.equal(final.effects[0].moves.length,2);
});
test('после перезапуска одновременные приказы скрыты до расчёта, пополнение и бой проходят один раз',async t=>{
  const {api,advance,file,restart}=await fixture(t);
  await api(host,'',{invite});
  const first=await api(guest,'/join',{invite});
  const db=new DatabaseSync(file);
  const saved=JSON.parse(db.prepare('SELECT state FROM games WHERE id=?').get(id).state);
  const a=parallel(8,3,1),b=parallel(2,3,2);
  saved.pending=[{...a,side:0,amount:6,sequence:1},{...b,side:0,amount:5,sequence:2}];
  saved.sequence=[2,0];
  saved.settleAt=saved.nextAt+100;
  db.prepare('UPDATE games SET state=? WHERE id=?').run(JSON.stringify(saved),id);db.close();
  await restart();advance();
  const waiting=await api(guest);
  assert.deepEqual(waiting.state,first.state);
  assert.equal(JSON.stringify(waiting).includes(a.orderId),false);
  advance(100);
  const [hostView,guestView]=await Promise.all([api(host),api(guest)]);
  assert.deepEqual(hostView.state,guestView.state);
  assert.equal(hostView.state.cells[3].units,15);
  assert.equal(hostView.state.pulse,1);
  assert.equal(hostView.effects.length,1);
  assert.equal(hostView.effects[0].moves.length,2);
  assert.deepEqual(hostView.completed,[a.orderId,b.orderId]);
  assert.deepEqual((await api(host,'/move',a)).state,hostView.state);
});

const step=(from,to,id,turnNumber=1,owner=0)=>({...parallel(from,to,id,owner),turnNumber});
test('пошаговая дуэль сохраняет лимит, ждёт второго игрока и снабжает обе стороны после шести приказов',async t=>{
  const {api,advance,restart}=await fixture(t);
  const created=await api(host,'',{invite,pace:'turns'});
  assert.equal(created.pace,'turns');
  assert.equal(created.nextAt,null);
  assert.equal((await api(host,'/move',step(8,3,1))).status,409);
  const start=await api(guest,'/join',{invite,pace:'realtime'});
  assert.equal(start.pace,'turns');
  assert.deepEqual(start.turn,{number:1,side:0,remaining:3});
  assert.equal((await api(guest,'/move',step(26,21,1,1,1))).status,409);
  assert.equal((await api(host,'/move',step(8,26,2,1,1))).status,422);
  assert.equal((await api(host)).turn.remaining,3);
  const move=step(8,3,1);
  const [a,b]=await Promise.all([api(host,'/move',move),api(host,'/move',move)]);
  assert.equal(a.revision,b.revision);assert.equal(a.turn.remaining,2);
  assert.equal(a.state.cells[3].units,10);
  await restart();advance(3600000);
  const stored=await api(guest);
  assert.deepEqual(stored.state,a.state);assert.deepEqual(stored.turn,a.turn);
  const attack=await api(host,'/move',step(3,35,3,1,1));
  assert.equal(attack.turn.remaining,1);assert.equal(attack.state.cells[35].side,0);
  const handover=await api(host,'/move',step(2,35,4));
  assert.deepEqual(handover.turn,{number:2,side:1,remaining:3});
  assert.equal(handover.state.pulse,0);
  assert.equal((await api(host,'/move',step(16,17,5))).status,409);
  assert.equal((await api(host,'/move',move)).revision,handover.revision);
  for (const [i,from] of [26,20,19].entries()) {
    const reply=await api(guest,'/move',step(from,21,10+i,2,1));
    assert.equal(reply.status,200);
    if(i<2)assert.equal(reply.turn.remaining,2-i);
  }
  const next=await api(host);
  assert.deepEqual(next.turn,{number:3,side:0,remaining:3});
  assert.equal(next.state.pulse,1);assert.equal(next.nextAt,null);
  assert.equal(next.effects.at(-1).fed.length,6);
  assert.equal((await api(host,'/move',step(16,17,5,1))).status,409);
  assert.equal((await api(host,'/move',step(16,17,6,3))).turn.remaining,2);
});
test('из четырёх одновременных запросов в одном ходу сервер допускает только три',async t=>{
  const {api}=await fixture(t);
  await api(host,'',{invite,pace:'turns'});await api(guest,'/join',{invite});
  const replies=await Promise.all([8,2,16,5].map((from,i)=>api(host,'/move',step(from,3,i+1))));
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,200,200,409]);
  const final=await api(host);
  assert.deepEqual(final.turn,{number:2,side:1,remaining:3});
  assert.equal(final.completed.length,3);assert.equal(final.effects.length,3);
});
test('бот ждёт три приказа, отвечает ровно тремя и возвращает ход даже при одновременных опросах',async t=>{
  const {api,advance,restart}=await fixture(t);
  const start=await api(host,'',{mode:'bot',pace:'turns'});
  advance(900000);
  assert.deepEqual((await api(host)).state,start.state);
  for(const [i,from] of [8,2,16].entries()){
    const response=await api(host,'/move',step(from,3,i+1));
    assert.equal(response.status,200);
    assert.equal(response.turn.side,i<2?0:1);
    assert.equal(response.state.lastOrders[1],null);
    if (i<2) {advance(60000);assert.equal((await api(host)).revision,response.revision)}
  }
  await restart();
  for(let i=1;i<=3;i++){
    advance(2000);
    const [a,b]=await Promise.all([api(host),api(host)]);
    assert.equal(a.revision,b.revision);
    assert.equal(a.effects.length,3+i);
    assert.equal(a.effects.at(-1).moves[0].side,1);
    assert.equal(a.turn.side,i<3?1:0);
    assert.equal(a.turn.remaining,i<3?3-i:3);
  }
  const next=await api(host);
  assert.equal(next.state.pulse,1);
  advance(1800000);assert.deepEqual((await api(host)).state,next.state);
});
test('отсутствие выбора и сохранения старого формата оставляют реальное время',async t=>{
  const {api,file,advance}=await fixture(t);
  assert.equal((await api(host,'',{mode:'bot',pace:'unknown'})).status,400);
  const current=await api(host,'',{mode:'bot'});assert.equal(current.pace,'realtime');
  const db=new DatabaseSync(file);
  const room=JSON.parse(db.prepare('SELECT state FROM games WHERE id=?').get(id).state);
  delete room.turn;db.prepare('UPDATE games SET state=? WHERE id=?').run(JSON.stringify(room),id);db.close();
  advance();
  const after=await api(host);
  assert.equal(after.turn,null);assert.equal(after.pace,'realtime');assert.equal(after.state.pulse,1);
});

for(const pace of ['realtime','turns']){
  test(pace+' — разрыв в момент снабжения, отказ без потери приказа и восстановление пути',async t=>{
    const {api,file,advance,restart}=await fixture(t);
    await api(host,'',{invite,pace});await api(guest,'/join',{invite});
    const db=new DatabaseSync(file);
    const room=JSON.parse(db.prepare('SELECT state FROM games WHERE id=?').get(id).state);
    const {cells}=room.board;
    cells.forEach(c=>{c.building=null});
    for(const i of [32,33,34,35]) cells[i].side=0;
    cells[32].building='field';
    Object.assign(cells[33],{units:5,building:'barracks'});
    cells[34].units=2;cells[31].units=6;
    if(room.turn) room.turn={number:2,side:1,remaining:1};
    db.prepare('UPDATE games SET state=? WHERE id=?').run(JSON.stringify(room),id);
    db.close();
    if(pace==='realtime') advance(INTERVAL_MS-100);
    const cut=await api(guest,'/move',step(31,34,1,2,0));
    assert.equal(cut.status,200);assert.equal(cut.state.pulse,1);
    assert.equal(cut.state.cells[34].side,1);
    assert.equal(cut.state.cells[33].units,5);
    assert.deepEqual(cut.effects.at(-1).fed,[]);
    await restart();
    const denied=await api(host,'/move',step(8,33,1,3));
    assert.equal(denied.status,422);assert.match(denied.error,/Путь перекрыт/);
    const check=await api(host);
    assert.deepEqual(check.state,cut.state);
    if(pace==='turns') assert.equal(check.turn.remaining,3);
    const restored=await api(host,'/move',step(33,34,2,3,1));
    assert.equal(restored.state.cells[34].side,0);
    const reinforced=await api(host,'/move',step(8,33,3,3));
    assert.equal(reinforced.status,200);
    assert.equal(reinforced.state.cells[33].units,7);
    assert.deepEqual((await api(guest)).state,reinforced.state);
  });
}

test('в старой партии переброска через разрыв не блокирует остальные приказы',async t=>{
  const {api,file,advance,restart}=await fixture(t);
  await api(host,'',{invite});await api(guest,'/join',{invite});
  const db=new DatabaseSync(file);
  const saved=JSON.parse(db.prepare('SELECT state FROM games WHERE id=?').get(id).state);
  saved.board.cells[33].side=saved.board.cells[34].side=0;
  const blocked=parallel(8,34,1),allowed=parallel(2,3,2);
  saved.pending=[{...blocked,side:0,amount:6,sequence:1},{...allowed,side:0,amount:5,sequence:2}];
  saved.sequence=[2,0];saved.settleAt=saved.nextAt;
  db.prepare('UPDATE games SET state=? WHERE id=?').run(JSON.stringify(saved),id);
  db.close();
  await restart();advance();
  const result=await api(host);
  assert.equal(result.status,200);
  assert.equal(result.state.pulse,1);
  assert.deepEqual(result.completed,[allowed.orderId]);
  assert.equal(result.state.cells[3].units,9);
  for(const i of [8,34]) assert.deepEqual(result.state.cells[i],saved.board.cells[i]);
  assert.equal((await api(host,'/move',blocked)).status,422);
});
