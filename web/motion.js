// Effects live in the map's coordinate system and never intercept a tap.
const effects=document.getElementById('effects');
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
const teamInk=["#95ffe3","#ffda91"];
const teamDark=["#06584f","#893915"];

function tileColor(side,id) {
  const tones=side?["#dc692d","#e47732","#d9602a"]:["#129c94","#10aba0","#14958f"];
  return tones[id%3];
}

function transient(node,frames,duration,delay=0,easing='ease-out') {
  node.style.opacity='0';
  const animation=node.animate(frames,{duration,delay,easing,fill:'forwards'});
  animation.onfinish=()=>node.remove();
}

function revealIsland() {
  if (reducedMotion.matches) return;
  for (const cell of tiles.querySelectorAll('.cell')) {
    const {x,y}=TERRAIN[cell.dataset.cell];
    cell.animate([{opacity:.25,transform:'translateY(9px)'},{opacity:1,transform:'translateY(0)'}],
      {duration:420,delay:Math.abs(x)*24+(y+2)*26,easing:'cubic-bezier(.16,.76,.25,1)',fill:'backwards'});
  }
}

function route(from,to) {
  const a=centers[from],b=centers[to];
  const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
  const lift=NEIGHBORS[from].includes(to)?0:Math.min(radius*1.6,length*.24);
  // Bend long paths inwards, keeping discs on the map near the coast.
  const bend=(dx*(a.y+b.y)-dy*(a.x+b.x)>0?-1:1)*lift;
  const midX=(a.x+b.x)/2-dy/length*bend,midY=(a.y+b.y)/2+dx/length*bend;
  return 'M'+a.x+' '+a.y+' Q'+midX+' '+midY+' '+b.x+' '+b.y;
}

function drawRoutes() {
  const routes=byId('routes');
  routes.replaceChildren();
  for (const {from,to,sent} of commands.pending.values()) {
    const d=route(from,to);
    svgEl('path',{d,fill:'none',stroke:'#183f42','stroke-width':4,opacity:.5},routes);
    svgEl('path',{class:'dispatch',d,fill:'none',stroke:sent?'#fff9d8':'#87f7eb',
      'stroke-linecap':'round','stroke-width':2,'stroke-dasharray':'3 7'},routes);
  }
}

function impact(point,ink,delay,scale=1) {
  const size=radius*scale;
  const ring=svgEl('circle',{cx:point.x,cy:point.y,r:size,stroke:ink,'stroke-width':3,fill:'none',class:'centered'},effects);
  transient(ring,[{opacity:.95,transform:'scale(.16)'},{opacity:0,transform:'scale(1.25)'}],460,delay);
}

function sparks(point,delay,finale=false) {
  const {x,y}=point;
  const size=radius*(finale?2.5:1);
  const light=svgEl('circle',{cx:x,cy:y,r:size,fill:'url(#glint)'},effects);
  transient(light,[{opacity:0},{opacity:.9,offset:.12},{opacity:0}],380,delay);
  const count=finale?26:10;
  for(let i=0;i<count;i++){
    const angle=(i+.28)*Math.PI*2/count;
    const reach=size*(.72+(i%5)*.11);
    const group=svgEl('g',{transform:'translate('+x+' '+y+') rotate('+(angle*180/Math.PI)+')'},effects);
    const streak=svgEl('path',{d:'M0 0h'+(size*.17),stroke:i%2?'#fffad9':'#ffd072',
      'stroke-linecap':'round','stroke-width':clamp(radius*.055,1.4,3)},group);
    streak.style.opacity='0';
    const animation=streak.animate([{opacity:1,transform:'translateX(0)'},{opacity:0,transform:'translateX('+reach+'px)'}],
      {duration:(finale?720:360)+i%3*70,easing:'ease-out',delay,fill:'forwards'});
    animation.onfinish=()=>group.remove();
  }
}

function floatLabel(id,text,ink,delay) {
  const p=centers[id],size=clamp(radius*.38,11,17);
  const tag=svgEl('text',{x:p.x,y:p.y-radius*.5,fill:ink,stroke:'#132f32','stroke-width':3.5,
    'paint-order':'stroke','stroke-linejoin':'round','text-anchor':'middle','font-size':size,'font-weight':750},effects);
  tag.textContent=text;
  transient(tag,[{opacity:0,transform:'translateY(3px)'},{opacity:1,offset:.18},
    {opacity:1,offset:.6},{opacity:0,transform:'translateY('+(-radius*.64)+'px)'}],760,delay);
}

