// Модели сцены. Каждая собирается из граней с цветом в вершинах, поэтому всей игре хватает одного материала.
// Локальные оси: x вправо, y вглубь, z вверх. Единица длины равна радиусу соты.
const TAU=Math.PI*2,HEX=Math.PI/6;
function seeded(n){return()=>{n=(n+0x6d2b79f5)|0;let t=Math.imul(n^n>>>15,1|n);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
// цвет, свечение, фактура, мох, вид (1 хвоя, 2 ткань, 3 металл, 4 плита)
const PAINT={
  slab:[[1,1,1],0,1,0,4],curb:[[.15,.115,.085],0,.9,.25,0],ledge:[[.10,.078,.062],0,.9,.2,0],
  cliff:[[.135,.142,.150],0,1,.16,0],rock:[[.145,.150,.162],0,1,.42,0],
  leaf:[[.022,.052,.050],0,.5,0,1],leaf2:[[.036,.074,.068],0,.5,0,1],bark:[[.03,.02,.014],0,.5,0,0],fern:[[.035,.062,.022],0,.3,0,1],
  stone:[[.085,.078,.076],0,.9,.1,0],wood:[[.085,.050,.029],0,.7,0,0],beam:[[.135,.082,.046],0,.6,0,0],plaster:[[.105,.078,.055],0,.8,0,0],
  slate:[[.066,.080,.108],0,.6,0,0],gold:[[.62,.36,.11],0,0,0,3],steel:[[.33,.33,.34],0,0,0,3],iron:[[.13,.125,.125],0,0,0,3],blade:[[.75,.80,.86],.05,0,0,3],
  leather:[[.055,.032,.020],0,.4,0,0],dark:[[.012,.011,.012],0,0,0,0],wheat:[[.50,.30,.095],0,.3,0,2],wheat2:[[.68,.45,.17],0,.3,0,2],
  glow:[[1,.42,.09],3,0,0,0],coal:[[1,.30,.04],5,0,0,0],wax:[[.75,.58,.38],.25,0,0,0],cap:[[.10,.40,.38],.42,0,0,0],stem:[[.22,.34,.30],.06,0,0,0],
  team0:[[.012,.095,.115],0,.3,0,0],team1:[[.34,.050,.014],0,.3,0,0],flag0:[[.010,.105,.130],.04,.3,0,2],flag1:[[.42,.060,.016],.04,.3,0,2],
  cape0:[[.012,.095,.115],0,.3,0,2.4],cape1:[[.34,.050,.014],0,.3,0,2.4],capeTrim:[[.60,.38,.12],.05,0,0,2.4],
  trim:[[.60,.38,.12],.05,0,0,2],plume0:[[.018,.21,.25],.05,0,0,2],plume1:[[.60,.10,.02],.05,0,0,2],
  gem0:[[.02,.42,.50],.75,0,0,0],gem1:[[1,.26,.03],.8,0,0,0]};
class Model{
  constructor(){this.p=[];this.c=[];this.f=[]}
  add(vs,faces,name,shade){
    const [rgb,...fx]=PAINT[name];
    for(const f of faces)for(let i=1;i<f.length-1;i++)for(const k of [f[0],f[i],f[i+1]]){
      const [x,y,z]=vs[k],s=shade?shade(vs[k]):1;this.p.push(x,z,-y);this.c.push(rgb[0]*s,rgb[1]*s,rgb[2]*s);this.f.push(...fx)}
    return this}
  lathe(name,prof,n=6,[X,Y,Z]=[0,0,0],rot=0,sy=1){
    const vs=[],fs=[];
    for(const [r,z] of prof)for(let k=0;k<n;k++){const a=rot+TAU*k/n;vs.push([X+r*Math.cos(a),Y+r*Math.sin(a)*sy,Z+z])}
    for(let j=0;j<prof.length-1;j++)for(let k=0;k<n;k++){const q=(k+1)%n;fs.push([j*n+k,j*n+q,(j+1)*n+q,(j+1)*n+k])}
    fs.push(Array.from({length:n},(_,k)=>(prof.length-1)*n+k));return this.add(vs,fs,name)}
  box(name,size,[X,Y,Z]=[0,0,0],rz=0,taper=1,tilt=0){
    const [hx,hy,hz]=size.map(d=>d/2),vs=[];
    for(const k of[-1,1])for(const [a,b] of[[-1,-1],[1,-1],[1,1],[-1,1]]){
      const t=k>0?taper:1;let x=a*hx*t,y=b*hy*t,z=k*hz;
      if(tilt)[x,z]=[x*Math.cos(tilt)+z*Math.sin(tilt),z*Math.cos(tilt)-x*Math.sin(tilt)];
      vs.push([X+x*Math.cos(rz)-y*Math.sin(rz),Y+x*Math.sin(rz)+y*Math.cos(rz),Z+z])}
    return this.add(vs,[[3,2,1,0],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]],name)}
  flag(name,[x,y,z],w,h){
    const n=6,vs=[],fs=[];
    for(let i=0;i<=n;i++){const t=i/n,yy=y+Math.sin(t*5)*.05;vs.push([x+w*t,yy,z],[x+w*t,yy,z-h*(1-.3*(1-Math.abs(2*t-1)))])}
    for(let i=0;i<n;i++)fs.push([2*i,2*i+1,2*i+3,2*i+2],[2*i+2,2*i+3,2*i+1,2*i]);
    return this.add(vs,fs,name)}
  build(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
    g.setAttribute('fx',new THREE.Float32BufferAttribute(this.f,4));g.computeVertexNormals();smooth(g);g.computeBoundingSphere();return g}
  limb(name,a,b,r0,r1,n=9){ // конус между двумя точками
    const d=norm(sub(b,a)),u=norm(cross(d,Math.abs(d[2])>.9?[1,0,0]:[0,0,1])),v=cross(d,u),vs=[],fs=[];
    for(const [p,r] of[[a,r0],[b,r1]])for(let k=0;k<n;k++){const t=TAU*k/n;vs.push(p.map((c,i)=>c+r*(Math.cos(t)*u[i]+Math.sin(t)*v[i])))}
    for(let k=0;k<n;k++){const q=(k+1)%n;fs.push([k,n+k,n+q,q],[k,q,n+q,n+k])}
    fs.push(Array.from({length:n},(_,k)=>k),Array.from({length:n},(_,k)=>2*n-1-k));return this.add(vs,fs,name)}
  ball(name,[x,y,z],rx,ry,rz,n=12,from=-.5,to=.5){
    const vs=[],fs=[],m=7;for(let j=0;j<=m;j++){const p=Math.PI*lerp(from,to,j/m);for(let k=0;k<n;k++){const t=TAU*k/n;vs.push([x+rx*Math.cos(p)*Math.cos(t),y+ry*Math.cos(p)*Math.sin(t),z+rz*Math.sin(p)])}}
    for(let j=0;j<m;j++)for(let k=0;k<n;k++){const q=(k+1)%n;fs.push([j*n+k,j*n+q,(j+1)*n+q,(j+1)*n+k])}return this.add(vs,fs,name)}
  sheet(nu,nv,at,name,both=true){ // гнутая поверхность, name может зависеть от клетки
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const q=[[i,j],[i,j+1],[i+1,j+1],[i+1,j]].map(([a,b])=>at(a/nu,b/nv)),n=typeof name==='string'?name:name((i+.5)/nu,(j+.5)/nv);this.add(q,both?[[0,1,2,3],[3,2,1,0]]:[[0,1,2,3]],n)}return this}
}
const sub=(a,b)=>a.map((c,i)=>c-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>{const l=Math.hypot(...a)||1;return a.map(c=>c/l)};
function smooth(g){ // рёбра острее 40 градусов остаются гранями
  const p=g.attributes.position.array,n=g.attributes.normal.array,out=new Float32Array(n.length),map=new Map();
  const key=i=>Math.round(p[i]*2e3)+','+Math.round(p[i+1]*2e3)+','+Math.round(p[i+2]*2e3);
  for(let i=0;i<p.length;i+=3){const k=key(i);(map.get(k)||map.set(k,[]).get(k)).push(i)}
  for(const l of map.values())for(const i of l){let x=0,y=0,z=0;for(const j of l)if(n[i]*n[j]+n[i+1]*n[j+1]+n[i+2]*n[j+2]>.77){x+=n[j];y+=n[j+1];z+=n[j+2]}const d=Math.hypot(x,y,z)||1;out[i]=x/d;out[i+1]=y/d;out[i+2]=z/d}
  g.attributes.normal.array.set(out)}
const slabModel=()=>new Model().lathe('slab',[[.93,-.02],[.925,0]],6,[0,0,0],HEX)
  .lathe('curb',[[.955,-.235],[.985,-.225],[.985,.012],[.972,.028],[.922,.028],[.908,-.002]],6,[0,0,0],HEX).lathe('ledge',[[.90,-.40],[.965,-.37],[.965,-.24],[.90,-.23]],6,[0,0,0],HEX).build();
function cliffModel(seed){ // столбчатый обрыв под плитой
  const r=seeded(seed),n=54,cols=Array.from({length:n},()=>[r(),r(),r()]),vs=[],fs=[],lv=[-.34,-.55,-.95,-1.4,-1.9];
  for(const [j,z] of lv.entries())for(let k=0;k<n;k++){
    const a=TAU*k/n,s=((a-HEX)%(TAU/6)+TAU/6)%(TAU/6)-TAU/12,h=.866/Math.cos(s),c=cols[k-k%3],d=cols[k];
    const q=.93*h*(1-(k%3===0?.10:0)-.06*c[0]+(j>c[1]*4?-.035:0)+.035*j*c[2]*.6)+(j===4?.03:0);vs.push([q*Math.cos(a),q*Math.sin(a),z+(j&&j<4?(d[1]-.5)*.22:0)])}
  for(let j=0;j<4;j++)for(let k=0;k<n;k++){const q=(k+1)%n;fs.push([(j+1)*n+k,(j+1)*n+q,j*n+q,j*n+k])}
  return new Model().add(vs,fs,'cliff',v=>.6+.4*clamp((v[2]+1.7)/1.2,0,1)).build()}
function cragModel(seed){ // скала с изломами, высота 1, радиус около 1
  const r=seeded(seed),n=26,m=9,vs=[],fs=[],w=Array.from({length:n},()=>r()),px=r()*.3-.15,py=r()*.3-.15;
  for(let j=0;j<=m;j++){const t=j/m;for(let k=0;k<n;k++){
    const a=TAU*k/n,g=Math.floor(k/2),edge=.16*w[g*2%n]+.10*Math.sin(a*3+seed)+(k%2?-.05:.02),step=.10*Math.floor((t*4+w[(g*5)%n])*1.0)/4;
    const q=(1-.50*t**1.6-edge-step)*(t>.86?1-(t-.86)*4.2:1)*(1+(r()-.5)*.07);vs.push([q*Math.cos(a)+px*t,q*Math.sin(a)+py*t,t*(1-.12*w[(g*3)%n]*t)+(r()-.5)*.05])}}
  for(let j=0;j<m;j++)for(let k=0;k<n;k++){const q=(k+1)%n;fs.push([j*n+k,j*n+q,(j+1)*n+q],[j*n+k,(j+1)*n+q,(j+1)*n+k])}
  vs.push([px,py,.93]);for(let k=0;k<n;k++)fs.push([m*n+k,m*n+(k+1)%n,vs.length-1]);
  return new Model().add(vs,fs,'rock').build()}
function hexRing(r0,r1){
  const p=[];for(let k=0;k<6;k++){const a=HEX+k*TAU/6,b=a+TAU/6,q=(r,t)=>[r*Math.cos(t),0,r*Math.sin(t)];
    p.push(...q(r0,a),...q(r1,b),...q(r1,a),...q(r0,a),...q(r0,b),...q(r1,b))}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));return g}
