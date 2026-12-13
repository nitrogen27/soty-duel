import test from 'node:test';
import assert from 'node:assert/strict';
import {TERRAIN,NEIGHBORS,newGame,validateOrder,resolvePulse,resolveBatch,resolveTurn,supply} from '../src/game.js';
const march=(from,to,amount)=>({kind:'march',from,to,amount});
const build=(from,building)=>({kind:'build',from,building});
const blank=()=>{const s=newGame();s.cells.forEach(c=>{c.building=null;c.units=5});return s};
const west=3, east=NEIGHBORS[west].find(i=>i>=18);

test('36 симметричных сот и две переправы',()=>{
 const s=newGame();
 assert.equal(TERRAIN.length,36);
 assert.equal(NEIGHBORS.slice(0,18).flat().filter(i=>i>=18).length,2);
 for(let i=0;i<18;i++){
   assert.equal(s.cells[i].units,s.cells[i+18].units);
   assert.equal(s.cells[i].building,s.cells[i+18].building);
   assert.ok(NEIGHBORS[i].every(j=>NEIGHBORS[j].includes(i)));
 }
});
test('проверка приказов доступна обеим сторонам с первой секунды',()=>{
 const s=blank();validateOrder(s,0,march(west,east,4));validateOrder(s,1,march(east,west,4));
 assert.throws(()=>validateOrder(s,0,march(east,west,1)));assert.throws(()=>validateOrder(s,0,march(west,east,5)));
 assert.throws(()=>validateOrder(s,0,march(west,19,1)));
});
test('встречные отряды теряют бойцов на границе, выжившие вступают в бой за соту',()=>{
 const s=blank();s.cells[west].units=10;
 const r=resolvePulse(s,[march(west,east,9),march(east,west,4)]);
 assert.deepEqual([r.cells[west].side,r.cells[west].units,r.cells[east].side,r.cells[east].units],[0,1,0,4]);
 assert.equal(s.cells[west].units,10);
 const tie=resolvePulse(s,[march(west,east,4),march(east,west,4)]);
 assert.deepEqual([tie.cells[west].units,tie.cells[east].units,tie.cells[east].side],[6,1,1]);
});
test('подкрепление учитывается перед штурмом с любой стороны, при равенстве сота остаётся защитнику',()=>{
 for(const attacker of [0,1]){
   const s=blank(), [front,goal]=attacker?[east,west]:[west,east], source=NEIGHBORS[goal].find(i=>i!==front);
   s.cells[front].units=9;
   const orders=[];orders[attacker]=march(front,goal,8);orders[1-attacker]=march(source,goal,3);
   const r=resolvePulse(s,orders);assert.equal(r.cells[goal].side,1-attacker);assert.equal(r.cells[goal].units,1);
 }
});
test('только полные марши, захват существующей постройки и одновременное пополнение',()=>{
 const s=blank();s.cells[west].units=9;
 assert.throws(()=>validateOrder(s,1,build(east,'field')));
 assert.throws(()=>validateOrder(s,0,march(west,east,1)));
 s.cells[east].building='field';
 const r=resolvePulse(s,[march(west,east,8),null]);
 assert.equal(r.cells[east].side,0);assert.equal(r.cells[east].building,'field');assert.equal(r.cells[east].units,3);
 const starting=newGame(), idle=resolvePulse(starting,[null,null]);
 for(const side of [0,1]) assert.equal(idle.cells.reduce((n,c,i)=>n+(c.side===side?c.units-starting.cells[i].units:0),0),3);
});
test('снабжение учитывает связность и прошлые пополнения',()=>{
 const s=blank();s.cells[0].building='field';s.cells[1].building=s.cells[2].building='barracks';
 s.pulse++;supply(s);s.pulse++;supply(s);assert.deepEqual([s.cells[1].units,s.cells[2].units],[6,6]);
 s.cells[0].side=1;s.pulse++;assert.deepEqual(supply(s),[]);
});
test('два одновременных захвата столиц дают ничью, один даёт победу',()=>{
 const s=blank();const orders=[0,1].map(side=>{
   const to=TERRAIN.findIndex(t=>t.capital&&t.side!==side),from=NEIGHBORS[to][0];
   Object.assign(s.cells[from],{side,units:12});return march(from,to,11);
 });
 const r=resolvePulse(s,orders);assert.equal(r.winner,'draw');
 assert.equal(resolvePulse(s,[null,orders[1]]).winner,1);
 assert.throws(()=>resolvePulse(r,[null,null]));
});

test('дальняя переброска работает только по связной территории, дальний удар запрещён',()=>{
 const s=blank(),from=0,to=17;
 assert.deepEqual(validateOrder(s,0,march(from,to,'all')),march(from,to,4));
 assert.throws(()=>validateOrder(s,0,march(from,from,'all')));
 assert.throws(()=>validateOrder(s,0,march(from,26,'all')));
 s.cells[from].units=1;assert.throws(()=>validateOrder(s,0,march(from,to,'all')));
 s.cells[from].units=5;
 for(const n of NEIGHBORS[to])s.cells[n].side=1;
 assert.throws(()=>validateOrder(s,0,march(from,to,'all')),/Путь перекрыт/);
 assert.throws(()=>validateOrder(s,0,march(to,from,'all')),/Путь перекрыт/);
});