function travel(move,delay) {
  const {from,to,amount,side}=move;
  const path=route(from,to);
  const ink=teamInk[side],dark=teamDark[side];
  const trail=svgEl('path',{d:path,stroke:dark,'stroke-width':5,fill:'none','stroke-linecap':'round'},effects);
  const length=trail.getTotalLength(),stop=move.result==='stopped' ? .5 : 1;
  const easing=move.clash?'linear':'cubic-bezier(.33,.05,.4,1)';
  const duration=move.clash?380*stop:clamp(280+length*.52,320,620);
  const highlight=svgEl('path',{d:path,stroke:ink,'stroke-width':2.5,fill:'none','stroke-linecap':'round'},effects);
  for(const line of [trail,highlight]){
    line.setAttribute('stroke-dasharray',length+' '+length);
    line.animate([{strokeDashoffset:length},{strokeDashoffset:length*(1-stop)}],
      {duration,delay,easing,fill:'forwards'});
    transient(line,[{opacity:.82},{opacity:.9,offset:.7},{opacity:0}],duration/.7,delay,'linear');
  }
  const size=clamp(radius*.32,9,16);
  const disc=svgEl('g',{'data-flight':side},effects);
  svgEl('circle',{r:size+1,cy:1.75,fill:'#142a33','fill-opacity':.48},disc);
  svgEl('circle',{r:size,fill:dark,stroke:ink,'stroke-width':2},disc);
  const number=svgEl('text',{fill:'#fffbe5','text-anchor':'middle','dominant-baseline':'central',
    'font-size':size*(amount>99 ? .76 : 1.03),'font-weight':750},disc);
  number.textContent=amount;
  if (move.clash && move.clash<amount) {
    // At the midpoint only survivors continue toward the destination.
    const survivors=number.cloneNode();
    survivors.textContent=amount-move.clash;
    disc.append(survivors);
    number.animate([{opacity:1},{opacity:0}],{delay:delay+190,duration:1,fill:'both'});
    survivors.animate([{opacity:0},{opacity:1}],{delay:delay+190,duration:1,fill:'both'});
  }
  const frames=[];
  for(let step=0;step<=20;step++){
    const t=step/20,point=trail.getPointAtLength(length*stop*t);
    const scale=.75+Math.sin(Math.PI*t)*.4;
    frames.push({transform:'translate('+point.x+'px,'+point.y+'px) scale('+scale+')',opacity:Math.min(1,t*9,(1-t)*9)});
  }
  transient(disc,frames,duration,delay,easing);
  if(move.clash && side===0) sparks(trail.getPointAtLength(length/2),delay+190);
  return delay+duration;
}

function animateArrival(move,arrival) {
  const {side,to,result}=move;
  const point=centers[to],ink=teamInk[side];
  if (result==='transfer') {
    impact(point,ink,arrival);
    floatLabel(to,'+'+move.amount,ink,arrival);
    return;
  }
  const capture=result==='capture',finale=capture && TERRAIN[to].capital;
  if (capture) {
    // Animate paint on the tile, keeping the hit area and current count available.
    const hex=tiles.querySelector('[data-cell="'+to+'"] .hex');
    if (hex && state.cells[to].side===side) {
      hex.animate([{fill:tileColor(1-side,to)},{fill:ink,offset:.42},{fill:tileColor(side,to)}],
        {delay:arrival-95,duration:290,fill:'backwards',easing:'ease-out'});
    }
    const tint=svgEl('path',{d:hexPaths[to],fill:ink,stroke:'#fff5cc','stroke-width':3,class:'centered'},effects);
    transient(tint,[{opacity:.8,transform:'scale(.12)'},{opacity:.48,offset:.5},
      {opacity:0,transform:'scale(1)'}],400,arrival-45);
  } else {
    floatLabel(to,'Отбито',teamInk[1-side],arrival);
  }
  sparks(point,arrival,finale);
  impact(point,capture?ink:'#ffb49a',arrival,finale?2:1);
  if (finale) {
    impact(point,'#ffec9c',arrival+210,2.4);
    impact(point,ink,arrival+400,2.9);
  }
}

function animateChanges(frames,revision) {
  if (reducedMotion.matches || document.hidden || !centers.length) return;
  const recent=frames.filter(frame=>frame.revision>revision);
  recent.forEach(({moves,fed},index)=>{
    const delay=index*Math.min(140,400/recent.length);
    // Every disc travels in parallel. Show one total per destination instead
    // of drawing several numbers and hit flashes on top of each other.
    const arrivals=new Map();
    for(const move of moves) {
      const arrival=travel(move,delay);
      if(move.result==='stopped')continue;
      const previous=arrivals.get(move.to);
      const event=previous && move.result==='transfer' ? previous.event : {...move};
      if(previous && previous.event.result==='transfer' && move.result==='transfer')
        event.amount+=move.amount;
      arrivals.set(move.to,{event,time:Math.max(previous?.time??0,arrival)});
    }
    for(const {event,time} of arrivals.values()) animateArrival(event,time);
    for(const id of fed) {
      const ink=teamInk[state.cells[id].side];
      floatLabel(id,'+1',ink,arrivals.has(id)?arrivals.get(id).time+540:delay);
    }
  });
}

reducedMotion.addEventListener('change',()=>effects.replaceChildren());
document.addEventListener('visibilitychange',()=>{if(document.hidden)effects.replaceChildren()});
