import test from 'node:test';
import assert from 'node:assert/strict';
import {Commands} from '../web/commands.js';
import {newGame} from '../src/game.js';
import {makePage} from '../src/page.js';

function setup() {
  const match={state:newGame(),side:0,completed:[]};
  const queue=new Commands(),sent=[],skipped=[];
  const update=()=>queue.update(match,cmd=>sent.push(cmd.orderId),cmd=>skipped.push(cmd.orderId));
  function tap(from,to,id){
    const error=queue.add(match.state.cells,0,from,to,id);
    update();
    return error;
  }
  return {match,tap,queue,sent,skipped,update};
}

test('повторные нажатия не открывают меню, элементы выбора численности и постройки удалены',()=>{
  const html=makePage();
  assert.doesNotMatch(html,/tile-tools|openTileTools|holdTimer|<select|type="range"|showHold/);
  assert.match(html,/oncontextmenu=e=>e.preventDefault/);
  assert.doesNotThrow(()=>new Function(html.split('<script type="module">')[1].split('</script>')[0]));
});
test('команды из разных сот уходят до любого ответа, повторный ответ не запускает их снова',()=>{
  const {match,tap,queue,sent,update}=setup();
  for(let i=0;i<18;i++) assert.equal(tap(i,(i+1)%18,i),undefined);
  assert.equal(sent.length,18);
  assert.equal(queue.pending.size,18);
  assert.match(tap(0,1,20),/уже в пути/);
  match.completed=[17,3,0];update();update();
  assert.equal(queue.pending.size,15);assert.equal(sent.length,18);
  match.completed=sent.slice();update();assert.equal(queue.pending.size,0);
});
test('только приказ без свободных бойцов ждёт подкрепления, остальные идут параллельно',()=>{
  const {match,tap,queue,sent,update}=setup();
  match.state.cells[3].units=1;
  tap(8,3,'reinforce');tap(3,35,'attack');tap(16,17,'other');
  assert.deepEqual(sent,['reinforce','other']);
  match.state.cells[3].units=7;match.completed=['reinforce'];update();
  assert.deepEqual(sent,['reinforce','other','attack']);
  assert.equal(queue.pending.size,2);
  match.state.winner=1;update();assert.equal(queue.pending.size,0);
});
test('неудавшийся захват отменяет только зависимый приказ и не меняет его цель',()=>{
  const {tap,match,skipped,sent,update}=setup();
  tap(3,35,1);tap(35,34,2);tap(16,17,3);
  assert.deepEqual(sent,[1,3]);
  match.completed=[1];update();
  assert.deepEqual(sent,[1,3]);assert.deepEqual(skipped,[2]);
});

test('три быстрых приказа исполняются в порядке касаний и не переходят в следующий ход',()=>{
  const match={state:newGame(),turn:{number:1,side:0,remaining:3},side:0,completed:[]};
  const queue=new Commands(),sent=[];
  const update=()=>queue.update(match,cmd=>sent.push(cmd),()=>assert.fail('Преждевременная отмена.'));
  const add=(a,b,id)=>queue.add(match.state.cells,0,a,b,id,match.turn);
  assert.equal(add(8,3,'a'),undefined);update();
  assert.equal(add(3,35,'b'),undefined);update();
  assert.equal(add(35,34,'c'),undefined);update();
  assert.ok(add(16,17,'d'));assert.equal(sent.length,1);
  match.completed.push('a');match.turn.remaining=2;match.state.cells[3].units=10;
  update();update();
  assert.deepEqual(sent.map(c=>[c.orderId,c.turnNumber]),[['a',1],['b',1]]);
  match.turn={number:3,side:0,remaining:3};update();
  assert.equal(queue.pending.size,0);assert.equal(sent.length,2);
  match.turn.side=1;assert.ok(add(16,17,'d'));
});

test('разрыв пути отменяет отложенную переброску и блокирует повторную отправку',()=>{
  const {match,tap,sent,skipped,update}=setup();
  const {cells}=match.state;
  cells[34].side=cells[35].side=0;
  cells[3].units=1;
  tap(8,3,'first');tap(3,34,'second');
  assert.deepEqual(sent,['first']);
  cells[3].units=7;cells[35].side=1;
  match.completed=['first'];update();
  assert.deepEqual(skipped,['second']);
  assert.match(tap(3,34,'third'),/Путь перекрыт/);
  assert.deepEqual(sent,['first']);
});
