import {TERRAIN, NEIGHBORS, resolveOrders, supplyGroups, territoryMap} from './game.js';

const CAPITALS = [0, 1].map(side => TERRAIN.findIndex(t => t.capital && t.side === side));
const STEPS = CAPITALS.map(capital => {
  const steps = Array(TERRAIN.length).fill(Infinity);
  const queue = [capital];
  steps[capital] = 0;
  for (const id of queue) {
    for (const next of NEIGHBORS[id]) {
      if (steps[next] !== Infinity) continue;
      steps[next] = steps[id] + 1;
      queue.push(next);
    }
  }
  return steps;
});

const WIN = 1e6;

function attackPower(cells, id) {
  let power=0;
  for (const n of NEIGHBORS[id]) {
    if (cells[n].side!==cells[id].side) power=Math.max(power,cells[n].units-1);
  }
  return power;
}

// Only territory connected to the home capital contributes production.
function evaluate(state, side) {
  if (state.winner==='draw') return 0;
  if (state.winner!==null) return state.winner===side ? WIN : -WIN;
  const score=[0,0], pressure=[0,0], threat=[0,0];
  const cells=state.cells;
  for (const group of supplyGroups(state)) {
    score[group.side]+=Math.min(group.fields,group.barracks.length)*5;
  }
  for (let id=0;id<cells.length;id++) {
    const {side:owner,units}=cells[id], enemy=1-owner;
    const steps=STEPS[enemy][id], capital=TERRAIN[id].capital;
    const depth=TERRAIN[id].side===owner ? 0 : 7+30/steps;
    let value=5+units*1.35+depth;
    if (capital) value+=Math.min(8,units)*1.6;
    let weakest=Infinity;
    for (const n of NEIGHBORS[id]) {
      if (cells[n].side===enemy) weakest=Math.min(weakest,cells[n].units);
    }
    if (weakest!==Infinity) {
      const advantage=units-1-weakest;
      const readiness=Math.max(-4,Math.min(10,advantage));
      const force=Math.min(16,units-1);
      const push=force*(0.6+2/steps)+readiness*0.8+30/steps;
      pressure[owner]=Math.max(pressure[owner],push);
      if (attackPower(cells,id)>units) {
        value-=capital ? 900 : 3+depth*0.35;
        threat[enemy]=Math.max(threat[enemy],8+depth*0.5);
      }
    }
    score[owner]+=value;
  }
  for (const player of [0,1]) score[player]+=pressure[player]+threat[player];
  return score[side]-score[1-side];
}

function commands(state, side) {
  const {cells}=state;
  const front=[], reserves=[], moves=[];
  for (let from=0;from<cells.length;from++) {
    const source=cells[from];
    if (source.side!==side) continue;
    const available=source.units-1;
    const border=NEIGHBORS[from].some(n=>cells[n].side!==side);
    if (border) front.push(from);
    if (available<=0) continue;
    reserves.push({from,available});
    if (!border) continue;
    for (const to of NEIGHBORS[from]) {
      const target=cells[to];
      if (target.side===side || target.units>=available) continue;
      const attack={kind:'march',from,to,amount:available};
      if (TERRAIN[to].capital) return [attack];
      moves.push(attack);
    }
  }
  // Choose reserves separately for each front. Units inside a pocket
  // can regroup locally, but cannot reinforce across a break in the line.
  const regions=territoryMap(cells);
  reserves.sort((a,b)=>b.available-a.available);
  for (const to of front) {
    let count=0;
    for (const {from,available} of reserves) {
      if (regions[from]!==regions[to]) continue;
      if (++count>5) break;
      if (from!==to) moves.push({kind:'march',from,to,amount:available});
    }
  }
  return moves;
}

function rankedMoves(state,side,production,root=false) {
  return commands(state,side).map(move=>{
    const next=resolveOrders(state,side===0?[move,null]:[null,move],production);
    const score=evaluate(next,side);
    const capture=state.cells[move.to].side!==side;
    const priority=capture && root ? 16 : 0;
    return {move,next,score,priority};
  }).sort((a,b)=>(b.score+b.priority)-(a.score+a.priority));
}

export function chooseBotMove(state,side=1,production=false) {
  if (state.winner!==null) return null;
  const choices=rankedMoves(state,side,production,true);
  if (!choices.length || choices[0].next.winner===side) return choices[0]?.move??null;
  let best=null, bestValue=-Infinity;
  // Look beyond the initial capture. Can the opponent take it back, break
  // through elsewhere, or win outright before we can consolidate?
  for (const candidate of choices.slice(0,7)) {
    const {from,to}=candidate.move;
    const capture=state.cells[to].side!==side;
    const previous=state.lastOrders[side];
    const reversal=previous && previous.from===to && previous.to===from;
    let initiative=reversal ? -12 : 0;
    if (capture) {
      const after=candidate.next.cells;
      const canHold=attackPower(after,to)<=after[to].units;
      initiative=canHold ? 16 : 10;
    }
    const immediate=candidate.score*0.32+initiative;
    if (candidate.score*0.68+immediate<=bestValue) continue;
    const replies=rankedMoves(candidate.next,1-side,false);
    let worst=candidate.score;
    for (const reply of replies.slice(0,3)) {
      if (reply.next.winner===1-side) {worst=-WIN;break}
      const follow=rankedMoves(reply.next,side,false)[0];
      const continuation=follow ? Math.min(follow.score,300) : -reply.score;
      const value=-reply.score*0.55+continuation*0.45;
      worst=Math.min(worst,value);
      if (worst*0.68+immediate<=bestValue) break;
    }
    const result=worst*0.68+immediate;
    if (result>bestValue) {bestValue=result;best=candidate.move}
  }
  return best;
}