function treeModel(seed){
  const r=seeded(seed),u=(a,b)=>a+(b-a)*r(),m=new Model().lathe('bark',[[.10,0],[.06,.5],[.02,1.5]],6),n=8;
  for(let i=0;i<n;i++){
    const t=i/n,z=.28+1.95*t,R=(.60*(1-t)**.85+.05)*u(.92,1.08),drop=.20+.12*(1-t),k=t<.6?10:7,a0=r()*6,vs=[[0,0,z+.36*(1-t*.4)]];
    for(let j=0;j<2*k;j++){const a=a0+Math.PI*j/k,q=R*(j%2?.66:u(.92,1.14));vs.push([q*Math.cos(a),q*Math.sin(a),z-(j%2?drop*.35:drop)+u(-.03,.03)])}
    const top=vs[0][2];
    m.add(vs,Array.from({length:2*k},(_,j)=>[0,1+j,1+(j+1)%(2*k)]),i%3?'leaf':'leaf2',v=>.55+.9*t+(v[2]===top?-.25:.25));
  }
  return m.build()}
const lily=(m,x,y,z,k)=>{for(const [a,b,w,h] of[[0,0,.03,.12],[-.045,-.005,.026,.07],[.045,-.005,.026,.07],[0,-.045,.085,.018],[0,-.075,.03,.035]])m.add([[x+(a-w/2)*k,y,z+b*k],[x+a*k,y,z+(b-h/2)*k],[x+(a+w/2)*k,y,z+b*k],[x+a*k,y,z+(b+h/2)*k]],[[0,1,2,3]],'trim')};
function knightModel(t){ // стоит лицом к -y, меч в правой руке, плащ отлетает назад
  const parts={};let m;const T='team'+t,S='steel',I='iron',part=(n,pivot)=>{m=(parts[n]??={m:new Model(),pivot}).m};
  const leg=(hip,knee,foot,toe)=>{m.limb('leather',hip,knee,.082,.062).limb(I,hip.map((c,i)=>lerp(c,knee[i],.35)),knee,.080,.066).ball(S,knee,.070,.074,.070).limb('gold',knee.map((c,i)=>i===2?c-.055:c),knee.map((c,i)=>i===2?c-.075:c),.062,.060)
    .limb(S,knee,[foot[0],foot[1],foot[2]+.07],.060,.044).ball(I,[foot[0],foot[1]+toe*.055,foot[2]+.035],.046,.095,.042)};
  part('legL',[.07,-.02,.54]);leg([.07,-.02,.54],[.10,-.24,.33],[.11,-.25,0],-1);part('legR',[-.07,.04,.54]);leg([-.07,.04,.54],[-.10,.20,.30],[-.12,.40,.0],-1);part('body',[0,0,.56]);
  // юбка, корпус, пояс
  m.sheet(20,4,(u,v)=>{const a=u*TAU,q=.135+v*(.075+.018*Math.sin(a*6));return[q*Math.cos(a),q*Math.sin(a)*.95+v*.02,.60-v*.26]},(u,v)=>v>.8?'trim':T);
  m.lathe(I,[[.115,.56],[.105,.64],[.150,.78],[.155,.86],[.10,.95],[.06,.98]],14,[0,-.02,0],0,.78).lathe('leather',[[.128,.575],[.128,.625]],14,[0,-.005,0],0,.85).box('gold',[.05,.02,.045],[0,-.115,.60]);
  for(const x of[-.09,.10])m.box('leather',[.055,.05,.07],[x,.085,.565]);
  // руки
  for(const x of[-1,1])m.ball(S,[x*.185,-.01,.885],.088,.098,.080,12,-.12,.5).ball('gold',[x*.187,-.01,.880],.093,.103,.03,12,-.2,.1).ball(S,[x*.215,-.015,.835],.066,.080,.05);
  part('armR',[-.21,-.02,.85]);m.limb(I,[-.21,-.02,.84],[-.27,-.10,.68],.052,.045).ball(S,[-.27,-.10,.68],.052,.052,.052).limb(S,[-.27,-.10,.68],[-.235,-.29,.73],.044,.036).ball(I,[-.232,-.315,.735],.040,.040,.040);
  part('armL',[.21,0,.85]);m.limb(I,[.21,.0,.84],[.30,.05,.68],.052,.045).ball(S,[.30,.05,.68],.050,.050,.050).limb(S,[.30,.05,.68],[.31,-.10,.66],.044,.036);
  part('armR');
  const h=[-.23,-.32,.74],d=norm([-.10,-.62,.46]),at=k=>h.map((c,i)=>c+d[i]*k),w=norm(cross(d,[1,0,0]));
  m.limb('leather',at(-.10),at(.07),.014,.014,6).ball('gold',at(-.115),.026,.026,.026,8).limb('gold',at(.075).map((c,i)=>c+w[i]*.095),at(.075).map((c,i)=>c-w[i]*.095),.015,.015,6);
  const e=k=>w.map(c=>c*k),n1=norm(cross(d,w));
  m.add([at(.08).map((c,i)=>c+e(.030)[i]),at(.08).map((c,i)=>c+n1[i]*.011),at(.08).map((c,i)=>c-e(.030)[i]),at(.08).map((c,i)=>c-n1[i]*.011),at(.68).map((c,i)=>c+e(.022)[i]),at(.68).map((c,i)=>c+n1[i]*.008),at(.68).map((c,i)=>c-e(.022)[i]),at(.68).map((c,i)=>c-n1[i]*.008),at(.80)],
    [0,1,2,3].flatMap(k=>{const q=(k+1)%4;return[[k,q,4+q,4+k],[4+k,4+q,8],[k,4+k,4+q,q],[4+k,8,4+q]]}),'blade');
  part('armL');
  const sh=(k,o)=>(u,v)=>{const y=v*2-1,half=.165*k*(y<-.1?1-((-y-.1)/.9)**1.7:Math.sqrt(Math.max(0,1-((y+.1)/1.12)**2)*.98+.02)),x=(u*2-1)*half;return[.385+o-.45*x*x*4-.02*y*y,-.03+x,.66+y*.27*k]};
  m.sheet(8,12,sh(1,0),I).sheet(8,12,sh(.86,.012),T==='team0'?'leather':'leather');
  m.add([[.402,-.03,.80],[.405,-.075,.69],[.402,-.03,.54],[.405,.015,.69]],[[0,1,2,3],[3,2,1,0]],'gold');
  part('cape',[0,.08,.92]);
  m.sheet(26,20,(u,v)=>{const x=u*2-1,k=.165+v*.225,f=Math.sin(x*8+1)*.032*v+Math.sin(x*15)*.012*v;return[x*k*(1-.10*v)+.05*v,.085+.055*(1-x*x)+v**1.25*.56+f,.93-.80*v+.10*v*v+f*.6]},
    (u,v)=>{const z=Math.abs((u*6)%1-.5),y=Math.abs((u*6+.5)%1-.5);return v>.94||u<.045||u>.955||(v>.62&&Math.abs(v-.70-z*.34)<.024)||(v>.70&&Math.abs(v-.74-y*.30)<.02)||(Math.abs(u-.5)<.10&&Math.abs(v-.30)<.13&&Math.abs(Math.abs(u-.5)*1.7+Math.abs(v-.30)-.11)<.028)?'capeTrim':'cape'+t});part('body');
  m.sheet(18,3,(u,v)=>{const a=u*TAU,q=.075+v*.085;return[q*Math.cos(a)*1.1,q*Math.sin(a)*.95+.01,1.0-v*.075+.02*Math.sin(a)]},T);
  // шлем и султан
  m.ball(S,[0,-.03,1.085],.080,.092,.095,14).limb(S,[0,-.03,.99],[0,-.03,1.06],.066,.080,14).box('dark',[.095,.03,.016],[0,-.108,1.085]).box('gold',[.012,.19,.014],[0,-.03,1.178]).box(S,[.016,.03,.10],[0,-.118,1.045]).limb('gold',[0,-.03,1.062],[0,-.03,1.074],.083,.083,14).limb('gold',[0,-.03,1.17],[0,-.03,1.225],.018,.014,8);
  const r=seeded(3+t);
  for(let k=0;k<30;k++){const sx=(r()-.5)*.13,sz=(r()-.5)*.11,L=.8+r()*.35;let p=[0,-.03,1.215],q0=.017;
    for(let i=1;i<=6;i++){const v=i/6,p2=[sx*v*1.2+.02*Math.sin(v*7+k),-.03+L*.40*v**1.15,1.215+.115*Math.sin(v*2.5)+sz*v-.06*v*v],q=.017*(1-v)**.6+.002;m.limb('plume'+t,p,p2,q0,q,4);p=p2;q0=q}}
  for(const p of Object.values(parts)){const [x,y,z]=p.pivot;p.at=[x,z,-y];p.geo=p.m.build().translate(-x,-z,y)}
  return parts}
