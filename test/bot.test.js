import test from 'node:test';
import assert from 'node:assert/strict';
import {newGame, resolvePulse, NEIGHBORS, TERRAIN} from '../src/game.js';
import {chooseBotMove} from '../src/bot.js';

test('бот берёт открытую столицу за один ход', () => {
  const state = newGame();
  const capital = TERRAIN.findIndex(t => t.capital && t.side === 0);
  const from = NEIGHBORS[capital][0];
  Object.assign(state.cells[from], {side:1, units:14});
  const reply = chooseBotMove(state);
  assert.equal(reply.to, capital);
  assert.equal(resolvePulse(state,[null,reply]).winner, 1);
});

test('бот защищает столицу под прямой угрозой', () => {
  const state = newGame();
  state.cells.forEach(c => {c.units=1;c.building=null});
  const capital = TERRAIN.findIndex(t => t.capital && t.side === 1);
  const [enemy, reinforcements] = NEIGHBORS[capital];
  Object.assign(state.cells[enemy], {side:0, units:8});
  state.cells[reinforcements].units=16;
  const next=resolvePulse(state,[null,chooseBotMove(state)]);
  assert.ok(NEIGHBORS[capital].every(i => next.cells[i].side===1 ||
    next.cells[i].units-1 <= next.cells[capital].units));
});

test('бот доводит партию до победы над пассивным игроком', () => {
  let state = newGame();
  while (state.pulse <= 60 && state.winner === null) {
    state = resolvePulse(state,[null,chooseBotMove(state)]);
  }
  assert.equal(state.winner, 1);
  assert.ok(state.cells.every(c => c.units >= 1));
});

// An active opponent commits reserves to one lane, takes open tiles and
// counterattacks. This exercises the opening and follow-through on both flanks.
function flankOpponent(state, flank) {
  const capital = TERRAIN.findIndex(t => t.capital && t.side === 1);
  const distance = Array(TERRAIN.length).fill(Infinity);
  const queue = [capital];
  distance[capital] = 0;
  for (const id of queue) for (const n of NEIGHBORS[id]) {
    if (distance[n] === Infinity) {distance[n]=distance[id]+1;queue.push(n)}
  }
  let best = null, bestScore = -1;
  state.cells.forEach((source, from) => {
    if (source.side !== 0 || source.units < 2) return;
    for (const to of NEIGHBORS[from]) {
      const amount = source.units-1, target = state.cells[to], attack = target.side !== 0;
      const progress = distance[from]-distance[to];
      if (attack ? amount <= target.units : progress <= 0) continue;
      let score = amount*progress + (5-distance[to])*1.9 + flank*TERRAIN[to].y*1.8;
      if (attack) score += 50 + amount-target.units + (TERRAIN[to].capital ? 10000 : 0);
      if (score > bestScore) {bestScore=score;best={kind:'march',from,to,amount}}
    }
  });
  return best;
}

for (const flank of [-1,1]) {
  test('бот переходит границу и развивает атаку при сопротивлении с '+(flank===1?'юга':'севера'), () => {
    let state=newGame(), firstInvasion=Infinity, deepAdvance=Infinity, playerCaptures=0;
    while(state.winner===null && state.pulse<=55){
      const round=state.pulse, response=flankOpponent(state,flank);
      if (response?.kind==='march' && state.cells[response.to].side===1) playerCaptures++;
      state=resolvePulse(state,[response,chooseBotMove(state)]);
      const occupied=TERRAIN.filter((t,id)=>t.side===0 && state.cells[id].side===1);
      if (occupied.length) firstInvasion=Math.min(firstInvasion,round);
      if (occupied.some(t=>Math.abs(t.x)>1)) deepAdvance=Math.min(deepAdvance,round);
    }
    assert.ok(playerCaptures>=2,'оппонент должен захватывать соты');
    assert.ok(firstInvasion<=4, 'бот должен перейти перешеек в начале партии');
    assert.ok(deepAdvance<=18,'бот должен взять территорию за перешейком');
    assert.equal(state.winner,1);
  });
}

test('бот защищает столицу дальним резервом, когда рядом нет свободных бойцов',()=>{
  const state=newGame();
  state.cells.forEach(c=>{c.units=1;c.building=null});
  const capital=TERRAIN.findIndex(t=>t.capital && t.side===1);
  const enemy=NEIGHBORS[capital][0];
  const reserve=state.cells.findIndex((c,id)=>c.side===1 && id!==capital && !NEIGHBORS[capital].includes(id) && !NEIGHBORS[enemy].includes(id));
  Object.assign(state.cells[enemy],{side:0,units:10});
  state.cells[reserve].units=13;
  const move=chooseBotMove(state);
  assert.equal(move.from,reserve);
  assert.equal(move.to,capital);
  const siege={kind:'march',from:enemy,to:capital,amount:9};
  const guarded=resolvePulse(state,[siege,move]);
  assert.equal(guarded.winner,null);
  assert.equal(guarded.cells[capital].side,1);
});

test('бот не может перебросить дальний резерв в отрезанную соту у столицы противника',()=>{
  const state=newGame();
  state.cells.forEach(c=>{c.units=1;c.building=null});
  state.cells[5].side=1;
  state.cells[18].units=14;
  const order=chooseBotMove(state);
  assert.ok(order);
  assert.notEqual(order.to,5);
  assert.doesNotThrow(()=>resolvePulse(state,[null,order]));
});
