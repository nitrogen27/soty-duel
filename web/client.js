const byId=id=>document.getElementById(id);
const svg=byId('map'),world=byId('world'),tiles=byId('tiles'),actions=byId('actions');
const SVG='http://www.w3.org/2000/svg';
const url=new URL(location.href);
let room=/^[a-f0-9]{32}$/.test(url.searchParams.get('g')||'')?url.searchParams.get('g'):null;
const inviteParams=new URLSearchParams(location.hash.slice(1));
let invitation=inviteParams.get('invite');
let match=null,state=newGame(),focus=null,busy=false,problem='',locked=false;
let zoom=1,pan={x:0,y:0},view={w:1,h:1},centers=[],radius=1;
const commands=new Commands();
let regions=territoryMap(state.cells);
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const randomKey=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');
const pref='soty-v1:';
function stored(k){try{return JSON.parse(localStorage.getItem(pref+k))}catch{return null}}
function save(k,v){try{localStorage.setItem(pref+k,JSON.stringify(v))}catch{throw Error('Разреши хранение данных в браузере, чтобы сохранить место в партии.')}}
let seat=room?stored(room):null;
function roomUrl(id,inv){const u=new URL(location.pathname,location.origin);u.searchParams.set('g',id);if(inv)u.hash='invite='+inv+(match?.turn?'&pace=turns':'');return u.href}
function svgEl(name,attrs={},parent){const e=document.createElementNS(SVG,name);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);parent?.append(e);return e}
function elem(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
function tileName(i){return String.fromCharCode(65+TERRAIN[i].y+2)+(TERRAIN[i].x+11)}
function mark(i){const c=state.cells[i];return TERRAIN[i].capital?'★':c.building==='field'?'≋':c.building==='barracks'?'▥':''}
function describe(i){const c=state.cells[i];return [SIDES[c.side],TERRAIN[i].capital?'Столица':null,BUILDINGS[c.building]||'Без постройки','Бойцы: '+c.units,regions[i].connected?null:'Без снабжения'].filter(Boolean).join(' · ')}
function button(text,onClick,primary=false,disabled=false){const b=elem('button',text,primary?'action':'small');b.type='button';b.disabled=busy||disabled;b.onclick=onClick;return b}
function detail(text,cls='detail'){actions.append(elem('div',text,cls))}
function notice(text){problem=text;if(inBattle())renderMapHint();else byId('notice').textContent=text}
function inBattle(){return match?.ready && state.winner===null}
function ordersLeft(){
  return Math.max(0,match.turn.remaining-(match.turn.side===match.side?commands.pending.size:0));
}
function canAct(){
  return inBattle() && (!match.turn || (match.turn.side===match.side && ordersLeft()>0));
}
function turnTitle(){
  return match.turn.side===match.side?'Твой ход':match.mode==='bot'?'Ход бота':'Ход соперника';
}
let deadline=0;
function clockDisplay(){
  const active=canAct() && match.nextAt!==null;
  byId('clock').hidden=!active;
  if(!active)return;
  const left=clamp(deadline-performance.now(),0,INTERVAL_MS);
  byId('remaining').textContent=String(Math.ceil(left/1000))+' с';
  byId('time-bar').style.transform='scaleX('+left/INTERVAL_MS+')';
}
function accepted(data){
  if(match&&match.id===data.id&&data.revision<match.revision)return;
  const changed=!match || match.id!==data.id || match.ready!==data.ready ||
    match.revision!==data.revision;
  if(!match || match.id!==data.id || match.nextAt!==data.nextAt)
    deadline=performance.now()+Math.max(0,data.nextAt-data.serverTime);
  const previousRevision=match?.id===data.id ? match.revision : null;
  if(data.turn && data.turn.number!==match?.turn?.number){focus=null;problem=''}
  match=data;state=data.state;
  if(changed){
    regions=territoryMap(state.cells);
    byId('cut-key').hidden=regions.every(area=>area.connected);
    runCommands();
    if(focus!==null && (!canAct() || commands.source(state.cells,match.side,focus).error))focus=null;
    draw();render();
    if(previousRevision!==null) animateChanges(data.effects??[],previousRevision);
  }
  clockDisplay();
}
async function request(path='',body){
  const signal=path==='/move' && AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined;
  const response=await fetch('/api/games/'+room+path,{signal,method:body?'POST':'GET',headers:{Authorization:'Bearer '+seat.key,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();
  if(!response.ok){const e=Error(data.error||'Ошибка сервера.');e.status=response.status;throw e}
  return data;
}
async function action(fn){
  if(busy)return;
  busy=true;notice('');render();
  try{await fn()}catch(err){
    if(match&&err.status===409){try{accepted(await request())}catch{}}
    notice(err.message||'Нет связи с сервером.');
  }finally{busy=false;render()}
}
function remember(){save('latest',room);history.replaceState(null,'',roomUrl(room));invitation=null}
async function create(mode='duel'){
  if(!room||!seat?.creating){
    const pace=byId('pace-picker').querySelector('input:checked').value;
    room=randomKey(16);seat={key:randomKey(24),mode,pace,creating:true};
    if(mode==='duel')seat.invite=randomKey(24);
    save(room,seat);history.replaceState(null,'',roomUrl(room));save('latest',room);
  }
  const data=await request('',{mode:seat.mode??'duel',invite:seat.invite,pace:seat.pace??'realtime'});
  delete seat.creating;save(room,seat);remember();accepted(data);
}
async function join(){
  seat=seat||{key:randomKey(24)};save(room,seat);
  const data=await request('/join',{invite:invitation});remember();accepted(data);
}
async function restore(){
  if(!room||!seat)return;
  if(seat.creating){await create();return}
  try{const data=await request();remember();accepted(data)}
  catch(e){if(!invitation)throw e}
}
function runCommands(){
  commands.update(match,send,order=>notice(routeLabel(order)+' · Позиция изменилась, приказ пропущен.'));
}
async function send(command){
  const id=command.orderId;
  // A retry uses the same ID even if the answer was lost after the commit.
  for(let attempt=0;attempt<3 && commands.pending.has(id);attempt++){
    try {
      const data=await request('/move',command);
      accepted(data);
      return;
    } catch (error) {
      if(!commands.pending.has(id))return;
      if(attempt<2 && (!error.status || error.status>=500)){
        await new Promise(resolve=>setTimeout(resolve,250*(attempt+1)));
        continue;
      }
      commands.pending.delete(id);
      notice(routeLabel(command)+' · '+(error.status?error.message:'Нет подтверждения от сервера.'));
      runCommands();draw();render();
      poll();
    }
  }
}
function routeLabel(o){
  return o.from!==o.to ? tileName(o.from)+' → '+tileName(o.to) : tileName(o.from);
}
function showInfo(){
  const box=byId('tile-info');box.replaceChildren();const title=byId('tile-title');
  if(focus!==null){
    const id=focus;title.textContent=(TERRAIN[id].capital?'Столица':'Сота')+' '+tileName(id);
    box.append(elem('p',describe(id)));
    return;
  }
  title.textContent='Силы на острове';
  const counts=SIDES.map((_,side)=>state.cells.filter(c=>c.side===side).length);
  SIDES.forEach((name,side)=>{
    const row=elem('div',null,'stat'+(side?' amber':''));row.append(elem('i'),elem('span',name),elem('strong',counts[side]+' / 36'));box.append(row);
  });
  const split=elem('div',null,'split'),stripe=elem('i');stripe.style.display='block';stripe.style.width=(counts[0]/36*100)+'%';split.append(stripe);box.append(split);
}
function clearSelection(){
  focus=null;notice('');draw();render();
}
function pick(id){
  notice('');
  if(!canAct()){
    if(inBattle())return;
    focus=focus===id?null:id;draw();render();return;
  }
  if(id===focus){clearSelection();return}
  if(focus===null){
    const {error}=commands.source(state.cells,match.side,id);
    if(error)notice(!regions[id].connected && state.cells[id].side===match.side?'Без снабжения. '+error:error);
    else focus=id;
  }else{
    const error=commands.add(state.cells,match.side,focus,id,randomKey(12),match.turn);
    if(error)notice(error);
    else {
      focus=null;
      runCommands();
    }
  }
  draw();render();
}
function renderMapHint(){
  const hint=byId('map-hint'),count=byId('march-count');
  hint.hidden=!inBattle();
  if(hint.hidden)return;
  const pending=commands.pending.size;
  const selection=focus===null?'':tileName(focus)+(regions[focus].connected?
    ' · Выбери цель.':' · Без снабжения. Выбери цель.');
  if(match.turn){
    const mine=match.turn.side===match.side,left=ordersLeft();
    count.hidden=false;
    count.className='turn'+(match.turn.side===1?' amber':'');
    count.textContent=turnTitle()+' · '+left+'/'+ORDERS_PER_TURN;
    byId('hint-text').textContent=problem || (!mine?'Соперник отдаёт приказы.':
      !left?'Выполняем приказы…':selection||'Выбери отряд, затем цель.');
    return;
  }
  count.className='';
  const waiting=[...commands.pending.values()].filter(o=>!o.sent).length;
  count.hidden=!pending;
  count.textContent=waiting?'В пути · '+(pending-waiting)+' / Ждут · '+waiting:'В пути · '+pending;
  byId('hint-text').textContent=problem || selection || (pending?'Можно выбрать следующий отряд.':'Коснись своей соты, затем цели.');
}
function render(){
  renderMapHint();
  actions.replaceChildren();clockDisplay();showInfo();byId('notice').textContent=inBattle()?'':problem;
  const picker=byId('pace-picker');
  picker.hidden=Boolean(match || room);
  picker.disabled=busy;
  const meter=byId('turn-info');
  meter.hidden=!inBattle() || !match.turn;
  if(!meter.hidden){
    const left=ordersLeft();
    meter.classList.toggle('amber',match.turn.side===1);
    byId('turn-count').textContent=left+' из '+ORDERS_PER_TURN;
    meter.querySelectorAll('i').forEach((el,i)=>el.classList.toggle('available',i<left));
  }
  const labels=(phase,head,sub)=>{byId('phase').textContent=phase;byId('heading').textContent=head;byId('subtitle').textContent=sub};
  if(!match){
    if(room&&invitation){
      const turns=inviteParams.get('pace')==='turns';
      labels('Приглашение',turns?'Пошаговый бой':'Реальное время',turns?
        'Ты играешь за янтарных. Бирюзовые начинают. У каждого по три приказа за ход.':
        'Ты играешь за янтарных. Как только ты войдёшь, оба игрока смогут отдавать приказы.');
      actions.append(button('Занять место',()=>action(join),true));
    }else if(room&&seat){
      labels('Твоя партия','Открытие партии',busy?'Загружаем карту острова.':'Продолжи с сохранённой позиции.');
      actions.append(button('Открыть партию',()=>action(restore),true));
    }else if(room){
      labels('Доступ в партию','Нужно приглашение','Попроси первого игрока скопировать ссылку из окна партии.');actions.append(button('На главную',()=>location.assign('/'),true));
    }else{
      labels('Режим боя','Новая партия','Захвати столицу соперника. На карте она отмечена звездой.');
      actions.append(button('Играть с ботом',()=>action(()=>create('bot')),true),
        button('Играть с другом',()=>action(()=>create('duel'))));
      const last=stored('latest');if(last&&stored(last))actions.append(button('Вернуться к партии',()=>location.assign(roomUrl(last))));
    }
    return;
  }
  const side=match.side;
  if(!match.ready){
    labels(match.turn?'Пошаговый бой':'Реальное время','Пригласи соперника',match.turn?
      'Отправь другу ссылку. Ты ходишь первым. У каждого по три приказа за ход.':
      'Отправь другу ссылку. Он займёт второе место и увидит ту же карту.');
    const invite=roomUrl(room,seat.invite), field=elem('input',null,'linkbox');field.value=invite;field.readOnly=true;field.setAttribute('aria-label','Ссылка для второго игрока');
    field.onclick=()=>field.select();
    actions.append(field,button('Скопировать приглашение',async()=>{
      try{await navigator.clipboard.writeText(invite);notice('Приглашение скопировано.')}
      catch{field.focus();field.select();notice('Ссылка выделена. Скопируй её и отправь другу.')}
    },true));return;
  }
  if(state.winner!==null){
    const draw=state.winner==='draw';
    labels('Партия завершена',draw?'Ничья':state.winner===side?'Ты победил!':match.mode==='bot'?'Победил бот':'Победил соперник',draw?(match.turn?'Ни у одной стороны нет доступных приказов.':'Обе столицы захвачены одновременно.'):SIDES[state.winner]+' захватили столицу.');
    actions.append(button('Новая партия',()=>location.assign('/'),true));return;
  }
  if(match.turn){
    labels('Пошаговый бой · Раунд '+(state.pulse+1),turnTitle(),
      'Ты за '+(side===0?'бирюзовых':'янтарных')+'. Снабжение после хода янтарных.');
  }else labels(match.mode==='bot'?'Ты — бирюзовые · Бот — янтарные':'Твоя сторона · '+SIDES[side],
    'Бой идёт','Захвати столицу соперника. Звезда отмечает её на карте.');
  for(const last of state.lastOrders){
    if(!last || last.from===null)continue;
    const who=last.side===side?'Ты':match.mode==='bot'?'Бот':'Соперник';
    detail(who+' · '+last.description+' · '+routeLabel(last),'last');
  }
}
const cameraGroup=world;
function camera(){
  const dx=view.w*(zoom-1)/2,dy=view.h*(zoom-1)/2;
  pan.x=clamp(pan.x,-dx,dx);pan.y=clamp(pan.y,-dy,dy);
  cameraGroup.setAttribute('transform','translate('+(view.w/2+pan.x)+' '+(view.h/2+pan.y)+') scale('+zoom+')');
  byId('scale').value=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(zoom)+'×';
}
function magnify(factor,anchor={x:0,y:0}){
  const next=clamp(zoom*factor,1,3),ratio=next/zoom;
  pan.x=anchor.x+(pan.x-anchor.x)*ratio;pan.y=anchor.y+(pan.y-anchor.y)*ratio;zoom=next;camera();
}
let hexPaths=[];
function geometry(){
  const w=svg.clientWidth,h=svg.clientHeight;if(!w||!h)return;
  view={w,h};svg.setAttribute('viewBox','0 0 '+w+' '+h);
  const tall=w<470;
  const a=Math.sqrt(3)/2;
  effects.replaceChildren();
  const base=tall?-.55:0;
  const cs=Math.cos(base),sn=Math.sin(base);
  const raw=TERRAIN.map(t=>({x:t.x*a*cs-t.y*1.5*sn,y:t.x*a*sn+t.y*1.5*cs}));
  const reachX=Math.max(...raw.map(p=>Math.abs(p.x)))+1,reachY=Math.max(...raw.map(p=>Math.abs(p.y)))+1;
  radius=Math.min((w-26)/(2*reachX),(h-38)/(2*reachY));
  centers=raw.map(p=>({x:p.x*radius,y:p.y*radius}));
  hexPaths=centers.map(p=>Array.from({length:6},(_,k)=>{
    const ang=base+(k*60-90)*Math.PI/180;return (k?'L':'M')+(p.x+radius*Math.cos(ang)).toFixed(2)+' '+(p.y+radius*Math.sin(ang)).toFixed(2);
  }).join(' ')+'Z');
  const shore=byId('coast');shore.replaceChildren();
  for(const [stroke,size,fill] of [['#42656a',15,'#42656a'],['#1b3c44',12,'#1b3c44'],['#69847f',6,'#69847f'],['#d9d4a9',3,'#d9d4a9']]){
    svgEl('path',{d:hexPaths.join(' '),fill,stroke,'stroke-width':size,'stroke-linejoin':'round'},shore);
  }
  const firstLayout=!tiles.childElementCount;
  camera();draw();
  if(firstLayout) revealIsland();
}
function draw(){
  if(!centers.length)return;
  const activeCell=document.activeElement?.dataset?.cell;
  tiles.replaceChildren();drawRoutes();
  state.cells.forEach((c,i)=>{
    const p=centers[i],src=focus===i;
    const reachable=canAct()&&focus!==null&&targetInRange(state.cells,match.side,focus,i,regions);
    const color=tileColor(c.side,i);
    const g=svgEl('g',{class:regions[i].connected?'cell':'cell cut-off',role:'button',tabindex:'0','data-cell':i,'aria-label':'Сота '+tileName(i)+'. '+describe(i),'aria-pressed':src},tiles);
    svgEl('path',{d:hexPaths[i],class:'hex',fill:color,stroke:'#36534e','stroke-width':1},g);
    svgEl('path',{d:hexPaths[i],fill:'url(#facet)','pointer-events':'none'},g);
    if(!regions[i].connected)
      svgEl('path',{d:hexPaths[i],fill:'url(#cut-hatch)','pointer-events':'none'},g);
    if (match && state.lastOrders[1-match.side]?.to===i && !src && c.side!==match.side) {
      // Mark the bot's destination while the player considers the next order.
      svgEl('path',{d:hexPaths[i],transform:'translate('+p.x+' '+p.y+') scale(.91) translate('+(-p.x)+' '+(-p.y)+')',
        fill:'none',stroke:'#fff1bb','stroke-width':2.5,'pointer-events':'none'},g);
    }
    const symbol=mark(i);
    const f=clamp(radius*.53,12,24),dy=symbol?radius*.22:0;
    const n=svgEl('text',{x:p.x,y:p.y+dy,'font-size':f,'text-anchor':'middle','dominant-baseline':'central'},g);n.textContent=c.units;
    if(symbol){const m=svgEl('text',{x:p.x,y:p.y-radius*.36,'font-size':clamp(radius*.47,10,20),'text-anchor':'middle','dominant-baseline':'central'},g);m.textContent=symbol}
    if(src||reachable){
      const enemy=c.side!==match?.side;
      const style=src?'source':enemy?'hostile':'friendly';
      svgEl('path',{d:hexPaths[i],class:'outline '+style,transform:'translate('+p.x+' '+p.y+') scale(.87) translate('+(-p.x)+' '+(-p.y)+')',
        fill:'none','pointer-events':'none'},g);
    }
    g.onkeydown=e=>{
      if(e.repeat)return;
      if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(i)}
    };
    if(String(i)===activeCell)g.focus({preventScroll:true});
  });
  // Recent destinations stay legible after transient travel effects fade.
  for(const order of state.lastOrders){
    if(!order || order.from===null || order.to===null || order.from===order.to || order.result==='stopped') continue;
    if(order.result==='capture' && state.cells[order.to].side!==order.side)continue;
    const start=centers[order.from],end=centers[order.to];
    const angle=Math.atan2(end.y-start.y,end.x-start.x);
    const x=end.x-Math.cos(angle)*radius*.84,y=end.y-Math.sin(angle)*radius*.84;
    const edge=svgEl('path',{d:'M-5 -5 L3 0 L-5 5',transform:'translate('+x+' '+y+') rotate('+(angle*180/Math.PI)+') scale('+clamp(radius/40,.62,1.3)+')',
      fill:'none',stroke:'#153231','stroke-width':5,'stroke-linecap':'round','stroke-linejoin':'round',
      'pointer-events':'none','aria-hidden':'true'},tiles);
    const marker=edge.cloneNode();
    marker.setAttribute('stroke',teamInk[order.side]);marker.setAttribute('stroke-width',2.8);tiles.append(marker);
  }
}
const contacts=new Map();let moved=false,start=null;
const point=e=>{const box=svg.getBoundingClientRect();return {x:e.clientX-box.left-view.w/2,y:e.clientY-box.top-view.h/2}};
function centroid(a,b){return {x:(a.x+b.x)/2,y:(a.y+b.y)/2}}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
svg.onpointerdown=e=>{
  if(e.button!==0)return;
  const p=point(e);contacts.set(e.pointerId,p);svg.setPointerCapture(e.pointerId);
  if(contacts.size===1){
    start={...p,id:e.target.closest('[data-cell]')?.dataset.cell};moved=false;
  }else moved=true;
};
svg.onpointermove=e=>{
  const old=contacts.get(e.pointerId);if(!old)return;
  const p=point(e);
  if(contacts.size===1){
    if(distance(p,start)>(e.pointerType==='touch'?10:5))moved=true;
    if(moved){pan.x+=p.x-old.x;pan.y+=p.y-old.y;camera();svg.classList.add('drag')}
  }else if(contacts.size===2){
    const other=[...contacts.entries()].find(([id])=>id!==e.pointerId)[1];
    const a=centroid(old,other),b=centroid(p,other),d=distance(old,other);
    if(d>2){magnify(distance(p,other)/d,a);pan.x+=b.x-a.x;pan.y+=b.y-a.y;camera()}
  }
  contacts.set(e.pointerId,p);
};
svg.onpointerup=e=>{
  if(!contacts.has(e.pointerId))return;
  if(contacts.size===1&&!moved){if(start.id!=null)pick(Number(start.id));else clearSelection()}
  contacts.delete(e.pointerId);svg.classList.remove('drag');
};
svg.onpointercancel=svg.onlostpointercapture=e=>{if(!contacts.delete(e.pointerId))return;moved=true;svg.classList.remove('drag')};
svg.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-clamp(e.deltaY*(e.deltaMode===1?16:1),-150,150)*.003),point(e))},{passive:false});
svg.oncontextmenu=e=>e.preventDefault();
svg.addEventListener('keydown',e=>{
  if(['+','=','-','−'].includes(e.key)){e.preventDefault();magnify(e.key==='-'||e.key==='−'?1/1.42:1.42)}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape' && !byId('guide').open)clearSelection()});
byId('rules').onclick=()=>byId('guide').showModal();byId('close').onclick=()=>byId('guide').close();
new ResizeObserver(()=>{
  if (view.w!==svg.clientWidth || view.h!==svg.clientHeight) geometry();
}).observe(svg);
geometry();render();
if(room&&seat)action(restore);
async function poll(){
  if(locked||busy||!match||state.winner!==null||document.hidden)return;
  locked=true;try{accepted(await request());if(problem==='Связь прервалась. Восстанавливаем…')notice('')}
  catch{if(!busy)notice('Связь прервалась. Восстанавливаем…')}finally{locked=false}
}
setInterval(clockDisplay,150);setInterval(poll,850);document.addEventListener('visibilitychange',poll);