test('бой за одну соту складывает силы атакующих и защитников независимо от порядка отправки',()=>{
  const board=blank(),target=31;
  board.cells[33].side=board.cells[34].side=0;
  board.cells[33].units=5;board.cells[34].units=6;
  board.cells[target].units=4;board.cells[30].units=5;
  const orders=[{...march(33,target,4),side:0},{...march(34,target,5),side:0},{...march(30,target,4),side:1}];
  const result=resolveBatch(board,orders);
  assert.equal(result.state.cells[target].side,0);
  assert.equal(result.state.cells[target].units,1);
  assert.deepEqual(result.moves.map(m=>m.result),['capture','capture','transfer']);
  assert.deepEqual(result.state.cells,resolveBatch(board,orders.toReversed()).state.cells);
  assert.throws(()=>resolveBatch(board,[orders[0],orders[0]]));
});

test('фронтальные столкновения на двух перешейках независимы, подкрепление не уходит повторно',()=>{
  const board=blank();
  board.cells[3].units=9;board.cells[21].units=8;
  const {moves,state}=resolveBatch(board,[
    {...march(3,35,8),side:0},{...march(17,21,4),side:0},{...march(8,3,4),side:0},
    {...march(21,17,7),side:1},{...march(35,3,4),side:1}
  ]);
  assert.equal(moves.length,5);
  assert.deepEqual(moves.map(m=>m.clash),[4,4,undefined,4,4]);
  assert.deepEqual([3,35,17,21].map(i=>state.cells[i].units),[5,3,2,1]);
  assert.deepEqual([3,35,17,21].map(i=>state.cells[i].side),[0,0,1,1]);
  assert.equal(board.cells[3].units,9);
});

test('в пошаговом бою захват столицы завершает игру сразу, без смены хода и снабжения',()=>{
  const board=newGame();
  board.cells[25].side=0;board.cells[25].units=20;
  const result=resolveTurn(board,{side:0,remaining:3,number:1},march(25,26,19));
  assert.equal(result.state.winner,0);assert.equal(result.state.pulse,0);
  assert.equal(result.turn.side,0);assert.equal(result.turn.remaining,2);
});
test('неподвижная сторона автоматически уступает ход, полная остановка без снабжения даёт ничью',()=>{
  const board=blank();for(const cell of board.cells)cell.units=1;
  board.cells[west].units=2;board.cells[19].units=2;
  const turn={number:1,side:0,remaining:3};
  let result=resolveTurn(board,turn,march(west,east,1));
  assert.deepEqual(result.turn,{number:2,side:1,remaining:3});
  board.cells[19].units=1;
  result=resolveTurn(board,turn,march(west,east,1));
  assert.equal(result.state.winner,'draw');
  board.cells[0].building='field';board.cells[1].building='barracks';
  result=resolveTurn(board,turn,march(west,east,1));
  assert.equal(result.state.winner,null);assert.equal(result.state.cells[1].units,2);
  assert.deepEqual(result.turn,{number:3,side:0,remaining:3});
});

test('отрезанный участок с полем и казармой не получает пополнения до прорыва к столице',()=>{
  const board=blank();
  for (const id of [32,33,34,35]) board.cells[id].side=0;
  board.cells[32].building='field';
  board.cells[33].building='barracks';
  board.cells[34].units=2;
  board.cells[31].units=6;
  assert.equal(resolvePulse(board,[]).cells[33].units,6);
  const cut=resolvePulse(board,[null,march(31,34,5)]);
  assert.equal(cut.cells[34].side,1);
  assert.equal(cut.cells[33].units,5);
  assert.equal(cut.cells[33].fed,0);
  assert.throws(()=>validateOrder(cut,0,march(8,33,4)),/Путь перекрыт/);
  assert.throws(()=>validateOrder(cut,0,march(33,8,4)),/Путь перекрыт/);
  assert.deepEqual(validateOrder(cut,0,march(32,33,4)),march(32,33,4));
  const later=resolvePulse(cut,[]);
  assert.equal(later.cells[33].units,5);
  const restored=resolvePulse(later,[march(33,34,4),null]);
  assert.equal(restored.cells[34].side,0);
  assert.equal(restored.cells[33].units,2);
  assert.equal(restored.cells[33].fed,restored.pulse);
  assert.deepEqual(validateOrder(restored,0,march(8,33,4)),march(8,33,4));
});

test('поле в окружении не снабжает казармы в тылу, уцелевшего обходного пути достаточно',()=>{
  const board=blank();
  board.cells[0].building='field';board.cells[2].building='barracks';
  board.cells[1].side=board.cells[4].side=1;
  assert.deepEqual(supply(board),[2]);
  board.cells[5].side=1;
  assert.deepEqual(supply(board),[]);
});
