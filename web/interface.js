// Home screen and the heads-up display share the same symbols and colour palette.
function setSymbol(id,icon,label){
  const b=byId(id);
  b.querySelector('use').setAttribute('href','#'+icon);
  b.title=label;b.setAttribute('aria-label',label);
}
let audioContext;
function chime(notes) {
  if(!audioContext || !soundOn)return;
  notes.forEach((f,i)=>{
    const t=audioContext.currentTime+i*.065;
    const oscillator=audioContext.createOscillator(),gain=audioContext.createGain();
    oscillator.frequency.value=f;
    gain.gain.setValueAtTime(.001,t);gain.gain.exponentialRampToValueAtTime(.07,t+.012);
    gain.gain.exponentialRampToValueAtTime(.001,t+.28);
    oscillator.connect(gain);gain.connect(audioContext.destination);
    oscillator.start(t);oscillator.stop(t+.32);
  });
}
let soundOn=false;
function initTools(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  byId('sound').hidden=byId('menu-sound').hidden=!Audio;
  const audioLabel=()=>{
    const label=soundOn?'Выключить звук':'Включить звук';
    setSymbol('sound',soundOn?'speaker':'silent',label);
    byId('menu-sound').textContent=label;
  };
  soundOn=!!Audio && stored('audio')===true;
  audioLabel();
  document.addEventListener('pointerdown',()=>{
    if(!soundOn)return;
    audioContext??=new Audio();if(audioContext.state==='suspended')audioContext.resume();
  },{passive:true});
  byId('menu-sound').onclick=byId('sound').onclick=()=>{
    soundOn=!soundOn;
    if(soundOn){audioContext??=new Audio();audioContext.resume();chime([392,523,659])}
    audioLabel();try{save('audio',soundOn)}catch{}
  };
  const full=byId('fullscreen');
  full.hidden=!document.fullscreenEnabled;
  full.onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{full.hidden=true}
  };
  document.addEventListener('fullscreenchange',()=>setSymbol('fullscreen',document.fullscreenElement?'contract':'expand',document.fullscreenElement?'Выйти из полноэкранного режима':'На весь экран'));
  byId('rotate').onclick=()=>{
    turnView=!turnView;resetView();geometry();
  };
  byId('scale').onclick=()=>{
    if(zoom>=1.95){resetView();camera()}else magnify(zoom<1.38?1.5/zoom:2.1/zoom);
  };
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.querySelector('.dismiss').onclick=()=>dialog.close();
    dialog.onclick=e=>{
      const r=dialog.getBoundingClientRect();
      if(e.target===dialog && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();
    };
  }
  byId('rules').onclick=byId('menu-rules').onclick=()=>{
    byId('practice').hidden=!!room||training;
    byId('guide').showModal();byId('guide').scrollTop=0;
  };
  byId('practice').onclick=()=>{byId('guide').close();startLesson()};
  byId('menu').onclick=()=>{
    if(training){finishLesson();return}
    byId('game-menu').showModal();
  };
  byId('continue').onclick=()=>byId('game-menu').close();
  byId('back').onclick=()=>{
    if(room){location.assign('/');return}
    choosing=false;notice('');render();
  };
  byId('start').onclick=()=>{
    choosing=true;chime([392,523]);render();
  };
  const last=stored('latest');
  if(last && stored(last) && !stored(last).finished){
    byId('resume').hidden=false;
    byId('resume').onclick=()=>location.assign(roomUrl(last));
  }
  byId('options').onchange=render;
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
    if(choosing&&!room&&!training){choosing=false;render()}
    else if(inBattle())clearSelection();
  });
}

function iconAt(parent,type,x,y,size,color){
  svgEl('use',{href:'#'+type,x:x-size/2,y:y-size/2,width:size,height:size,color,'pointer-events':'none'},parent);
}
function building(id,c){
  if(TERRAIN[id].capital)return 'crown';
  return c.building==='field'?'wheat':c.building==='barracks'?'fort':null;
}
function polygon(x,y,r,angle=-90){
  return Array.from({length:6},(_,i)=>{
    const a=(angle+i*60)*Math.PI/180;
    return (i?'L':'M')+(x+r*Math.cos(a)).toFixed(2)+' '+(y+r*Math.sin(a)).toFixed(2);
  }).join(' ')+'Z';
}
function sampleToken(parent,x,id,c){
  const box=svgEl('g',{transform:'translate('+x+' 48)'},parent);
  const gold=TERRAIN[id].capital;
  for(const [offset,r,fill,stroke] of [
    [5,45,'#0a1e2b','#04162a'],[3,44,teamDark[c.side],'#0c2132'],
    [0,44,tileColor(c.side,id),gold?'#ffd36f':teamInk[c.side]],[0,41,'url(#facet)',teamDark[c.side]]]){
    svgEl('path',{d:polygon(0,offset,r),fill,stroke,'stroke-width':2,'stroke-linejoin':'round'},box);
  }
  const symbol=building(id,c);
  if(symbol)iconAt(box,symbol,0,-16,24,'#fcf1c8');
  svgEl('text',{x:0,y:symbol?13:1,class:'troops','font-size':symbol?28:34},box).textContent=c.units;
  return box;
}

