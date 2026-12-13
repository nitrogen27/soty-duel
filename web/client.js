const byId=id=>document.getElementById(id);
const svg=byId('map'),world=byId('world'),tiles=byId('tiles'),actions=byId('actions');
const SVG='http://www.w3.org/2000/svg';
const url=new URL(location.href);
let room=/^[a-f0-9]{32}$/.test(url.searchParams.get('g')||'')?url.searchParams.get('g'):null;
const inviteParams=new URLSearchParams(location.hash.slice(1));
let invitation=inviteParams.get('invite');
let choosing=false,training=false,lessonStep=0,turnView=false;
let match=null,state=newGame(),focus=null,busy=false,problem='',locked=false;
let zoom=1,pan={x:0,y:0},view={w:1,h:1},centers=[],radius=1;
const commands=new Commands();
let regions=territoryMap(state.cells);
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const randomKey=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');
const pref='soty-v1:';
function stored(k){try{return JSON.parse(localStorage.getItem(pref+k))}catch{return null}}
function save(k,v){try{localStorage.setItem(pref+k,JSON.stringify(v))}catch{throw Error('Разреши хранение данных в браузере, чтобы сохранить место в партии.')}}
// An invitation opened in another tab can join without overwriting the host seat.
const secondSeat=room && stored(room)?.invite &&
  (url.searchParams.get('seat')==='2'||(invitation && invitation===stored(room).invite));
