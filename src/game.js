export const SIDES = ['Бирюзовые', 'Янтарные'];
export const BUILDINGS = {field:'Поле', barracks:'Казарма'};
const shore = [
  [-2, [-7,-5,-3,-1]], [-1, [-8,-6,-4]], [0, [-9,-7,-5,-3]],
  [1, [-8,-6,-4]], [2, [-7,-5,-3,-1]]
];
export const TERRAIN = [0,1].flatMap(side => shore.flatMap(([row, cols]) => cols.map(col => ({
  x: side ? -col : col, y: side ? -row : row, side,
  capital: row === 0 && col === -7
}))));
export const NEIGHBORS = TERRAIN.map(a => TERRAIN.flatMap((b,i) => {
  const x = Math.abs(b.x-a.x), y = Math.abs(b.y-a.y);
  return (x===2 && y===0 || x===1 && y===1) ? [i] : [];
}));
export const INTERVAL_MS = 6000;
export function newGame() {
  const cells = TERRAIN.map(({side,capital},i) => {
    const k=i%18;
    const building=[1,8,15].includes(k)?'field':[2,5,12,16].includes(k)?'barracks':null;
    const units=capital?7:[3,17].includes(k)?4:[2,16].includes(k)?6:2+(k%3);
    return {side,building,units,fed:0};
  });
  return {cells,pulse:0,winner:null,lastOrders:[null,null]};
}
// Each cell points to its connected territory. Local fields alone cannot
// supply a pocket. Rebuild from the current owners after every capture.
export function territoryMap(cells) {
  const regions=Array(cells.length);
  cells.forEach(({side},first)=>{
    if (regions[first]) return;
    const region={side,area:[first],connected:false,fields:0,barracks:[]};
    regions[first]=region;
    for (const id of region.area) {
      if (TERRAIN[id].capital && TERRAIN[id].side===side) region.connected=true;
      if (cells[id].building==='field') region.fields++;
      if (cells[id].building==='barracks') region.barracks.push(id);
      for (const n of NEIGHBORS[id]) {
        if (regions[n] || cells[n].side!==side) continue;
        regions[n]=region;
        region.area.push(n);
      }
    }
  });
  return regions;
}

export function supplyGroups(state) {
  return territoryMap(state.cells).filter((region,i)=>region.area[0]===i && region.connected);
}
export function supply(state) {
  const fed=[];
  for(const {fields,barracks} of supplyGroups(state)){
    barracks.sort((a,b)=>state.cells[a].fed-state.cells[b].fed || (a%18)-(b%18) || a-b);
    for(const i of barracks.slice(0,fields)){
      state.cells[i].units++;state.cells[i].fed=state.pulse;fed.push(i);
    }
  }
  return fed;
}
export class RuleError extends Error {
  constructor(message,status=422){super(message);this.status=status}
}
export const CUT_OFF_MESSAGE='Путь перекрыт. Соедини участки цепочкой своих сот.';
export function targetInRange(cells,side,from,to,regions) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from===to ||
      !cells[from] || !cells[to]) return false;
  if (NEIGHBORS[from].includes(to)) return true;
  if (cells[to].side!==side) return false;
  regions??=territoryMap(cells);
  // A queued follow-up can start at a tile still being captured. At dispatch
  // canMarch also checks that the capture actually succeeded.
  if (cells[from].side!==side) return NEIGHBORS[from].some(n=>regions[n]===regions[to]);
  return regions[from]===regions[to];
}
export function canMarch(cells,side,from,to) {
  return targetInRange(cells,side,from,to) && cells[from].side===side;
}
export function validateOrder(state, side, command) {
  if (state.winner !== null) throw new RuleError('Партия завершена.',409);
  const {kind,from,to,amount} = command;
  const source = Number.isInteger(from) && state.cells[from];
  if (!source || source.side !== side) throw new RuleError('Выбери свою соту.');
  if (kind !== 'march') throw new RuleError('Доступны только переброска и атака.');
  if (!canMarch(state.cells,side,from,to)) {
    if (from!==to && state.cells[to]?.side===side) throw new RuleError(CUT_OFF_MESSAGE);
    throw new RuleError('Выбери другую свою соту или соседнюю вражескую.');
  }
  if (command.targetSide!==undefined && command.targetSide!==state.cells[to].side)
    throw new RuleError('Цель сменила владельца. Выбери её ещё раз.',409);
  const troops=source.units-1;
  if (troops<1) throw new RuleError('В соте остался один боец.');
  if (amount!==undefined && amount!=='all' && amount!==troops)
    throw new RuleError('В соте остаётся один боец, остальные идут к цели.');
  return {kind,from,to,amount:troops};
}