function slope(m,a,b,c,d,rows,cols,r){ // черепица на скате: a-b карниз, d-c конёк
  const P2=(u,v)=>a.map((_,i)=>lerp(lerp(a[i],b[i],u),lerp(d[i],c[i],u),v)),nrm=norm(cross(sub(b,a),sub(d,a))),up=(p,k)=>p.map((x,i)=>x+nrm[i]*k);
  m.add([a,b,c,d],[[0,1,2,3]],'dark');
  for(let j=0;j<rows;j++)for(let i=-1;i<cols;i++){const o=(j%2)*.5,u0=clamp((i+o)/cols,0,1),u1=clamp((i+1+o)/cols-.012,0,1);if(u1<=u0)continue;const v0=j/rows,v1=Math.min(1,(j+1.15)/rows),s=.65+r()*.75,g=(r()-.5)*.012;
    m.add([up(P2(u0,v0+g),.030),up(P2(u1,v0+g),.030),up(P2(u1,v1),.008),up(P2(u0,v1),.008),up(P2(u0,v0+g),.006),up(P2(u1,v0+g),.006)],[[0,1,2,3],[4,5,1,0]],'slate',()=>s)}}
function barracksModel(t){ // фронтоном к -y
  const m=new Model(),r=seeded(6),X=.27,Y=.34,Z=.36,TOP=.84,o=.09,oy=.10;
  m.box('stone',[X*2+.10,Y*2+.10,.09],[0,0,.045]).box('plaster',[X*2,Y*2,Z-.06],[0,0,.09+(Z-.06)/2]);
  m.add([[-X,-Y,Z],[X,-Y,Z],[0,-Y,TOP-.04],[-X,Y,Z],[X,Y,Z],[0,Y,TOP-.04]],[[0,1,2],[5,4,3]],'plaster');
  for(const x of[-X,X])for(const y of[-Y,-.11,.12,Y])m.box('beam',[.05,.05,Z],[x,y,Z/2+.05]);
  for(const y of[-Y,Y])m.box('beam',[X*2+.08,.05,.045],[0,y,Z+.02]).box('beam',[X*2+.05,.045,.04],[0,y,.11]);
  for(const x of[-X,X])m.box('beam',[.045,Y*2,.045],[x,0,Z+.02]).box('beam',[.03,Y*2,.03],[x,0,.24]);
  m.limb('beam',[-.16,-Y-.012,Z+.03],[-.06,-Y-.012,TOP-.18],.017,.017,4).limb('beam',[.16,-Y-.012,Z+.03],[.06,-Y-.012,TOP-.18],.017,.017,4);
  // крыша
  const e=TOP-Z,dz=o*e/X,L=[-X-o,Z-dz+.03],y0=-Y-oy,y1=Y+oy,tp=TOP+.03;
  slope(m,[L[0],y1,L[1]],[L[0],y0,L[1]],[0,y0,tp],[0,y1,tp],7,8,r);slope(m,[-L[0],y0,L[1]],[-L[0],y1,L[1]],[0,y1,tp],[0,y0,tp],7,8,r);
  m.limb('beam',[0,y0-.03,tp+.02],[0,y1+.03,tp+.02],.032,.032,6);
  for(const y of[y0,y1])for(const s of[-1,1])m.limb('beam',[s*(X+o+.02),y,L[1]-.01],[0,y,tp+.015],.030,.030,5);
  // дверь, окна, полукруглое окно
  const F=-Y-.028;m.box('dark',[.17,.02,.25],[0,F,.215]).box('beam',[.14,.03,.23],[0,F-.002,.205]);for(const x of[-.035,0,.035])m.box('dark',[.006,.034,.21],[x,F-.003,.205]);
  for(const s of[-1,1])m.box('beam',[.028,.05,.29],[s*.095,F,.225]);
  const arc=(q,y)=>Array.from({length:9},(_,k)=>[q*Math.cos(Math.PI*k/8),y,.365+q*Math.sin(Math.PI*k/8)*1.05]);
  m.add(arc(.115,F-.012),[[0,1,2,3,4,5,6,7,8]],'beam').add(arc(.088,F-.018),[[0,1,2,3,4,5,6,7,8]],'glow');for(const a of[45,90,135]){const q=a*Math.PI/180;m.limb('beam',[0,F-.022,.367],[.09*Math.cos(q),F-.022,.365+.093*Math.sin(q)],.006,.006,4)}
  for(const s of[-1,1])m.box('beam',[.125,.03,.165],[s*.19,F,.25]).box('glow',[.095,.034,.135],[s*.19,F-.003,.25]).box('beam',[.012,.04,.14],[s*.19,F-.004,.25]).box('beam',[.10,.04,.012],[s*.19,F-.004,.25]);
  for(const s of[-1,1])for(const y of[-.22,.01,.24])m.box('beam',[.03,.13,.165],[s*(X+.012),y,.265]).box('glow',[.034,.10,.13],[s*(X+.014),y,.265]).box('beam',[.04,.012,.14],[s*(X+.016),y,.265]).box('beam',[.04,.10,.012],[s*(X+.016),y,.265]);
  for(let k=0;k<3;k++)m.box('stone',[.26-.03*k,.07,.035*(k+1)],[0,-Y-.24+.065*k,.0175*(k+1)]);
  m.box('stone',[.13,.13,.34],[-.17,.08,.80]).box('stone',[.165,.165,.04],[-.17,.08,.98]).box('dark',[.09,.09,.02],[-.17,.08,1.0]);
  // флаг на кронштейне
  m.limb('beam',[X+.13,-Y-.05,0],[X+.13,-Y-.05,.86],.020,.016,7).ball('gold',[X+.13,-Y-.05,.88],.026,.026,.032,8).limb('beam',[X+.09,-Y-.05,.80],[X+.42,-Y-.05,.83],.012,.010,6);
  m.sheet(8,6,(u,v)=>[X+.155+u*.23,-Y-.055+.02*Math.sin(u*7+v*3)*v,.805+u*.018-v*(.27-.05*Math.abs(u*2-1))],(u,v)=>v>.9?'trim':'flag'+t);lily(m,X+.27,-Y-.085,.70,1.05);
  return m.build()}