const seatKey=secondSeat?room+':guest':room;
let seat=room?stored(seatKey):null;
function roomUrl(id,inv){const u=new URL(location.pathname,location.origin);u.searchParams.set('g',id);if(!inv&&secondSeat&&id===room)u.searchParams.set('seat','2');if(inv)u.hash='invite='+inv+(match?.turn?'&pace=turns':'');return u.href}
function svgEl(name,attrs={},parent){const e=document.createElementNS(SVG,name);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);parent?.append(e);return e}
function elem(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
function tileName(i){return String.fromCharCode(65+TERRAIN[i].y+2)+(TERRAIN[i].x+11)}
function describe(i){
  const c=state.cells[i];
  return [SIDES[c.side],TERRAIN[i].capital?'Столица':null,BUILDINGS[c.building]||'Без постройки','Бойцы: '+c.units,regions[i].connected?null:'Без снабжения'].filter(Boolean).join(' · ');
}
function button(text,onClick,primary=false,disabled=false){const b=elem('button',text,primary?'action':'small');b.type='button';b.disabled=busy||disabled;b.onclick=onClick;return b}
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
    if(state.winner!==null && !seat.finished){
      seat.finished=true;try{save(seatKey||room,seat)}catch{}
      chime(state.winner===match.side?[392,494,587,784]:[330,294,220]);
    }
    runCommands();
    if(focus!==null && (!canAct() || commands.source(state.cells,match.side,focus).error))focus=null;
    if(!byId('battle').hidden)draw();
    render();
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
  seat=seat||{key:randomKey(24)};save(seatKey,seat);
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
function resetView(){pan={x:0,y:0};zoom=1}
function startLesson(){
  training=true;lessonStep=0;focus=null;problem='';resetView();
  state=newGame();regions=territoryMap(state.cells);
  match={side:0,ready:true,mode:'practice',nextAt:null};
  render();
}
function finishLesson(setup=false){
  match=null;training=false;focus=null;problem='';choosing=setup;
  state=newGame();regions=territoryMap(state.cells);
  render();
}
const lessons=[
  [8,3,'Выбери столицу с 7 бойцами.','Перебрось отряд в подсвеченную соту с 4 бойцами.'],
  [3,35,'Теперь выбери отряд из 10 бойцов.','Атакуй соседнюю янтарную соту с 4 защитниками.']
];
function trainAt(id){
  if(lessonStep===lessons.length)return;
  const [from,to]=lessons[lessonStep];
  if(id===focus){clearSelection();return}
  if(focus===null && id===from){focus=id;chime([440])}
  else if(focus===from && id===to){
    const order=validateOrder(state,0,{from,to,kind:'march'});
    const next=resolveBatch(state,[{...order,side:0}]);
    focus=null;lessonStep++;state=next.state;regions=territoryMap(state.cells);
    draw();render();chime([392,523,659]);
    animateChanges([{revision:1,moves:next.moves,fed:[]}],0);
    return;
  }else problem='Коснись подсвеченной соты.';
  draw();render();
}
function clearSelection(){focus=null;notice('');draw();render()}
function pick(id){
  notice('');
  if(training){trainAt(id);return}
  if(!canAct())return;
  if(id===focus){clearSelection();return}
  if(focus===null){
    const {error}=commands.source(state.cells,match.side,id);
    if(error)notice(!regions[id].connected && state.cells[id].side===match.side?'Без снабжения. '+error:error);
    else {focus=id;chime([440])}
  }else{
    const error=commands.add(state.cells,match.side,focus,id,randomKey(12),match.turn);
    if(error)notice(error);
    else {
      chime(state.cells[id].side===match.side?[330,494]:[247,196]);
      focus=null;
      runCommands();
    }
  }
  draw();render();
}
function renderMapHint(){
  if(!inBattle())return;
  const hint=byId('hint-text'),meter=byId('turn-info');
  meter.hidden=!match.turn;
  if(training){
    const step=lessons[lessonStep];
    hint.textContent=problem||(step?step[focus===null?2:3]:'Сота твоя! Осталось 5 бойцов. Для победы захвати столицу.');
    byId('train-done').hidden=!!step;
    return;
  }
  byId('train-done').hidden=true;
  const selection=focus===null?'':tileName(focus)+' · '+(regions[focus].connected?'':'Без снабжения · ')+
    (TERRAIN[focus].capital?'Столица':BUILDINGS[state.cells[focus].building]||'Отряд')+' · Выбери цель';
  if(match.turn){
    const mine=match.turn.side===match.side,left=ordersLeft();
    byId('turn-title').textContent=turnTitle();
    byId('turn-count').textContent=left+'/3';
    meter.style.setProperty('--current',teamInk[match.turn.side]);
    byId('pips').querySelectorAll('i').forEach((el,i)=>el.classList.toggle('available',i<left));
    hint.textContent=problem||(!mine?'Раунд '+(state.pulse+1)+' · Ждём соперника':!left?'Выполняем приказы…':selection||'Выбери отряд, затем цель');
  }else{
    const pending=commands.pending.size,waiting=[...commands.pending.values()].filter(o=>!o.sent).length;
    hint.textContent=problem||selection||(pending?'В пути · '+(pending-waiting)+(waiting?'   Ждут · '+waiting:''):'Выбери отряд, затем цель');
  }
}
function showHUD(){
  const mine=match.side,count=state.cells.filter(c=>c.side===mine).length;
  byId('own-count').textContent=count;
  byId('other-count').textContent=36-count;
  byId('opponent-name').textContent=training?'Урок':match.mode==='bot'?'Бот':'Соперник';
  byId('balance').style.width=count/36*100+'%';
  byId('score').classList.toggle('amber',mine===1);
  byId('score').setAttribute('aria-label','Твои соты — '+count+', у соперника — '+(36-count));
  if(!training){
    byId('mode-label').textContent=match.turn?'Раунд '+(state.pulse+1)+' · '+turnTitle():'Реальное время · Бой идёт';
    const reports=byId('reports');
    reports.replaceChildren(elem('p','Ты за '+(mine?'янтарных':'бирюзовых')+'. '+(match.turn?'Снабжение после хода янтарных.':'Снабжение каждые 6 секунд.')));
    const cut=regions.filter(r=>!r.connected&&r.side===mine).length;
    if(cut)reports.append(elem('p','Без снабжения · '+cut+' из '+count));
    for (const last of state.lastOrders)if(last && last.from!==null){
      const who=last.side===mine?'Ты':match.mode==='bot'?'Бот':'Соперник';
      reports.append(elem('p',who+' · '+last.description+' · '+routeLabel(last),'last'));
    }
  }
  renderMapHint();clockDisplay();
}
function render(){
  const playing=!!inBattle(),home=!room&&!choosing&&!training;
  const first=byId('battle').hidden;
  const showFinal=match?.ready&&state.winner!==null;
  byId('battle').hidden=!playing&&!showFinal;
  byId('splash').hidden=!home;
  byId('lobby').hidden=playing||home;
  byId('menu').hidden=!playing;
  byId('stage').classList.toggle('playing',playing);
  byId('stage').classList.toggle('training',training);
  byId('rules').hidden=playing||(!home&&!room);
  if(!home)stopExample();
  if(home){playExample();return}
  if(!byId('battle').hidden && first){resetView();geometry()}
  if(playing){
    setSymbol('menu',training?'cross':'menu-bars',training?'Закончить обучение':'Меню партии');
    showHUD();return;
  }
  if(showFinal){
    document.querySelectorAll('dialog[open]').forEach(d=>d.close());
    byId('score').hidden=byId('map-hint').hidden=true;
    byId('back').hidden=false;
  }
  actions.replaceChildren();
  byId('back').disabled=busy;
  byId('notice').textContent=problem;
  byId('options').hidden=Boolean(room||match);
  const labels=(phase,head,sub)=>{byId('phase').textContent=phase;byId('heading').textContent=head;byId('subtitle').textContent=sub};
  if(!match){
    if(room&&invitation){
      const turns=inviteParams.get('pace')==='turns';
      labels('Приглашение',turns?'Пошаговый бой':'Реальное время',turns?
        'Ты за янтарных. Бирюзовые начинают. У каждого по три приказа за ход.':
        'Ты за янтарных. Как только ты войдёшь, оба игрока смогут отдавать приказы.');
      actions.append(button('Занять место',()=>action(join),true));
    }else if(room&&seat){
      labels('Твоя партия','Открытие партии',busy?'Загружаем карту острова.':'Продолжи с сохранённой позиции.');
      if(!busy)actions.append(button('Открыть партию',()=>action(restore),true));
    }else if(room){
      labels('Доступ в партию','Нужно приглашение','Попроси первого игрока скопировать ссылку из окна партии.');actions.append(button('На главную',()=>location.assign('/'),true));
    }else{
      labels('Два перешейка','Новая партия','');
      const duel=byId('opponent').querySelector(':checked').value==='duel';
      const turns=byId('pace-picker').querySelector(':checked').value==='turns';
      byId('summary').textContent=turns?'По три приказа за ход, без таймера. Снабжение после каждого раунда.':'Оба ходят одновременно. Новые бойцы появляются каждые 6 секунд.';
      actions.append(button(duel?'Создать приглашение':'Начать бой',()=>action(()=>create(duel?'duel':'bot')),true));
    }
    return;
  }
  const side=match.side;
  if(!match.ready){
    labels(match.turn?'Пошаговый бой':'Реальное время','Пригласи соперника',match.turn?
      'Отправь другу ссылку. Ты ходишь первым. У каждого по три приказа за ход.':
      'Отправь другу ссылку. Бой начнётся, когда он займёт второе место.');
    const invite=roomUrl(room,seat.invite), field=elem('input',null,'linkbox');field.value=invite;field.readOnly=true;field.setAttribute('aria-label','Ссылка для второго игрока');
    field.onclick=()=>field.select();
    actions.append(field,button('Скопировать приглашение',async()=>{
      try{await navigator.clipboard.writeText(invite);notice('Приглашение скопировано.')}
      catch{field.focus();field.select();notice('Ссылка выделена. Скопируй её и отправь другу.')}
    },true));return;
  }
  if(showFinal){
    const draw=state.winner==='draw';
    labels('Партия завершена',draw?'Ничья':state.winner===side?'Ты победил!':match.mode==='bot'?'Победил бот':'Победил соперник',draw?(match.turn?'Ни у одной стороны нет доступных приказов.':'Обе столицы захвачены одновременно.'):SIDES[state.winner]+' захватили столицу.');
    actions.append(button('Новая партия',()=>location.assign('/'),true));
  }
}
const cameraGroup=world;
function camera(){
  const dx=view.w*(zoom-1)/2,dy=view.h*(zoom-1)/2;
  pan.x=clamp(pan.x,-dx,dx);pan.y=clamp(pan.y,-dy,dy);
  cameraGroup.setAttribute('transform','translate('+(view.w/2+pan.x)+' '+(view.h/2+pan.y)+') scale('+zoom+')');
  byId('scale').setAttribute('aria-label',zoom>=1.95?'Сбросить масштаб':'Увеличить карту');
  byId('scale').textContent=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(zoom)+'×';
}
function magnify(factor,anchor={x:0,y:0}){
  const next=clamp(zoom*factor,1,3),ratio=next/zoom;
  pan.x=anchor.x+(pan.x-anchor.x)*ratio;pan.y=anchor.y+(pan.y-anchor.y)*ratio;zoom=next;camera();
}
let hexPaths=[];
function geometry(){
  const w=svg.clientWidth,h=svg.clientHeight;if(!w||!h||!match)return;
  view={w,h};svg.setAttribute('viewBox','0 0 '+w+' '+h);
  const vertical=(w<h)!==turnView;
  const padding=parseFloat(getComputedStyle(byId('tools')).top)||0;
  const gap=Math.min(h*.21,Math.max(padding+(w<h?57:48),Math.min(h*.106,94)));
  const layout=layoutIsland(Math.max(100,w-Math.min(w*.06,80)),Math.max(100,h-gap*2-12),match.side,vertical);
  radius=layout.radius;centers=layout.centers;
  effects.replaceChildren();
  hexPaths=centers.map(p=>polygon(p.x,p.y,radius,vertical?0:-90));
  const shore=byId('coast');shore.replaceChildren();
  const d=hexPaths.join(' ');
  for(const [stroke,size,offset] of [['#05263e',.44,.14],['#76c9d0',.29,.1],['#e1f4e3',.21,.09],['#765639',.18,.085],['#c99451',.16,.045],['#ffe1a0',.13,0],['#183335',.06,0]]){
    svgEl('path',{d,fill:stroke,stroke,'stroke-width':Math.max(size*radius,1),transform:'translate(0 '+offset*radius+')','stroke-linejoin':'round',opacity:size===.44?.45:1},shore);
  }
  const firstLayout=!tiles.childElementCount;
  camera();draw();
  if(firstLayout)revealIsland();
}
function draw(){
  if(!centers.length)return;
  const activeCell=document.activeElement?.dataset?.cell;
  tiles.replaceChildren();drawRoutes();
  state.cells.forEach((c,i)=>{
    const p=centers[i],src=focus===i;
    const reachable=!training&&canAct()&&focus!==null&&targetInRange(state.cells,match.side,focus,i,regions);
    const color=tileColor(c.side,i);
    const g=svgEl('g',{class:regions[i].connected?'cell':'cell cut-off',role:'button',tabindex:'0','data-cell':i,'aria-label':'Сота '+tileName(i)+'. '+describe(i),'aria-pressed':src},tiles);
    svgEl('path',{d:hexPaths[i],class:'hex',fill:color,stroke:'#123c46','stroke-width':clamp(radius*.036,1,3)},g);
    svgEl('path',{d:hexPaths[i],fill:'url(#facet)','pointer-events':'none'},g);
    if(!regions[i].connected)
      svgEl('path',{d:hexPaths[i],fill:'url(#cut-hatch)','pointer-events':'none'},g);
    if (match && state.lastOrders[1-match.side]?.to===i && !src && c.side!==match.side) {
      // Mark the bot's destination while the player considers the next order.
      svgEl('path',{d:hexPaths[i],transform:'translate('+p.x+' '+p.y+') scale(.91) translate('+(-p.x)+' '+(-p.y)+')',
        fill:'none',stroke:'#fff1bb','stroke-width':2.5,'pointer-events':'none'},g);
    }
    const symbol=building(i,c),f=clamp(radius*.53,12,32)*(c.units>=1000?.7:c.units>=100?.87:1);
    const dy=symbol?radius*.22:0;
    const inset=scale=>'translate('+p.x+' '+p.y+') scale('+scale+') translate('+(-p.x)+' '+(-p.y)+')';
    svgEl('path',{d:hexPaths[i],transform:inset(.946),fill:'none',stroke:teamInk[c.side],'stroke-opacity':'.48','stroke-width':clamp(radius*.02,.6,1.7)},g);
    if(TERRAIN[i].capital)svgEl('path',{d:hexPaths[i],transform:inset(.9),fill:'none',stroke:'#ffdf77','stroke-width':clamp(radius*.055,1.3,4)},g);
    const n=svgEl('text',{x:p.x,y:p.y+dy,'font-size':f,class:'troops'},g);n.textContent=c.units;
    if(symbol)iconAt(g,symbol,p.x,p.y-radius*.33,clamp(radius*(symbol==='crown'?.68:.51),12,48),'#ffedc2');
    if(training && lessons[lessonStep]?.[focus===null?0:1]===i)
      svgEl('path',{class:'lesson-glow',d:hexPaths[i],transform:inset(.87),fill:'#ffffa0','fill-opacity':.14,stroke:'#fffbac','stroke-width':clamp(radius*.09,3,7)},g);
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
initTools();initExamples();
byId('train-done').onclick=()=>finishLesson(true);
new ResizeObserver(()=>{
  if (view.w!==svg.clientWidth || view.h!==svg.clientHeight){resetView();geometry()}
}).observe(svg);
if(room&&seat)action(restore);else render();
async function poll(){
  if(training||locked||busy||!match||state.winner!==null||document.hidden)return;
  locked=true;try{accepted(await request());if(problem==='Связь прервалась. Восстанавливаем…')notice('')}
  catch{if(!busy)notice('Связь прервалась. Восстанавливаем…')}finally{locked=false}
}
setInterval(clockDisplay,150);setInterval(poll,850);document.addEventListener('visibilitychange',poll);