// Every departure in a batch uses the same position. Units arriving in this
// batch can defend immediately, but cannot leave again in the same batch.
export function resolveBatch(previous, orders, production=false) {
  if (previous.winner!==null) throw new RuleError('Партия завершена.',409);
  const cells=previous.cells.map(c=>({...c})), departures=new Map();
  const moves=orders.map(({side,from,to,amount})=>{
    if (departures.has(from) || !canMarch(previous.cells,side,from,to) ||
        !Number.isSafeInteger(amount) || amount<1 || amount>=cells[from].units)
      throw new RuleError('Отряд недоступен.');
    cells[from].units-=amount;
    const move={side,from,to,amount,result:'transfer',description:'Отряд переброшен'};
    departures.set(from,move);
    return move;
  });
  const assaults=new Map();
  for (const move of moves) {
    const {side,from,to,amount}=move;
    const other=departures.get(to);
    if (other && other.side!==side && other.to===from)
      move.clash=Math.min(amount,other.amount);
    const survivors=amount-(move.clash??0);
    if (!survivors) {
      move.result='stopped';move.description='Встречный отряд остановлен';
    } else if (cells[to].side===side) {
      cells[to].units+=survivors;
    } else {
      if (!assaults.has(to)) assaults.set(to,{strength:0,attackers:[]});
      const group=assaults.get(to);
      group.strength+=survivors;group.attackers.push(move);
    }
  }
  // Aggregate attackers before comparing strength, even in a tie. A defender
  // with one soldier left shouldn't repel each incoming group separately.
  for (const [to,{strength,attackers}] of assaults) {
    const tile=cells[to], captured=strength>tile.units;
    if (captured) {
      tile.units=strength-tile.units;tile.side=attackers[0].side;tile.fed=0;
    } else tile.units=Math.max(1,tile.units-strength);
    for (const move of attackers) {
      move.result=captured?'capture':'repelled';
      move.description=captured?(TERRAIN[to].capital?'Столица захвачена':'Сота захвачена'):'Атака отбита';
    }
  }
  const fallen=TERRAIN.filter((t,i)=>t.capital && t.side!==cells[i].side);
  const winner=fallen.length===2?'draw':fallen.length===1?1-fallen[0].side:null;
  const lastOrders=previous.lastOrders.slice();
  for (const move of moves) lastOrders[move.side]=move;
  const state={cells,pulse:previous.pulse+(production?1:0),winner,lastOrders};
  if (production && winner===null) supply(state);
  return {state,moves};
}

// Bot search evaluates one candidate per side using the same simultaneous rules.
export function resolveOrders(previous, orders, production=false) {
  const marches=orders.flatMap((order,side)=>order?[{...order,side}]:[]);
  return resolveBatch(previous,marches,production).state;
}

export function resolvePulse(previous,orders) {
  return resolveOrders(previous,orders,true);
}

export const ORDERS_PER_TURN=3;

// A player with no mobile troops cannot spend the rest of the turn. This also
// gives the bot a legal fallback if its search finds no favourable attack.
export function firstMarch(board,side) {
  const {cells}=board;
  const from=cells.findIndex(c=>c.side===side && c.units>1);
  if (from<0) return null;
  const to=NEIGHBORS[from].find(i=>cells[i].side===side)??NEIGHBORS[from][0];
  return {kind:'march',from,to,amount:cells[from].units-1};
}

export function resolveTurn(board,turn,order) {
  const {state,moves}=resolveBatch(board,[{...order,side:turn.side}]);
  const next={...turn,remaining:turn.remaining-1};
  if (state.winner===null && (!next.remaining || !firstMarch(state,next.side))) {
    // At most one full round can be immobile. If neither army can move
    // and supply creates no troops, further rounds would be identical.
    for (;;) {
      next.number++;
      next.side=1-next.side;
      next.remaining=ORDERS_PER_TURN;
      if (next.side===0) {
        state.pulse++;
        const fed=supply(state);
        if (!fed.length && !firstMarch(state,0) && !firstMarch(state,1)) {
          state.winner='draw';break;
        }
      }
      if (firstMarch(state,next.side)) break;
    }
  }
  return {state,moves,turn:next};
}