const brazierModel=()=>new Model().lathe('stone',[[.115,0],[.115,.05],[.085,.07],[.065,.10],[.060,.24],[.080,.27]],8).lathe('stone',[[.07,.26],[.135,.36],[.145,.43],[.118,.435],[.10,.39]],10).lathe('coal',[[.112,.392],[.05,.44],[.01,.45]],8).build();
function fieldModel(){
  const m=new Model(),r=seeded(4),u=(a,b)=>a+(b-a)*r(),X=.44,Y=.34;m.box('leather',[X*2,Y*2,.10],[0,0,.05]);
  for(let k=0;k<330;k++){const x=u(-X+.03,X-.03),y=u(-Y+.03,Y-.03),h=u(.26,.40),dx=u(-.02,.14),dy=u(-.08,.06),n=r()<.5?'wheat':'wheat2',a=[x,y,.08],b=[x+dx*.6,y+dy*.6,h],c=[x+dx*1.5,y+dy*1.3,h+u(.10,.17)];
    m.limb('wheat',a,b,.007,.006,3).limb(n,b,b.map((q,i)=>lerp(q,c[i],.4)),.010,.028,5).limb(n,b.map((q,i)=>lerp(q,c[i],.4)),c,.028,.003,5)}
  for(const s of[-1,1]){for(const z of[.05,.13,.21])m.box('beam',[X*2+.06,.035,.066],[0,s*(Y+.015),z]).box('beam',[.035,Y*2+.06,.066],[s*(X+.015),0,z]);
    for(const q of[-1,-.33,.33,1])m.box('beam',[.055,.06,.31],[q*X,s*(Y+.035),.145]);for(const q of[-1,1])m.box('wood',[.085,.085,.36],[q*(X+.02),s*(Y+.02),.18])}
  return m.build()}
