import {canMarch,targetInRange,CUT_OFF_MESSAGE} from '../src/game.js';

// The network may acknowledge a whole set of orders in any one response.
// Only a march that needs troops still en route has to wait for other orders.
export class Commands {
  pending=new Map();

  source(cells,side,from) {
    const orders=[...this.pending.values()];
    const outgoing=orders.find(o=>o.from===from);
    const incoming=orders.filter(o=>o.to===from);
    const own=cells[from].side===side;
    if (outgoing) return {error:'Этот отряд уже в пути.'};
    if (own && cells[from].units>1) return {after:[]};
    if (incoming.length) return {after:incoming.map(o=>o.orderId)};
    return {error:own?'В соте остался один боец.':'Выбери свою соту.'};
  }

  add(cells,side,from,to,orderId,turn=null) {
    if (turn && (turn.side!==side || this.pending.size>=turn.remaining))
      return 'Дождись следующего хода.';
    const {after,error}=this.source(cells,side,from);
    if (error) return error;
    if (!targetInRange(cells,side,from,to))
      return cells[to]?.side===side ? CUT_OFF_MESSAGE : 'Для атаки выбери соседнюю вражескую соту.';
    this.pending.set(orderId,{from,to,targetSide:cells[to].side,orderId,after,sent:false,turnNumber:turn?.number});
  }

  update(match,send,skip) {
    if (match.state.winner!==null) {this.pending.clear();return}
    for (const id of match.completed??[]) this.pending.delete(id);
    const {turn,side}=match;
    // In a turn, the next march starts from the result of the previous one.
    // A delayed response must never move a queued order into a later turn.
    if (turn) {
      for (const [id,order] of this.pending)
        if (turn.side!==side || order.turnNumber!==turn.number) this.pending.delete(id);
    }
    const {cells}=match.state;
    for (const [id,order] of this.pending) {
      if (turn && order.sent) return;
      if (order.sent || order.after.some(dep=>this.pending.has(dep))) continue;
      const {from,to,targetSide,orderId}=order;
      if (!canMarch(cells,match.side,from,to) || cells[from].units<=1 || cells[to].side!==targetSide) {
        this.pending.delete(id);
        skip(order);
        continue;
      }
      order.sent=true;
      send({kind:'march',from,to,amount:'all',targetSide,orderId,turnNumber:order.turnNumber});
      if (turn) return;
    }
  }
}
