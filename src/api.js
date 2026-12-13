import {newGame, resolveBatch, resolveTurn, firstMarch, canMarch, validateOrder, RuleError, INTERVAL_MS, ORDERS_PER_TURN} from './game.js';
import {chooseBotMove} from './bot.js';
// A real seat stores a hexadecimal SHA-256 digest. The bot occupies a reserved seat.
const BOT_SEAT='bot';
const BOT_INTERVAL_MS=2400;
const BOT_TURN_DELAY_MS=750;
const ORDER_ID=/^[a-f0-9]{24}$/;
const KEY=/^[a-f0-9]{48}$/;
const ROOM=/^\/api\/games\/([a-f0-9]{32})(?:\/(join|move))?$/;
function json(data,status=200){return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
async function digest(key){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
async function smallBody(request){
  const type=request.headers.get('content-type')||'';
  if(!type.startsWith('application/json'))throw new RuleError('Требуется JSON.',415);
  const reader=request.body?.getReader();let size=0;const chunks=[];
  if(!reader)throw new RuleError('Пустой запрос.',400);
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;
    if(size>2048){await reader.cancel();throw new RuleError('Слишком большой запрос.',413)}
    chunks.push(value);
  }
  try{
    const b=JSON.parse(await new Blob(chunks).text());
    if(!b||typeof b!=='object'||Array.isArray(b))throw Error();
    return b;
  }catch{throw new RuleError('Не удалось прочитать приказ.',400)}
}
function openRoom(board, botStart=null, pace='realtime') {
  const turn=pace==='turns'?{side:0,number:1,remaining:ORDERS_PER_TURN}:null;
  if (turn) botStart=null;
  const nextAt=botStart===null?null:botStart+INTERVAL_MS;
  const nextBotAt=botStart===null?null:botStart+BOT_INTERVAL_MS;
  return {board,turn,nextAt,nextBotAt,settleAt:null,pending:[],completed:[[],[]],sequence:[0,0]};
}
function upgrade(saved) {
  if (saved.board) {
    if (!saved.pending) {
      // Preserve a march accepted just before deployment, including its amount.
      saved.pending=saved.orders.flatMap((order,side)=>
        order?.kind==='march'?[{...order,side,sequence:saved.sequence[side]}]:[]);
      saved.completed=[[],[]];
      if (!saved.pending.length) saved.settleAt=null;
      delete saved.orders;
    }
    return saved;
  }
  // Retain every garrison, building, old supply priority and completed victory.
  const lastOrders=[null,null];
  if (saved.last) lastOrders[saved.last.side]=saved.last;
  return openRoom({cells:saved.cells,pulse:Math.max(0,(saved.round??1)-1),winner:saved.winner,lastOrders});
}
function describeChanges(before,after,moves,revision) {
  const fed=after.pulse!==before.pulse && after.winner===null
    ? after.cells.flatMap((cell,i)=>cell.fed===after.pulse?[i]:[])
    : [];
  return {revision,moves,fed};
}
// Briefly collect overlapping inputs so a head-on clash has one outcome on both clients.
const CONTACT_MS=200;
function sameRequest(accepted,body) {
  return accepted.from===body.from && accepted.to===body.to && accepted.targetSide===body.targetSide;
}
function record(room,revision,batch,state,moves) {
  const frame=describeChanges(room.board,state,moves,revision);
  if (moves.length || frame.fed.length) room.effects=[...(room.effects??[]).slice(-5),frame];
  for (const {side,orderId,from,to,targetSide} of batch) {
    if (orderId) room.completed[side].push({orderId,from,to,targetSide});
  }
  room.completed=room.completed.map(list=>list.slice(-128));
  room.board=state;
}

// One legal order, the resulting position and the turn counter are saved
// together using the same revision check as the real-time game.
function playTurn(room,order,revision,now,bot) {
  const side=room.turn.side;
  const {state,moves,turn}=resolveTurn(room.board,room.turn,order);
  room.sequence[side]++;
  record(room,revision,[{...order,side}],state,moves);
  room.turn=turn;
  room.nextBotAt=bot && turn.side===1 && state.winner===null ? now+BOT_TURN_DELAY_MS : null;
}

function settle(room,revision,now,production,botDue) {
  // A save from an older release can contain a transfer across a gap.
  // Discard just that order, so the rest of the batch and the room can progress.
  const batch=room.pending.filter(o=>canMarch(room.board.cells,o.side,o.from,o.to));
  if (botDue) {
    const move=chooseBotMove(room.board,1,production);
    if (move && !batch.some(o=>o.side===1)) batch.push({...move,side:1});
    room.nextBotAt=now+BOT_INTERVAL_MS;
  }
  const {state,moves}=resolveBatch(room.board,batch,production);
  record(room,revision,batch,state,moves);
  room.pending=[];room.settleAt=null;
  if (state.winner!==null) room.nextAt=null;
  else if (production) {
    const next=room.nextAt+INTERVAL_MS;
    room.nextAt=next>now?next:now+INTERVAL_MS;
  }
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function gameAPI(request,db,clock=Date.now,wait=sleep){
  try{
    const route=new URL(request.url).pathname.match(ROOM);
    if(!route)return json({error:'Адрес партии не найден.'},404);
    const [,id,action]=route;
    const raw=(request.headers.get('Authorization')||'').replace(/^Bearer /,'');
    if(!KEY.test(raw))throw new RuleError('Нужен ключ игрока.',403);
    const token=await digest(raw);
    const get=()=>db.prepare('SELECT * FROM games WHERE id=?').bind(id).first();
    const dbWrite=(sql,...args)=>db.prepare(sql).bind(...args).run();
    const body=request.method==='POST'?await smallBody(request):{};
    if(request.method==='POST'&&!action){
      const mode=body.mode??'duel',pace=body.pace??'realtime';
      if(!['realtime','turns'].includes(pace))throw new RuleError('Неизвестный режим боя.',400);
      if(!['duel','bot'].includes(mode))throw new RuleError('Неизвестный режим партии.',400);
      if(mode==='duel'&&!KEY.test(body.invite||''))throw new RuleError('Неверное приглашение.',400);
      const inviteHash=mode==='duel'?await digest(body.invite):'';
      await dbWrite('INSERT INTO games(id,host_hash,guest_hash,invitation_hash,state) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING',id,token,mode==='bot'?BOT_SEAT:null,inviteHash,JSON.stringify(openRoom(newGame(),mode==='bot'?clock():null,pace)));
    }
    let row=await get();
    if(!row)throw new RuleError('Партия не найдена.',404);
    if(action==='join'&&request.method==='POST'&&row.guest_hash!==token&&row.host_hash!==token){
      if(row.guest_hash===BOT_SEAT)throw new RuleError('В этой партии играет бот.',409);
      if(!KEY.test(body.invite||'') || await digest(body.invite)!==row.invitation_hash)throw new RuleError('Нужна ссылка-приглашение от первого игрока.',403);
      const result=await dbWrite('UPDATE games SET guest_hash=?,revision=revision+1 WHERE id=? AND guest_hash IS NULL',token,id);
      row=await get();
      if(!result.meta.changes && row.guest_hash!==token)throw new RuleError('Оба места в партии уже заняты.',409);
    }
    const side=token===row.host_hash?0:token===row.guest_hash?1:-1;
    if(side===-1)throw new RuleError('Для доступа нужна ссылка-приглашение.',403);
    const writing=action==='move' && request.method==='POST';
    if (!writing && !((!action&&['GET','POST'].includes(request.method))||(action==='join'&&request.method==='POST')))
      throw new RuleError('Метод недоступен.',405);
    const orderId=writing?body.orderId:undefined;
    if (orderId!==undefined && (typeof orderId!=='string' || !ORDER_ID.test(orderId)))
      throw new RuleError('Неверный номер приказа.',400);
    // Parallel clients use independent request IDs. Keep the sequence check for
    // old tabs, whose single outstanding request has no idempotency key.
    let submitted=false;
    for (let attempt=0;attempt<48;attempt++) {
      const now=clock(), ready=Boolean(row.guest_hash), bot=row.guest_hash===BOT_SEAT;
      const saved=JSON.parse(row.state), room=upgrade(saved);
      const persist=async()=>{
        const result=await dbWrite('UPDATE games SET state=?,revision=revision+1 WHERE id=? AND revision=?',
          JSON.stringify(room),id,row.revision);
        if (!result.meta.changes) return false;
        row.revision++;return true;
      };
      const running=ready && room.board.winner===null;
      const snapshot=()=>json({id,side,revision:row.revision,mode:bot?'bot':'duel',ready,state:room.board,
        pace:room.turn?'turns':'realtime',turn:room.turn??null,
        completed:room.completed[side].map(o=>o.orderId),nextAt:room.nextAt,serverTime:now,
        sequence:room.sequence[side],effects:room.effects??[]});
      if (room.turn) {
        const {turn}=room;
        let order;
        if (writing) {
          const receipt=orderId && room.completed[side].find(o=>o.orderId===orderId);
          if (receipt) {
            if (!sameRequest(receipt,body)) throw new RuleError('Этот номер уже занят другим приказом.',409);
            return snapshot();
          }
          if (!ready) throw new RuleError('Дождись второго игрока.',409);
          if (!running) throw new RuleError('Партия завершена.',409);
          if (side!==turn.side) throw new RuleError('Сейчас ход соперника.',409);
          if (body.turnNumber!==turn.number) throw new RuleError('Этот ход уже завершён.',409);
          if (!orderId) throw new RuleError('Нужен номер приказа.',400);
          order={...validateOrder(room.board,side,body),orderId,targetSide:body.targetSide};
        } else if (running && bot && turn.side===1 && now>=room.nextBotAt) {
          order=chooseBotMove(room.board,1,turn.remaining===1)??firstMarch(room.board,1);
        } else return snapshot();
        playTurn(room,order,row.revision+1,now,bot);
        if (await persist()) return snapshot();
        row=await get();continue;
      }
      if (!saved.board || (running && room.nextAt===null)) {
        if (ready && room.board.winner===null) room.nextAt=now+INTERVAL_MS;
        await persist();row=await get();continue;
      }
      const production=running && now>=room.nextAt;
      // Older games start the independent bot clock on their next supply tick.
      const botDue=running && bot && now>=(room.nextBotAt??room.nextAt);
      const pending=room.pending.length>0;
      // The first departure sets a fixed deadline. Neither another player nor
      // another source resets it. A supply tick never splits a contact window.
      if (running && (pending ? now>=(room.settleAt??0) : production||botDue)) {
        settle(room,row.revision+1,now,production,botDue);
        await persist();row=await get();continue;
      }
      const done=room.completed[side];
      const receipt=orderId && done.find(o=>o.orderId===orderId);
      const waiting=orderId && room.pending.find(o=>o.side===side && o.orderId===orderId);
      if ((receipt || waiting) && !sameRequest(receipt || waiting,body))
        throw new RuleError('Этот номер уже занят другим приказом.',409);
      if (writing && !submitted && !receipt && !waiting) {
        if (!ready) throw new RuleError('Дождись второго игрока.',409);
        if (!running) throw new RuleError('Партия завершена.',409);
        if (!orderId && body.sequence!==room.sequence[side]+1)
          throw new RuleError('Приказ уже изменился. Проверь карту.',409);
        const march=validateOrder(room.board,side,body);
        if (room.pending.some(o=>o.from===march.from))
          throw new RuleError('Этот отряд уже в пути.',409);
        room.sequence[side]++;
        room.pending.push({...march,side,orderId,targetSide:body.targetSide,sequence:room.sequence[side]});
        room.settleAt??=now+CONTACT_MS;
        submitted=await persist();
        if (submitted) await wait(Math.max(1,room.settleAt-clock()));
        row=await get();continue;
      }
      if (writing && (waiting || (!orderId && room.pending.some(o=>o.side===side && o.sequence===body.sequence)))) {
        await wait(Math.max(1,room.settleAt-now));row=await get();continue;
      }
      return snapshot();
    }
    throw new RuleError('Карта обновляется. Повтори приказ.',409);
  }catch(error){
    if(error instanceof RuleError)return json({error:error.message},error.status);
    console.error('Game storage error',String(error?.message||'unknown'));
    return json({error:'Сервер временно недоступен. Попробуй ещё раз.'},503);
  }
}