function archModel(){ // готический проём с розеткой и свечами
  const m=new Model(),pt=(q,k)=>{const s=k<.5?-1:1,t=(k<.5?k:1-k)*2;return t<.55?[s*q,0,t/.55*.75]:(()=>{const a=(t-.55)/.45*1.047;return[s*(q-(1-Math.cos(a))*2*q),0,.75+Math.sin(a)*2*q]})()};
  for(const [q,w,n] of[[.44,.075,'stone'],[.36,.04,'curb']])for(let k=0;k<30;k++)m.limb(n,pt(q,k/30),pt(q,(k+1)/30),w,w,6);
  for(let k=0;k<24;k++){const f=i=>{const a=TAU*i/24,q=.115+.035*Math.abs(Math.cos(a*2));return[q*Math.cos(a),0,1.0+q*Math.sin(a)]};m.limb('curb',f(k),f(k+1),.018,.018,5)}
  m.limb('curb',[0,0,.0],[0,0,.85],.018,.018,5).limb('curb',[0,0,.62],[-.20,0,.86],.015,.015,5).limb('curb',[0,0,.62],[.20,0,.86],.015,.015,5).add([[-.4,.10,0],[.4,.10,0],[.4,.10,.8],[0,.10,1.4],[-.4,.10,.8]],[[0,1,2,3,4]],'dark');
  m.box('stone',[1.1,.40,.08],[0,-.08,-.04]);for(const [x,y,h] of[[-.16,-.20,.13],[-.07,-.24,.22],[-.24,-.25,.08]])m.limb('wax',[x,y,0],[x,y,h],.026,.024,8).ball('glow',[x,y,h+.035],.012,.012,.03,6);
  return m.build()}