let demoIndex=0,sceneTimers=[],demoAuto=true;
function stopExample(){
  sceneTimers.forEach(clearTimeout);sceneTimers=[];
}
function playExample(n=demoIndex,manual=false){
  stopExample();
  const all=examples();
  demoIndex=(n+all.length)%all.length;
  const {before,after,from,to,title,explain,amount}=all[demoIndex];
  const mini=byId('mini'),supplyDemo=demoIndex===2;
  mini.replaceChildren();
  byId('lesson-title').textContent=title;
  byId('lesson-copy').textContent=explain;
  byId('pages').querySelectorAll('button').forEach((el,i)=>el.setAttribute('aria-current',String(i===demoIndex)));
  const left=sampleToken(mini,57,from,before.cells[from]),right=sampleToken(mini,243,to,before.cells[to]);
  const lane=svgEl('g',{},mini);
  svgEl('path',{d:'M104 48H193',stroke:'#ffe4a8','stroke-width':2.6,'stroke-linecap':'round','stroke-dasharray':'2 7'},lane);
  svgEl('path',{d:'M188 42l8 6-8 6',fill:'none',stroke:'#ffe4a8','stroke-width':2.6,'stroke-linecap':'round'},lane);
  const emblem=svgEl('g',{},lane);
  svgEl('circle',{cx:150,cy:48,r:20,fill:'#0a263b',stroke:'#e9ba62','stroke-width':1.5},emblem);
  iconAt(emblem,supplyDemo?'wheat':demoIndex===1?'flag':'swords',150,48,23,'#ffe19b');
  function later(fn,ms){sceneTimers.push(setTimeout(fn,ms))}
  const result=()=>{
    left.remove();right.remove();
    sampleToken(mini,57,from,after.cells[from]);
    const g=sampleToken(mini,243,to,after.cells[to]);
    if(!reducedMotion.matches)g.animate([{opacity:.42,filter:'brightness(2)'},{opacity:1,filter:'brightness(1)'}],460);
  };
  if(!reducedMotion.matches && demoAuto){
    later(()=>{
      if(!supplyDemo)left.querySelector('text').textContent=1;
      const bubble=svgEl('g',{},mini);
      svgEl('circle',{r:17,fill:teamDark[0],stroke:teamInk[0],'stroke-width':2},bubble);
      svgEl('text',{class:'troops','font-size':18},bubble).textContent=supplyDemo?'+1':amount;
      transient(bubble,[{transform:'translate(57px,48px)',opacity:0},{transform:'translate(150px,20px)',opacity:1,offset:.46},{transform:'translate(243px,48px)',opacity:1}],850,0,'ease-in-out');
    },2000);
    later(result,2850);
    later(()=>{if(!byId('splash').hidden)playExample(demoIndex+(demoAuto&&!byId('guide').open?1:0))},6500);
  }else if(manual)result();
}
function initExamples(){
  examples().forEach(({title},i)=>{
    const b=elem('button');b.setAttribute('aria-label',title);
    b.onclick=()=>playExample(i);byId('pages').append(b);
  });
  byId('prev').onclick=()=>playExample(demoIndex-1);
  byId('next').onclick=()=>playExample(demoIndex+1);
  byId('animation').onclick=()=>playExample(demoIndex,true);
  byId('pages').after(byId('pause-demo'));
  byId('pause-demo').onclick=()=>{
    demoAuto=!demoAuto;
    byId('pause-demo').setAttribute('aria-label',demoAuto?'Остановить показ':'Продолжить показ');
    byId('pause-demo').classList.toggle('paused',!demoAuto);
    playExample(demoIndex);
  };
  reducedMotion.addEventListener('change',()=>{if(!byId('splash').hidden)playExample()});
}