function fernModel(){const m=new Model();for(let k=0;k<9;k++){const a=k*.7+.2,L=.30+.08*(k%3);for(let i=0;i<6;i++){const p=v=>[Math.cos(a)*L*v,Math.sin(a)*L*v,.26*Math.sin(v*2.4)],q=p(i/6),w=p((i+1)/6),s=.06*(1-i/7);m.add([q,[w[0]-Math.sin(a)*s,w[1]+Math.cos(a)*s,w[2]-.01],w,[w[0]+Math.sin(a)*s,w[1]-Math.cos(a)*s,w[2]-.01]],[[0,1,2,3],[3,2,1,0]],'fern')}}return m.build()}
function castleModel(t){
  const m=new Model(),rad=a=>a*Math.PI/180;
  const crown=(r,z,n,s)=>{for(let k=0;k<n;k++){const a=TAU*(k+.5)/n;m.box('stone',[s,s*1.1,s*1.1],[r*Math.cos(a),r*Math.sin(a),z+s*.5],a)}};
  m.lathe('stone',[[.88,0],[.84,.12],[.78,.14]],12).lathe('stone',[[.70,.1],[.62,.62],[.68,.66],[.68,.74]],12).lathe('gold',[[.692,.665],[.692,.70]],12);crown(.64,.74,14,.10);
  m.lathe('stone',[[.47,.6],[.42,1.06],[.48,1.10],[.48,1.18]],10).lathe('gold',[[.49,1.105],[.49,1.14]],10);crown(.44,1.18,10,.085);
  m.lathe('stone',[[.27,1.1],[.24,1.40],[.30,1.44],[.30,1.50]],8).lathe('gold',[[.312,1.45],[.312,1.485]],8);crown(.27,1.50,8,.06);
  m.lathe('gem'+t,[[.01,1.50],[.125,1.68],[.135,1.86],[.005,2.16]],6,[0,0,0],.3);
  for(const d of[-155,-112,-68,-25,30,90,150]){const a=rad(d),p=[.74*Math.cos(a),.74*Math.sin(a),0];
    m.lathe('stone',[[.15,0],[.115,.62],[.145,.66],[.145,.74]],6,p).lathe('gold',[[.15,.67],[.15,.70]],6,p).lathe('slate',[[.17,.74],[0,1.02]],6,p).lathe('gold',[[0,.98],[.024,1.03],[0,1.09]],5,p)}
  const wins=(r,z,s,list)=>{for(const d of list){const a=rad(d);m.box('glow',[.03,...s],[r*Math.cos(a),r*Math.sin(a),z],a)}};
  wins(.655,.40,[.11,.17],[-135,-48,60,120,180]);wins(.445,.90,[.07,.15],[-130,-90,-50,40,120]);wins(.258,1.30,[.05,.10],[-120,-60,70]);
  m.box('glow',[.17,.03,.24],[0,-.70,.25]).box('stone',[.27,.10,.06],[0,-.70,.41]);
  for(const x of[-.115,.115])m.box('stone',[.06,.12,.32],[x,-.70,.24]);
  for(let k=0;k<4;k++)m.box('stone',[.30,.09,.15-.035*k],[0,-.80-.075*k,.075-.0175*k]);
  m.flag('flag'+t,[-.13,-.70,.98],.26,.50).box('gold',[.32,.03,.03],[0,-.70,.985]);
  for(const x of[-.58,.58])m.lathe('wood',[[.017,.6],[.014,1.62]],5,[x,.16,0]).flag('flag'+t,[x,.15,1.60],.34,.24);
  return m.build()}
function mushroomModel(seed){
  const m=new Model(),r=seeded(seed),u=(a,b)=>a+(b-a)*r();
  for(let i=0;i<4;i++){const s=u(.7,1.4),p=[u(-.24,.24),u(-.18,.18),0];m.lathe('stem',[[.018*s,0],[.013*s,.16*s]],5,p).lathe('cap',[[.09*s,.14*s],[.075*s,.185*s],[.02*s,.225*s]],8,p)}
  return m.build()}
