// ---------- сцена
const $=id=>document.getElementById(id),lerp=(a,b,t)=>a+(b-a)*t,clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const stage=$('stage'),still=matchMedia('(prefers-reduced-motion:reduce)').matches,touch=matchMedia('(pointer:coarse)').matches;
const renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'});
stage.prepend(renderer.domElement);const cv=renderer.domElement;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
const scene=new THREE.Scene(),night=new THREE.Color(.0022,.0038,.0055);scene.background=night;scene.fog=new THREE.Fog(night,20,50);
const camera=new THREE.PerspectiveCamera(20,1,2,220);
scene.add(new THREE.HemisphereLight(0xa6bccf,0x35302c,1.7));
const sun=new THREE.DirectionalLight(0xe9e2d6,2.5);sun.position.set(13,17,-7);sun.castShadow=true;sun.shadow.mapSize.setScalar(touch?2048:4096);
Object.assign(sun.shadow.camera,{left:-15,right:15,top:13,bottom:-13,near:2,far:46});sun.shadow.bias=-.0006;sun.shadow.normalBias=.02;scene.add(sun);
const place=t=>new THREE.Vector3(t.x*Math.sqrt(3)/2,0,t.y*1.5),P=TERRAIN.map(place),YAW=-Math.PI/6,SEA=-1.55;
const first=newGame().cells,FACE=YAW+.62,local=(p,yaw,x,y,z=0)=>new THREE.Vector3(p.x+x*Math.cos(yaw)-y*Math.sin(yaw),z,p.z-x*Math.sin(yaw)-y*Math.cos(yaw));
const forts=TERRAIN.flatMap((t,i)=>first[i].building==='barracks'?[i]:[]),SHOW=document.documentElement.dataset.show==='battle',fires=forts.map(i=>local(P[i],YAW,-.50,.02,.62));
fires.push(...TERRAIN.flatMap((t,i)=>t.capital?[local(P[i],YAW,-.62,-.52,.62)]:[]));
const burns=Array.from({length:6},()=>({p:new THREE.Vector3(0,-99,0),life:0})),uFire={value:[...fires,...burns.map(b=>b.p)]};
const time={value:0},near={value:0};
const pic=(src,srgb)=>{const t=new THREE.Texture(),im=new Image();im.onload=()=>{t.image=im;t.needsUpdate=true};im.src=src;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;t.colorSpace=THREE.SRGBColorSpace;return t};
const ground0={value:pic($('ground').src)};
const surface=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82});
surface.onBeforeCompile=s=>{
  s.uniforms.uTime=time;s.uniforms.uNear=near;s.uniforms.uFire=uFire;s.uniforms.uGround=ground0;
  s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
    attribute vec4 fx;varying vec4 vFx;varying vec3 vW;varying float vSeed;uniform float uTime;`)
  .replace('#include <begin_vertex>',`#include <begin_vertex>
    vFx=fx;mat4 mm=modelMatrix;
    #ifdef USE_INSTANCING
      mm=modelMatrix*instanceMatrix;
    #endif
    vSeed=fract(sin(dot(mm[3].xz,vec2(12.98,78.23)))*43758.5);
    if(fx.w>.5&&fx.w<1.5)transformed.x+=sin(uTime*1.1+mm[3].x*.8+mm[3].z)*position.y*position.y*.011;
    if(fx.w>2.2&&fx.w<2.5){float dn=max(0.,-position.y);transformed.z-=(.5+.5*sin(uTime*2.6+position.x*5.))*.09*dn+sin(uTime*7.-dn*9.+position.x*11.)*.045*dn;transformed.x+=sin(uTime*3.-dn*5.)*.05*dn;}
    if(fx.w>1.5&&fx.w<2.2)transformed.z+=sin(uTime*3.2+position.x*9.+mm[3].x)*.022*smoothstep(.1,.5,position.y);
    vW=(mm*vec4(transformed,1.)).xyz;`);
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
    varying vec4 vFx;varying vec3 vW;varying float vSeed;uniform float uNear,uTime;uniform vec3 uFire[16];uniform sampler2D uGround;
    float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
    float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
    float fb(vec3 p){return ns(p)*.5+ns(p*2.1)*.27+ns(p*4.3)*.15+ns(p*9.)*.08;}
    float crack(vec2 p){vec2 n=floor(p),f=fract(p);float a=8.,b=8.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j);vec2 o=vec2(h3(vec3(n+g,3.)),h3(vec3(n+g,9.)));float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return b-a;}`)
  .replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
    if(vFx.w>.5&&vFx.w<1.5&&vW.y>.4&&-(viewMatrix*vec4(vW,1.)).z<uNear*(.82+.36*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))))discard;`)
  .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    float amt=vFx.y,hgt=0.;vec3 wn=inverseTransformDirection(normal,viewMatrix);
    if(vFx.w>3.5){
      vec3 g=texture2D(uGround,vW.xz*.36).rgb,g2=texture2D(uGround,vW.zx*.13+.3).rgb;float big=fb(vW*1.1),wet=smoothstep(.40,.62,fb(vW*.8+20.));
      float cr=smoothstep(.0,.035,crack(vW.xz*.62+fb(vW*3.)*.55))*.75+.25;cr=mix(1.,cr,smoothstep(.42,.55,fb(vW*.9+5.)));
      diffuseColor.rgb=g*(.45+g2*4.5)*(.75+.9*big)*(.86+.28*vSeed)*cr*1.0;diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.59,.11))),diffuseColor.rgb,.72);hgt=(big*.05+cr*.012);roughnessFactor=mix(.85,.52,wet);diffuseColor.rgb*=mix(1.,.72,wet);
    }else if(amt>.01){
      float big=fb(vW*1.7),fine=fb(vW*6.5);
      diffuseColor.rgb*=mix(1.,(.40+big*1.25)*(.55+.95*fine)*(.86+.28*vSeed),amt);
      if(amt>.85){vec2 cp=abs(wn.y)>.6?vW.xz:vec2(vW.x+vW.z,vW.y*.8);float cr=smoothstep(.0,.10,crack(cp*2.6+fine*.6));diffuseColor.rgb*=mix(.45,1.,cr);hgt=fine*.07+cr*.012;}
      float ms=smoothstep(.62-vFx.z*.42,.74-vFx.z*.42,wn.y*fb(vW*1.1+7.)+.12*fine)*step(.01,vFx.z);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.040,.047,.013)*(.4+1.3*fine),ms);
      if(vW.y<-1.1){float w=smoothstep(-1.1,-1.5,vW.y);diffuseColor.rgb*=1.-.6*w;roughnessFactor=mix(roughnessFactor,.25,w);}
    }
    if(hgt>0.){vec3 px=dFdx(vViewPosition),py=dFdy(vViewPosition),r1=cross(py,normal),r2=cross(normal,px);float dt=dot(px,r1);
      vec3 gr=sign(dt)*(dFdx(hgt)*r1+dFdy(hgt)*r2);if(abs(dt)>1e-9)normal=normalize(abs(dt)*normal+gr*1.2);wn=inverseTransformDirection(normal,viewMatrix);}
    vec3 eye=normalize(cameraPosition-vW),warm=vec3(0.);
    for(int i=0;i<16;i++){vec3 L=uFire[i]-vW;float d2=dot(L,L);if(d2>9.)continue;vec3 l=L*inversesqrt(d2);float fl=.88+.12*sin(uTime*9.+float(i)*2.)*sin(uTime*5.7+float(i));
      float a=fl*smoothstep(9.,0.,d2)/(1.+d2*4.5);warm+=vec3(1.,.50,.20)*a*(max(dot(wn,l),0.)*4.6+.4)*diffuseColor.rgb;
      warm+=vec3(1.,.45,.14)*a*pow(max(dot(reflect(-eye,wn),l),0.),18.)*(vFx.w>3.5?.10*(1.-roughnessFactor):.08);}
    totalEmissiveRadiance+=warm;
    if(vFx.w>2.5&&vFx.w<3.5){roughnessFactor=.36;vec3 rr=reflect(-eye,wn);float sky=smoothstep(-.15,.9,rr.y),band=smoothstep(.12,.0,abs(rr.y-.12+.1*sin(rr.x*4.)));
      totalEmissiveRadiance+=vColor.rgb*(vec3(.55,.66,.78)*sky*.75+vec3(.9,.6,.35)*band*.35+.03);}
    totalEmissiveRadiance+=vColor.rgb*vFx.x;`)};

const add=(geo,parent=scene,cast=true)=>{const m=new THREE.Mesh(geo,surface);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m};
function scatter(geo,list,cast=true){
  if(!list.length)return;const im=new THREE.InstancedMesh(geo,surface,list.length),m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler();
  list.forEach(({p,r=0,s=1,sy=s,tx=0,tz=0},i)=>im.setMatrixAt(i,m.compose(p,q.setFromEuler(e.set(tx,r,tz)),new THREE.Vector3(s,sy,s))));
  im.castShadow=cast;im.receiveShadow=true;im.frustumCulled=false;scene.add(im)}
const NOISE='float h2(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*37.);}float n2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}float f2(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}';
const land=[]; // круги суши для пены
{ // море, скалы, водопад, арка
  const r=seeded(33),u=(a,b)=>a+(b-a)*r(),V=(x,y,z)=>new THREE.Vector3(x,y,z),crags=[[],[],[],[],[]],trees=[[],[],[],[]],mush=[[],[]],ferns=[];
  const crag=(x,z,s,h)=>{crags[r()*5|0].push({p:V(x,SEA-.35,z),r:r()*6.28,s,sy:h,tx:u(-.06,.06),tz:u(-.06,.06)});land.push([x,z,s*.93])};
  const clump=(x,z,s,h,n=5)=>{crag(x,z,s,h);for(let i=0;i<n;i++){const a=r()*6.28,q=s*u(.65,1.15);crag(x+Math.cos(a)*q,z+Math.sin(a)*q,s*u(.28,.55),h*u(.3,.8))}};
  const top=(x,z,h,k)=>{const y=SEA-.35+h*.86;if(k<.35)trees[r()*4|0].push({p:V(x,y-.1,z),r:r()*6,s:u(.5,.95)});else if(k<.6)ferns.push({p:V(x,y,z),r:r()*6,s:u(.8,1.4)});else if(k<.75)mush[r()*2|0].push({p:V(x,y,z),r:r()*6,s:.8})};
  // остров в центре
  crag(-.35,-.55,.95,3.1);crag(.75,-.75,.80,2.7);crag(-1.15,-.05,.62,2.2);crag(1.45,-.15,.55,2.0);crag(.1,.35,.45,1.35);crag(-.55,.62,.42,1.2);crag(1.05,.45,.36,1.0);crag(-1.55,.75,.30,.85);crag(1.9,.7,.28,.8);
  trees[1].push({p:V(-.75,.95,-.8),r:1,s:.62},{p:V(-1.2,.25,-.35),r:2,s:.5});trees[2].push({p:V(1.15,.65,-1.0),r:3,s:.55});ferns.push({p:V(-.2,1.1,-.35),s:1.2},{p:V(1.3,.35,-.25),s:1});
  // арка справа внизу, как на эскизе
  const A=V(2.15,-.25,6.15),ay=YAW-.45;crag(1.45,5.55,.72,2.15);crag(2.95,6.55,.75,2.3);crag(2.55,5.45,.70,2.5);crag(1.0,6.35,.55,1.35);crag(2.1,6.75,.85,1.25);crag(.35,6.75,.42,1.0);crag(1.6,7.5,.7,1.1);
  const arch=add(archModel());arch.position.set(1.95,-.52,6.2);arch.rotation.y=ay;arch.scale.setScalar(1.05);
  mush[0].push({p:V(.95,-.68,6.45),s:.8},{p:V(.32,-1.0,6.85),s:.75});ferns.push({p:V(1.35,.10,5.75),s:1.5},{p:V(1.65,-.62,6.8),s:1.3},{p:V(2.5,-.6,6.9),s:1.4});trees[0].push({p:V(3.35,-.1,5.9),r:1,s:1.05});trees[3].push({p:V(3.1,-.2,7.1),r:2,s:.95});
  // остальной берег
  for(let a=0;a<46;a++){const t=a/46*TAU+u(-.05,.05),k=u(1,1.5),x=Math.cos(t)*12.2*k,z=Math.sin(t)*7.6*k,d=Math.min(...P.map(q=>Math.hypot(q.x-x,q.z-z)));if(d<2.3||Math.hypot(x-2,z-6.3)<2.6)continue;
    const s=u(.6,1.35),h=u(1.2,3.2);clump(x,z,s,h,4);for(let i=0;i<4;i++)top(x+u(-.4,.4)*s,z+u(-.4,.4)*s,h*(i?u(.8,1):1),r())}
  for(let i=0;i<34;i++){const x=u(-10,10),z=u(-5.5,5.5),d=Math.min(...P.map(q=>Math.hypot(q.x-x,q.z-z)));if(d>1.22)crag(x,z,u(.14,.32),u(.5,.95))}
  crags.forEach((l,i)=>scatter(cragModel(i+3),l));trees.forEach((l,i)=>scatter(treeModel(i+1),l));mush.forEach((l,i)=>scatter(mushroomModel(i+1),l,false));scatter(fernModel(),ferns,false);
  scatter(slabModel(),P.map(p=>({p})));for(const c of[0,1,2])scatter(cliffModel(c+1),P.filter((_,i)=>i%3===c).map(p=>({p,r:0})));
}
{ // вода: расстояние до берега считаем один раз и кладём в текстуру
  const w=320,h=224,X=22,Z=15,d=new Uint8Array(w*h*4);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const x=(i+.5)/w*2*X-X,z=(j+.5)/h*2*Z-Z;let m=9;for(const p of P)m=Math.min(m,Math.hypot(p.x-x,p.z-z)-.90);for(const [a,b,q] of land)m=Math.min(m,Math.hypot(a-x,b-z)-q);d[(j*w+i)*4]=clamp(m/2,0,1)*255;d[(j*w+i)*4+3]=255}
  const shore=new THREE.DataTexture(d,w,h);shore.magFilter=shore.minFilter=THREE.LinearFilter;shore.needsUpdate=true;
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([-60,SEA,-60,-60,SEA,60,60,SEA,60,-60,SEA,-60,60,SEA,60,60,SEA,-60],3));
  const sea=new THREE.Mesh(g,new THREE.ShaderMaterial({uniforms:{uTime:time,uFire,shore:{value:shore},far:scene.userData.far={value:new THREE.Vector2(20,40)},night:{value:night}},
    vertexShader:'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader:NOISE+`varying vec3 w;uniform float uTime;uniform vec3 uFire[16],night;uniform sampler2D shore;uniform vec2 far;
    float hg(vec2 p){float t=uTime*.22;vec2 q=p+.55*vec2(f2(p*.7+t),f2(p*.7-t+9.));return f2(q*1.3+vec2(t,-t*.6))+.35*f2(q*4.5-vec2(t*1.6,t));}
    void main(){vec2 p=w.xz;float e=.035,h=hg(p);vec3 n=normalize(vec3(h-hg(p+vec2(e,0.)),e*3.2,h-hg(p+vec2(0.,e))));
      vec3 eye=normalize(cameraPosition-w),r=reflect(-eye,n);float d=texture2D(shore,vec2((w.x+22.)/44.,(w.z+15.)/30.)).r*2.;
      vec3 c=mix(vec3(.0025,.0095,.015),vec3(.010,.036,.050),smoothstep(.45,1.0,h));
      float fr=pow(1.-max(dot(n,eye),0.),4.);c+=vec3(.05,.085,.11)*fr*.35;
      c+=vec3(.30,.40,.47)*pow(max(dot(r,normalize(vec3(.55,.62,-.55))),0.),70.)*.16;
      float t=uTime*.16;vec2 q=p*1.05+1.5*vec2(f2(p*.55+t),f2(p*.55+7.-t));float ridge=1.-abs(2.*f2(q*1.5+vec2(-t*1.3,t))-1.);
      float line=pow(ridge,17.)*smoothstep(.40,.72,f2(p*.55-t*.5+3.)),lap=.09*sin(uTime*1.3+f2(p*2.)*9.);
      float foam=line*.34+smoothstep(.62,.0,d+lap)*pow(ridge,8.)*1.0+smoothstep(.15,.0,d+lap*.6)*.38*f2(p*7.+t*3.);
      c+=vec3(.36,.43,.47)*foam*.50*(.25+1.1*f2(p*12.-t*2.));
      for(int i=0;i<16;i++){vec3 L=uFire[i]-w;float k=dot(L,L);if(k<60.)c+=vec3(1.,.44,.12)*pow(max(dot(r,L*inversesqrt(k)),0.),90.)*.8/(1.+k*.7);}
      c=mix(c,night,smoothstep(far.x,far.y,distance(cameraPosition,w)));gl_FragColor=vec4(c,1.);}`}));sea.frustumCulled=false;scene.add(sea);
  // водопад
  const vs=[],uv=[],N=14,pt=(a,k)=>{const t=k/N,out=.62+.30*Math.min(1,t*3)+.12*t,y=lerp(.98,SEA+.02,Math.max(0,t*1.12-.12)),s=(a-.5)*(.44+.30*t);const c=local({x:.28,z:-.62},YAW-.1,s,-out);return[c.x,y,c.z]};
  for(let k=0;k<N;k++){const a=pt(0,k),b=pt(1,k),c=pt(1,k+1),d=pt(0,k+1);vs.push(...a,...d,...c,...a,...c,...b);uv.push(0,k/N,0,(k+1)/N,1,(k+1)/N,0,k/N,1,(k+1)/N,1,k/N)}
  const fg=new THREE.BufferGeometry();fg.setAttribute('position',new THREE.Float32BufferAttribute(vs,3));fg.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  scene.add(new THREE.Mesh(fg,new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{uTime:time},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:NOISE+`varying vec2 u;uniform float uTime;void main(){float a=f2(vec2(u.x*13.,u.y*2.6-uTime*1.5)),b=f2(vec2(u.x*34.,u.y*5.-uTime*2.4));float e=smoothstep(0.,.22,u.x)*smoothstep(1.,.78,u.x);
      gl_FragColor=vec4(vec3(.52,.60,.64)*(.35+1.1*a*b*2.2),e*smoothstep(.22,.62,a*.7+b*.5+u.y*.12)*.95);}`})));
}
scene.userData.fall=local({x:.28,z:-.62},YAW-.1,0,-1.1,SEA+.1);

const G={castle:[0,1].map(castleModel),barracks:[0,1].map(barracksModel),field:fieldModel(),knight:[0,1].map(knightModel)};
for(const f of fires)add(brazierModel()).position.set(f.x,.02,f.z);
const flat=o=>new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,...o}),fillGeo=hexRing(0,.90);
// меловые цифры
const STROKE=['M.42 .06Q.12 .02 .08 .52Q.05 .98 .36 .94Q.68 .9 .7 .45Q.7 .04 .42 .06','M.18 .30L.52 .05L.42 .96','M.10 .22Q.35 -.02 .62 .08Q.82 .22 .55 .5L.06 .92Q.4 .84 .74 .87','M.10 .13Q.4 .07 .72 .07Q.55 .28 .30 .42Q.80 .36 .74 .66Q.62 .98 .04 .90','M.34 .05L.08 .58Q.4 .54 .76 .52M.60 .26L.48 .96','M.74 .07L.26 .10L.17 .44Q.76 .34 .71 .67Q.58 .99 .06 .90','M.62 .03Q.10 .32 .10 .70Q.18 1 .48 .93Q.80 .76 .62 .55Q.36 .42 .14 .70','M.08 .11Q.4 .08 .76 .06Q.46 .42 .32 .96','M.64 .17Q.32 -.06 .19 .22Q.24 .42 .50 .52Q.80 .75 .45 .94Q.04 .92 .19 .66Q.56 .46 .64 .17','M.66 .22Q.40 -.05 .14 .22Q.10 .50 .40 .50Q.64 .42 .67 .20L.50 .96'].map(d=>new Path2D(d));
function chalk(v,text,side){
  const c=v.canvas,g=c.getContext('2d'),w=c.width,h=c.height,k=h*.74,step=k*.80,rn=seeded(v.i*31+Number(text));g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over';g.clearRect(0,0,w,h);g.lineCap='butt';g.lineJoin='round';
  g.strokeStyle=side?'#b98f62':'#86a69e';
  [...text].forEach((ch,i)=>{g.setTransform(k*.92,0,-k*.10,k,w/2+(i-text.length/2)*step+k*.08,h*.13);for(let q=0;q<4;q++){g.globalAlpha=.55;g.lineWidth=.150-q*.012;const o=(rn()-.5)*.028;g.translate(o,o*.6);g.stroke(STROKE[ch]);g.translate(-o,-o*.6)}});
  g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='destination-out';
  for(let q=0;q<2600;q++){g.globalAlpha=.25+rn()*.6;g.beginPath();g.arc(rn()*w,rn()*h,.5+rn()*rn()*3.6,0,7);g.fill()}
  for(let q=0;q<60;q++){g.globalAlpha=.5;g.lineWidth=.6+rn()*1.4;const x=rn()*w,y=rn()*h;g.beginPath();g.moveTo(x,y);g.lineTo(x+(rn()-.5)*50,y+(rn()-.5)*36);g.stroke()}
  v.tex.needsUpdate=true}
const quad=(()=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([-.5,0,-.5,-.5,0,.5,.5,0,.5,-.5,0,-.5,.5,0,.5,.5,0,-.5],3));g.setAttribute('uv',new THREE.Float32BufferAttribute([0,1,0,0,1,0,0,1,1,0,1,1],2));return g})();
const view=TERRAIN.map((t,i)=>{
  const b=t.capital?'castle':{field:'field',barracks:'barracks'}[first[i].building],v={i,b,side:-1,units:-1,wait:0};
  if(b){v.home=add(b==='field'?G.field:G[b][t.side]);v.home.position.copy(local(P[i],YAW,b==='castle'?0:b==='field'?-.02:.02,b==='castle'?.12:.22));v.home.rotation.y=b==='castle'?YAW+.2:b==='field'?YAW+.38:FACE;v.home.scale.setScalar(b==='castle'?.95:b==='field'?1.08:1.12)}
  v.fill=new THREE.Mesh(fillGeo,flat({opacity:0}));v.fill.position.copy(P[i]).y=.006;v.fill.renderOrder=1;scene.add(v.fill);
  v.canvas=document.createElement('canvas');v.canvas.width=384;v.canvas.height=256;v.tex=new THREE.CanvasTexture(v.canvas);v.tex.colorSpace=THREE.SRGBColorSpace;v.tex.anisotropy=8;
  v.num=new THREE.Mesh(quad,flat({map:v.tex,polygonOffset:true,polygonOffsetFactor:-2}));v.num.renderOrder=2;scene.add(v.num);return v});
// цветная кайма по берегу и по границе владений
const NEXT=P.map((p,i)=>[0,1,2,3,4,5].map(k=>{const a=HEX+(k+.5)*TAU/6;return P.findIndex(q=>Math.hypot(q.x-p.x-Math.cos(a)*Math.sqrt(3),q.z-p.z-Math.sin(a)*Math.sqrt(3))<.1)}));
const edges=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));edges.frustumCulled=false;scene.add(edges);let edgeKey='';
function drawEdges(){
  const reach=TERRAIN.map((_,i)=>selected>=0&&i!==selected&&state.cells[i].side===1&&targetInRange(state.cells,0,selected,i)),key=selected+view.map(v=>v.side).join('')+reach.map(Number).join('');if(key===edgeKey)return;edgeKey=key;
  const p=[],c=[],put=(a,b,y0,y1,r0,r1,rgb,i,k)=>{for(let q=0;q<9;q++){const f=.62+.55*Math.abs(Math.sin(i*7+k*13+q*4.7)),[s,e]=[(q+.04)/9,(q+.96)/9],at=(t,r,y)=>[P[i].x+lerp(Math.cos(a),Math.cos(b),t)*r,y,P[i].z+lerp(Math.sin(a),Math.sin(b),t)*r],w=[at(s,r0,y0),at(e,r0,y0),at(e,r1,y1),at(s,r1,y1)];
    for(const j of[0,1,2,0,2,3]){p.push(...w[j]);c.push(...rgb.map(x=>x*f))}}};
  view.forEach(v=>{for(let k=0;k<6;k++){const n=NEXT[v.i][k],a=HEX+k*TAU/6,b=a+TAU/6,sel=v.i===selected,own=v.side?[.62,.25,.055]:[.030,.27,.34];
    if(sel||reach[v.i]||n<0||view[n].side!==v.side)put(a,b,.031,.031,.932,sel?.968:.962,sel?[1.05,.60,.13]:reach[v.i]?[1.3,.34,.05]:own,v.i,k);
    if(n<0)put(a,b,-.215,-.185,.9875,.9875,sel?[.62,.38,.10]:own,v.i,k)}});
  edges.geometry.dispose();edges.geometry=new THREE.BufferGeometry();edges.geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3));edges.geometry.setAttribute('color',new THREE.Float32BufferAttribute(c,3))}
const flash=new THREE.PointLight(0xff9a40,0,8,1.6);scene.add(flash);

// ---------- рыцари: суставы, позы и след меча
function knight(side){
  const g=new THREE.Group();g.scale.setScalar(1.12);scene.add(g);const j=g.userData.j={};
  for(const [n,p] of Object.entries(G.knight[side]))if(n==='body')j.body=add(p.geo,g).translateX(p.at[0]).translateY(p.at[1]).translateZ(p.at[2]);
  for(const [n,p] of Object.entries(G.knight[side])){if(n==='body')continue;const leg=n.startsWith('leg'),b=G.knight[side].body.at,m=add(p.geo,leg?g:j.body);m.position.set(...p.at.map((c,i)=>leg?c:c-b[i]));j[n]=m}
  return g}
const ease=(a,b,t)=>{t=clamp((t-a)/(b-a),0,1);return t*t*(3-2*t)},snap=(a,b,t)=>{t=clamp((t-a)/(b-a),0,1);return 1-(1-t)**4};
// удар: замах, рывок, застывание в попадании, возврат. u от 0 до 1
function swing(j,u,kind){
  const up=ease(0,.36,u),hit=snap(.42,.52,u),back=ease(.68,1,u),w=up*(1-hit),h=hit*(1-back);
  if(kind){j.armR.rotation.set(-.35*w-.10*h,1.15*w-1.45*h,-.5*w+.2*h);j.body.rotation.y=.75*w-.75*h;j.body.rotation.x=.05*w+.24*h}
  else{j.armR.rotation.set(-1.75*w+.85*h,.15*w-.35*h,-.25*w);j.body.rotation.y=.35*w-.35*h;j.body.rotation.x=-.24*w+.40*h}
  j.legL.rotation.x=.20*w-.30*h;j.legR.rotation.x=.10*w+.22*h;j.armL.rotation.set(.30*h-.25*w,.3*h,0);j.cape.rotation.x=.12*w-.30*h;return h}
function pose(g,mode,t,dt){
  const j=g.userData.j,q=Math.min(1,dt*14);
  if(mode==='fight'){swing(j,(t*1.15)%1,Math.floor(t*1.15)%2);g.rotation.x=0;return}
  const walk=mode==='walk',s=Math.sin(t*10),to=(o,x,y=0,z=0)=>{o.rotation.x=lerp(o.rotation.x,x,q);o.rotation.y=lerp(o.rotation.y,y,q);o.rotation.z=lerp(o.rotation.z,z,q)},b=Math.sin(t*1.7);
  if(walk){to(j.legL,.42+s*.62);to(j.legR,-.55-s*.62);to(j.body,.20,s*.10);to(j.armR,-.35-s*.25,.2);to(j.armL,-.15+s*.25);to(j.cape,.42+Math.abs(s)*.10);g.position.y=.02+Math.abs(Math.cos(t*10))*.05}
  else{to(j.legL,0);to(j.legR,0);to(j.body,.03+b*.025,b*.05);to(j.armR,b*.05,b*.03);to(j.armL,-b*.04);to(j.cape,.05+b*.05)}}
// огненная дуга за клинком
const TIP=new THREE.Vector3(),HILT=new THREE.Vector3(),blade=(m,a,b)=>{const h=[-.23,-.32,.74],d=norm([-.10,-.62,.46]),p=[-.21,-.02,.85],at=k=>h.map((c,i)=>c+d[i]*k-p[i]),A=at(.56),B=at(.82);m.updateWorldMatrix(true,false);a.set(A[0],A[2],-A[1]).applyMatrix4(m.matrixWorld);b.set(B[0],B[2],-B[1]).applyMatrix4(m.matrixWorld)};
function slash(rgb){
  const N=9,geo=new THREE.BufferGeometry(),pos=new Float32Array(N*18),col=new Float32Array(N*18),list=[];geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setAttribute('color',new THREE.BufferAttribute(col,3));
  const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide}));m.frustumCulled=false;m.renderOrder=4;scene.add(m);
  return(arm,on)=>{blade(arm,HILT,TIP);list.unshift([HILT.clone(),TIP.clone(),on]);if(list.length>N+1)list.pop();pos.fill(0);col.fill(0);
    for(let i=0;i<list.length-1;i++){const [a,b,o]=list[i],[c,d,e]=list[i+1],f=Math.min(o,e)*(1-i/N)**1.4,k=Math.min(o,e)*(1-(i+1)/N)**1.4;
      [[a,0],[b,f],[d,k],[a,0],[d,k],[c,0]].forEach(([p,v],n)=>{pos.set([p.x,p.y,p.z],i*18+n*3);col.set(rgb.map(x=>x*v),i*18+n*3)})}
    geo.attributes.position.needsUpdate=geo.attributes.color.needsUpdate=true}}

// ---------- постановка битвы: пары рубятся на перешейке, резерв подбегает, с неба падают метеоры
const pairs=SHOW?[[-.10,.42,0,1.12],[.12,-.50,.9,1.02]].map(([x,z,o,s])=>({x,z,s,t:o,n:0,a:[0,1].map(k=>({g:knight(k),arc:slash(k?[.85,.24,.04]:[.10,.46,.56])}))})):[],
  extras=SHOW?[[16,17,0,0],[20,21,1,.5]].map(([f,to,s,o])=>({f,to,s,t:o*4,g:knight(s)})):[];let skyAt=1.2;
if(SHOW)addEventListener('load',()=>{ignite(-.15,2.35,1e9);ignite(1.62,3.42,1e9);ignite(P[20].x+.62,P[20].z+.45,1e9)});
const wound=(i,n)=>{const c=state.cells[i];let u=c.units-n;if(u<4){u+=9;floatText(P[i],'+9','plus')}state={...state,cells:state.cells.map((q,k)=>k===i?{...q,units:u}:q)};paintTile(view[i])};
function battle(dt){
  if(!SHOW||!dt)return;
  for(const p of pairs){
    const L=1.55,slam=p.n%5===4;p.stop=Math.max(0,(p.stop||0)-dt);const d=p.stop>0?dt*.06:dt,was=p.t%L/L;p.t+=d;const u=p.t%L/L;if(u<was){p.n++;p.done=false}
    const A=p.n%2,B=1-A,jump=slam?Math.sin(clamp((u-.10)/.38,0,1)*Math.PI):0;
    p.a.forEach((k,i)=>{const dir=i?1:-1,j=k.g.userData.j,att=i===A,near=.47;
      let x=p.x+dir*near,lunge=0;
      if(att){const h=swing(j,u,slam?0:p.n%4>1?1:0);lunge=h*.13-(ease(0,.36,u)-ease(.36,.48,u))*.16;if(slam)lunge-=.34*(1-snap(.30,.48,u))*ease(0,.2,u)*(u<.5?1:0);k.arc(j.armR,u>.38&&u<.62?1:0);k.g.position.y=.02+jump*.62;if(slam)j.legR.rotation.x=lerp(j.legR.rotation.x,.9,jump)}
      else{const block=ease(.18,.40,u)*(1-ease(.75,1,u)),rec=snap(.48,.56,u)*(1-ease(.62,.95,u));j.armL.rotation.set(-.75*block+.3*rec,-1.05*block,0);j.armR.rotation.set(.25*block,.5*block,0);j.body.rotation.set(-.12*block-.30*rec,.30*block,0);j.legL.rotation.x=-.12*block;j.legR.rotation.x=.16*block-.22*rec;j.cape.rotation.x=.38*rec+.05;lunge=-rec*(slam?.34:.14);k.arc(j.armR,0);k.g.position.y=.02}
      k.g.position.x=x-dir*lunge*p.s;k.g.position.z=p.z+3+(i?-.05:.05);k.g.rotation.y=i?-Math.PI/2:Math.PI/2;k.g.scale.setScalar(p.s)});
    if(u>.49&&!p.done){p.done=true;p.stop=slam?.16:.085; // пауза в момент удара
      const dir=B?1:-1;tmp.set(p.x+dir*.22,.72*p.s,p.z+3);burst(tmp.clone().setY(.45),slam?46:24,[1,.68,.26],slam?4:2.9);puff(tmp.x,.5,tmp.z,.2,.8,.9,[.24,.20,.17],.4);
      const hurt=1+(p.n+(p.z>0?1:0))%2+(slam?2:0),i=B?21:17;floatText(tmp.clone().setY(.5),'−'+hurt,'loss');wound(i,hurt);
      if(slam)explode(tmp.clone().setY(0),.62);else{flash.position.copy(tmp);flash.intensity=11;shake=Math.min(1,shake+.20);sfx('hit')}}}
  for(const e of extras){ // резерв: разбег от казармы и боевой клич
    e.t+=dt;const T=6.4,u=e.t%T,run=clamp((u-.6)/1.7,0,1),a=P[e.f],b=P[e.to],dir=e.s?-1:1;tmp.lerpVectors(local(a,YAW,.50,-.42),new THREE.Vector3(b.x-dir*.62,0,b.z+(e.s?-.50:.55)*-1+(e.s?-.05:.0)),run);
    const go=run>0&&run<1;e.g.position.set(tmp.x,.02,tmp.z);e.g.rotation.y=e.s?-Math.PI/2:Math.PI/2;if(go)e.g.rotation.y=Math.atan2(b.x-a.x,b.z-a.z);pose(e.g,go?'walk':u<4?'fight':'idle',e.t,dt);e.g.scale.setScalar(.98*Math.min(1,u*4,(T-u)*4)+.001);if(go&&Math.random()<dt*9)puff(tmp.x,.05,tmp.z,.12,.5,.8,[.12,.09,.07],.35,0,.2)}
  skyAt-=dt;if(skyAt<0){skyAt=1.5+Math.random()*1.7;const spots=[[.55,4.75,1],[-.9,1.55,1],[2.35,4.35,1],[P[17].x-.55,2.45,0],[P[21].x+.55,2.42,0],[P[20].x-.35,3.62,0],[P[16].x+.55,3.5,0],[1.1,1.7,1]],s=spots[Math.random()*spots.length|0];meteor(new THREE.Vector3(s[0],0,s[1]),!!s[2])}
  if(Math.random()<dt*5)ember(.0+(Math.random()-.5)*5,0,3+(Math.random()-.5)*3)}
function drift(dt){touched-=dt;if(touched>0)return;const t=time.value;look({x:.05+Math.sin(t*.13)*.35,z:2.75+Math.cos(t*.11)*.15,d:Math.max(6.6,3.9/(2*TAN*W/H))+Math.sin(t*.21)*1.0,yaw:YAW+Math.sin(t*.16)*.16})}

const heroes=[0,1].map(s=>({m:knight(s),at:-1,pop:0})),HERO=[17,21];
function heroSpot(i,m,side){const b=view[i].b;m.position.copy(local(P[i],YAW,b?.30:-.10,b?-.12:.20,.02));m.rotation.y=side?-Math.PI/2:Math.PI/2+.10}
function setHero(side,i){const h=heroes[side];if(h.at!==i){h.at=i;h.pop=0}h.m.visible=i>=0;if(i>=0)heroSpot(i,h.m,side)}
function paintTile(v){
  const c=state.cells[v.i];if(v.side===c.side&&v.units===c.units)return;
  if(v.side!==c.side&&v.home&&v.b!=='field')v.home.geometry=G[v.b][c.side];
  if(v.units>=0&&c.units>v.units)v.bump=1;v.side=c.side;v.units=c.units;chalk(v,String(c.units),c.side)}

// ---------- частицы и всплывающие числа
const DOT=1500,dots=Array.from({length:DOT},()=>({life:0})),dotPos=new Float32Array(DOT*3),dotCol=new Float32Array(DOT*4),dotGeo=new THREE.BufferGeometry();let dotAt=0;
dotGeo.setAttribute('position',new THREE.BufferAttribute(dotPos,3));dotGeo.setAttribute('tint',new THREE.BufferAttribute(dotCol,4));
const dotMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{px:{value:20},uTime:time},
  vertexShader:'attribute vec4 tint;varying vec4 v;varying float s;uniform float px;void main(){v=tint;s=fract(float(gl_VertexID)*.618);vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(600.,px*tint.a*(tint.a>1.?1.5:1.)/-p.z);}',
  // мелкие точки остаются искрами, крупные превращаются в рваные языки пламени
  fragmentShader:NOISE+`varying vec4 v;varying float s;uniform float uTime;void main(){vec2 p=gl_PointCoord*2.-1.;float d=length(p),big=smoothstep(.85,1.25,v.a);float spark=smoothstep(1.,0.,d);
    float n=f2(vec2(p.x*1.9,p.y*1.3+uTime*1.6)+s*50.),k=smoothstep(.95,.05,d+(n-.42)*2.3);vec3 fire=v.rgb*(.16+1.05*k*k)*vec3(1.,.55+.55*k,.4+.8*k);
    gl_FragColor=vec4(mix(v.rgb*2.4,fire,big),mix(spark,k*.62,big));}`});
const cloud=new THREE.Points(dotGeo,dotMat);cloud.frustumCulled=false;scene.add(cloud);
function burst(p,n,rgb,speed=2.6){
  for(let i=0;i<n;i++){const a=Math.random()*TAU,s=speed*(.3+Math.random());
    Object.assign(dots[160+dotAt++%(DOT-160)],{x:p.x,y:p.y+.4,z:p.z,vx:Math.cos(a)*s,vy:1+Math.random()*3.2,vz:Math.sin(a)*s,life:1,k:1.1+Math.random()*1.6,rgb,size:.22+Math.random()*.30,g:7,drag:0,puff:0})}}

// ---------- дым, взрывы, пожары, метеоры
const SM=460,CH=forts.length*14,smoke=Array.from({length:SM},()=>({t:1,life:1})),sPos=new Float32Array(SM*3),sTint=new Float32Array(SM*4),sInfo=new Float32Array(SM*2),sGeo=new THREE.BufferGeometry();let smAt=0;
sGeo.setAttribute('position',new THREE.BufferAttribute(sPos,3));sGeo.setAttribute('tint',new THREE.BufferAttribute(sTint,4));sGeo.setAttribute('info',new THREE.BufferAttribute(sInfo,2));
const smokeMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{px:{value:900},uTime:time},
  vertexShader:'attribute vec4 tint;attribute vec2 info;varying vec4 v;varying float s;uniform float px;void main(){v=tint;s=info.y;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(700.,px*info.x/-p.z);}',
  fragmentShader:NOISE+`varying vec4 v;varying float s;uniform float uTime;void main(){vec2 p=gl_PointCoord*2.-1.;float a=s*6.28+uTime*.25*(s-.5)*2.;p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;float n=f2(p*1.7+s*40.+uTime*.12),d=length(p);
    float k=smoothstep(1.,.15,d+(n-.5)*1.1)*v.a;if(k<.004)discard;gl_FragColor=vec4(v.rgb*(.45+1.25*n)*(1.15-.35*gl_PointCoord.y),k);}`});
const haze=new THREE.Points(sGeo,smokeMat);haze.frustumCulled=false;haze.renderOrder=3;cloud.renderOrder=4;scene.add(haze);
const chimneys=forts.map(i=>{const h=local(P[i],YAW,.02,.22);return local(h,FACE,-.17*1.12,.08*1.12,1.16)});
function puff(x,y,z,s0,s1,life,rgb,a,vx=0,vy=.5,vz=0){Object.assign(smoke[CH+smAt++%(SM-CH)],{x,y,z,s0,s1,life,rgb,a,vx,vy,vz,t:0,seed:Math.random()})}
function stepSmoke(dt){
  smoke.forEach((q,i)=>{
    if(i<CH){const c=chimneys[i/14|0],k=i%14,u=(time.value*.19+k/14+(i/14|0)*.31)%1,w=Math.sin(time.value*.8+k*1.7+c.x)*.10*u;
      sPos.set([c.x+u*u*.75+w,c.y+u*1.65,c.z-u*u*.25+w*.6],i*3);sTint.set([.30,.31,.335,.62*Math.min(1,u*8)*(1-u)**.9],i*4);sInfo.set([.16+u*.95,(k*.377+i*.01)%1],i*2);return}
    if(q.t>=1){sTint[i*4+3]=0;return}
    q.t=Math.min(1,q.t+dt/q.life);const f=Math.exp(-dt*1.4);q.vx=q.vx*f+dt*.16;q.vz*=f;q.vy=q.vy*Math.exp(-dt*.7);q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt;
    sPos.set([q.x,q.y,q.z],i*3);sTint.set([...q.rgb,q.a*Math.min(1,q.t*9)*(1-q.t)**1.1],i*4);sInfo.set([lerp(q.s0,q.s1,1-(1-q.t)**2.2),q.seed],i*2)});
  for(const n of['position','tint','info'])sGeo.attributes[n].needsUpdate=true;
  for(const b of burns){
    if(b.life<=0)continue;b.life-=dt;if(b.life<=0){b.p.y=-99;continue}const k=Math.min(1,b.life*.8);b.p.y=.38;
    if(Math.random()<dt*46*k)flame(b.x+(Math.random()-.5)*.44,.03,b.z+(Math.random()-.5)*.36,1.9*k,.9);
    if(Math.random()<dt*5)puff(b.x+(Math.random()-.5)*.2,.6,b.z,.30,1.35,3,[.085,.074,.068],.75,0,.85);
    if(Math.random()<dt*7)ember(b.x,.3,b.z)}
  for(const r of rings){r.t+=dt*2.1;r.m.visible=r.t<1;const e=1-(1-Math.min(1,r.t))**3;r.m.scale.setScalar(.2+e*r.k);r.m.material.opacity=(1-r.t)*.8}
  shake=Math.max(0,shake-dt*1.5);stepMeteors(dt)}
const dot=o=>Object.assign(dots[160+dotAt++%(DOT-160)],{vx:0,vy:0,vz:0,life:1,k:1,g:0,drag:0,puff:0,size:1},o);
function flame(x,y,z,size,up){dot({x,y,z,vy:up*(.6+Math.random()*.7),vx:(Math.random()-.5)*.2,k:1.5+Math.random(),g:-.6,rgb:[.75,.20+Math.random()*.14,.035],size:size*(.7+Math.random()*.6),puff:1})}
function ember(x,y,z){dot({x:x+(Math.random()-.5)*.3,y,z:z+(Math.random()-.5)*.3,vx:.2+(Math.random()-.5)*.6,vy:.9+Math.random()*1.3,vz:(Math.random()-.5)*.5,k:.45+Math.random()*.4,g:-.2,rgb:[1,.40,.07],size:.20+Math.random()*.16})}
const rings=Array.from({length:4},()=>{const m=new THREE.Mesh(hexRing(.80,1),flat({color:new THREE.Color(.75,.26,.05),blending:THREE.AdditiveBlending}));m.visible=false;m.renderOrder=2;scene.add(m);return{m,t:1,k:1}});let ringAt=0;
function ignite(x,z,life){const b=burns.reduce((a,c)=>c.life<a.life?c:a);b.x=x;b.z=z;b.life=life;b.p.set(x,.38,z)}
function explode(p,k=1,water){
  const y=water?SEA:.05,n=q=>(Math.random()-.5)*q;
  if(water)for(let i=0;i<46*k;i++)dot({x:p.x+n(.4),y:y+.1,z:p.z+n(.4),vx:n(2.6),vy:2+Math.random()*4.2,vz:n(2.6),g:8,k:1,rgb:[.05,.065,.075],size:.6,puff:1});
  else for(let i=0;i<26*k;i++){const a=Math.random()*TAU,s=Math.random()*2.3*k;dot({x:p.x+n(.2),y:y+.15+Math.random()*.3,z:p.z+n(.2),vx:Math.cos(a)*s,vy:.6+Math.random()*2.3*k,vz:Math.sin(a)*s,drag:3.2,k:1.5+Math.random()*1.1,g:-1,rgb:[1,.30+Math.random()*.25,.06],size:(2.6+Math.random()*3)*k,puff:1})}
  for(let i=0;i<30*k;i++){const a=Math.random()*TAU,s=2+Math.random()*4.5;dot({x:p.x,y:y+.2,z:p.z,vx:Math.cos(a)*s*k,vy:2+Math.random()*4.5*k,vz:Math.sin(a)*s*k,g:9,k:.8+Math.random()*.9,rgb:[1,.55,.16],size:.35+Math.random()*.4})}
  for(let i=0;i<13*k;i++){const a=Math.random()*TAU,s=.5+Math.random()*1.5*k;puff(p.x+Math.cos(a)*.2,y+.2+Math.random()*.5,p.z+Math.sin(a)*.2,.35*k,(1.5+Math.random())*k,2.2+Math.random()*1.7,water?[.24,.28,.31]:[.13,.108,.095],water?.35:.80,Math.cos(a)*s,.7+Math.random()*1.0,Math.sin(a)*s)}
  const r=rings[ringAt++%4];r.t=0;r.k=1.9*k;r.m.position.set(p.x,y+.02,p.z);
  flash.position.set(p.x,y+1,p.z);flash.intensity=42*k;shake=Math.min(1,shake+.62*k);sfx('hit')}
const meteors=[],rockGeo=cragModel(9);
function meteor(to,water){const m=add(rockGeo);m.scale.setScalar(.15);meteors.push({m,to:to.clone(),from:new THREE.Vector3(to.x+3.6+Math.random()*2,8.5,to.z-3.5-Math.random()*2),t:0,water})}
function stepMeteors(dt){
  for(const q of meteors){q.t+=dt/.95;const e=q.t**1.25;q.m.position.lerpVectors(q.from,q.water?tmp.copy(q.to).setY(SEA):q.to,Math.min(1,e));q.m.rotation.set(q.t*9,q.t*7,0);const p=q.m.position;
    if(dt)for(let i=0;i<4;i++)dot({x:p.x+(Math.random()-.5)*.2,y:p.y+(Math.random()-.5)*.2,z:p.z+(Math.random()-.5)*.2,vx:.6,vy:.8,k:1.9,rgb:[1,.36,.07],size:3.0*Math.random()+1.2,puff:1});
    if(dt&&Math.random()<.65)puff(p.x,p.y,p.z,.25,.9,1.5,[.12,.10,.09],.62,.2,.2);
    if(q.t>=1){q.dead=1;scene.remove(q.m);explode(q.to,q.water?.9:1.05,q.water);if(!q.water)ignite(q.to.x,q.to.z,6)}}
  for(let i=meteors.length;i--;)if(meteors[i].dead)meteors.splice(i,1)}

function stepDots(dt){
  dots.forEach((d,i)=>{
    if(i<140){ // пламя: 10 язычков и 4 искры на каждую жаровню
      const f=fires[i/14|0],q=i%14,spark=q>9,t=(time.value*(spark?.45:1.25)+q*.373+(i/14|0)*.21)%1,w=(1-t)*(spark?.16:.075),s=Math.sin(q*9.1+time.value*(spark?1.2:5));
      dotPos.set([f.x+Math.cos(q*2.4)*w+s*.05*t,f.y-.20+t*(spark?.95:.34),f.z+Math.sin(q*2.4)*w+s*.03*t],i*3);dotCol.set(spark?[1,.42,.08,.13*(1-t)]:[.62,.24*(1-t*.6),.05*(1-t),.95*(1-t*.8)],i*4);return}
    if(i<160){const p=scene.userData.fall,t=(time.value*.5+i*.137)%1,a=i*2.4;dotPos.set([p.x+Math.cos(a)*.35*t,p.y+t*.35,p.z+Math.sin(a)*.3*t],i*3);dotCol.set([.03,.038,.042,2.6*(1-t)*Math.min(1,t*5)],i*4);return}
    if(d.life<=0){dotCol[i*4+3]=0;return}
    d.life-=dt*d.k;d.vy-=(d.g??7)*dt;if(d.drag){const q=Math.exp(-d.drag*dt);d.vx*=q;d.vy*=q;d.vz*=q}d.x+=d.vx*dt;d.y=Math.max(.03,d.y+d.vy*dt);d.z+=d.vz*dt;
    dotPos.set([d.x,d.y,d.z],i*3);dotCol.set([...d.rgb.map(c=>c*Math.max(0,d.life)),d.size*(d.puff?Math.sin(Math.min(1,d.life*1.15)*2.2):Math.max(0,d.life))],i*4)});
  dotGeo.attributes.position.needsUpdate=dotGeo.attributes.tint.needsUpdate=true}
const floats=[];
function floatText(p,text,cls){const el=document.createElement('div');el.className='float '+cls;el.textContent=text;$('labels').append(el);floats.push({p:p.clone(),t:0,el})}

let touched=0;
// ---------- камера: перспектива с наклоном, вблизи ниже к земле, издали выше
const TAN=Math.tan(16*Math.PI/180),LENS=TAN/Math.tan(10*Math.PI/180),MIN=4.2,START={x:-1.05,z:3.05},cam={...START,d:9.7,yaw:YAW},goal={...cam};let W=1,H=1,shake=0;
const overview=()=>Math.max(23.5,18.8/(2*TAN*Math.max(.62,W/H))),near0=()=>Math.max(9.7,5.6/(2*TAN*W/H));
const maxDist=()=>overview()*1.12;
function look(o){Object.assign(goal,o);goal.d=clamp(goal.d,MIN,maxDist());goal.x=clamp(goal.x,-9,9);goal.z=clamp(goal.z,-5,5.5)}
function setCamera(){
  const far=clamp((cam.d-MIN)/(24-MIN),0,1),pitch=lerp(44,60,far**.62)*Math.PI/180,D=cam.d*LENS;
  camera.position.set(cam.x+D*Math.cos(pitch)*Math.sin(cam.yaw),D*Math.sin(pitch),cam.z+D*Math.cos(pitch)*Math.cos(cam.yaw));
  camera.lookAt(cam.x,0,cam.z);if(shake>.001){const q=shake*shake*.35;camera.position.x+=Math.sin(time.value*71)*q;camera.position.y+=Math.sin(time.value*93+1)*q;camera.position.z+=Math.sin(time.value*83+2)*q}camera.updateMatrixWorld();near.value=D-cam.d*.42;scene.fog.near=D+cam.d*.30;scene.fog.far=D+cam.d*1.15+6;scene.userData.far.value.set(scene.fog.near,scene.fog.far)}
const ray=new THREE.Raycaster(),mouse=new THREE.Vector2(),tmp=new THREE.Vector3();
function ground(x,y){const b=cv.getBoundingClientRect();ray.setFromCamera(mouse.set((x-b.left)/W*2-1,1-(y-b.top)/H*2),camera);const {origin:o,direction:d}=ray.ray;if(d.y>-.05)return null;return tmp.copy(o).addScaledVector(d,-o.y/d.y).clone()}
function tileAt(x,y){const g=ground(x,y);if(!g)return -1;let best=-1,m=.93;P.forEach((p,i)=>{const d=p.distanceTo(g);if(d<m){m=d;best=i}});return best}
function zoomAt(k,x,y){
  const b=cv.getBoundingClientRect(),g=ground(x??b.left+W/2,y??b.top+H/2),d=clamp(goal.d*k,MIN,maxDist()),f=1-d/goal.d;
  look({d,x:g?lerp(goal.x,g.x,f):goal.x,z:g?lerp(goal.z,g.z,f):goal.z})}

// ---------- партия
let state,queue,batchAt,supplyAt,botAt,clock,selected,hover,over,marches=[];
function route(from,to){
  const side=state.cells[from].side,prev={[from]:from},q=[from];
  for(const a of q){if(a===to)break;for(const n of NEIGHBORS[a])if(!(n in prev)&&(n===to||state.cells[n].side===side)){prev[n]=a;q.push(n)}}
  if(!(to in prev))return null;const path=[to];while(path[0]!==from)path.unshift(prev[path[0]]);return path}
function restart(){
  state=newGame();queue=[];batchAt=0;supplyAt=6;botAt=3.5;clock=0;selected=SHOW?-1:17;hover=-1;over=false;setHero(0,SHOW?-1:17);setHero(1,SHOW?-1:21);if(SHOW){state.cells[17].units=14;state.cells[21].units=13};
  for(const m of marches)scene.remove(m.group);marches=[];edgeKey='';view.forEach(v=>{v.wait=0;v.side=v.units=-1;paintTile(v)});say();score()}
function order(side,from,to){
  try{const o={...validateOrder(state,side,{kind:'march',from,to,amount:'all'}),side,owner:state.cells[to].side};
    if(queue.some(q=>q.from===from))return;queue.push(o);if(queue.length===1)batchAt=clock+.2;return true}
  catch(e){if(!(e instanceof RuleError))throw e;if(side===0){say(e.message,1);sfx('no')}}}
function resolve(){
  const ready=queue.flatMap(q=>{try{return[{...validateOrder(state,q.side,{kind:'march',from:q.from,to:q.to,targetSide:q.owner}),side:q.side}]}catch(e){if(!(e instanceof RuleError))throw e;return[]}});queue=[];
  if(!ready.length)return;const before=state,paths=ready.map(o=>route(o.from,o.to)),done=resolveBatch(state,ready);state=done.state;
  done.moves.forEach((m,i)=>{
    const group=knight(m.side);if(heroes[m.side].at===m.from)setHero(m.side,-1);
    const path=(paths[i]||[m.from,m.to]).map(k=>P[k]),fight=m.result!=='transfer';view[m.to].wait++;
    marches.push({...m,group,path,fight,t:0,len:(path.length-1)*(path.length>4?.34:.48),foe:before.cells[m.to].units});paintTile(view[m.from])});
  score();sfx('go')}
function arrive(m){
  scene.remove(m.group);const v=view[m.to];v.wait--;if(!marches.some(o=>o!==m&&!o.done&&o.side===m.side))setHero(m.side,m.fight&&m.result!=='capture'?m.from:m.to);
  if(m.fight){const kill=Math.min(m.amount,m.foe);floatText(P[m.to],'−'+kill,'loss');burst(P[m.to],40,m.side?[1,.35,.1]:[.2,.9,.8],1.8);if(m.result==='capture'){sfx('win');explode(P[m.to],1);ignite(P[m.to].x+.45,P[m.to].z-.35,5)}else explode(P[m.to],.6)}
  if(!v.wait)paintTile(v);
  if(state.winner!==null&&!over){over=true;setTimeout(()=>{$('end-title').textContent=state.winner===0?'Победа':state.winner===1?'Поражение':'Ничья';
    $('end-text').textContent=state.winner===0?'Янтарная столица захвачена.':state.winner===1?'Бот захватил твою столицу.':'Обе столицы пали одновременно.';$('end').showModal()},900)}}
function score(){const n=state.cells.filter(c=>!c.side).length;$('own').textContent='Ты '+n;$('foe-n').textContent='Бот '+(36-n)}
let sayTimer=0;
const word=n=>n%10===1&&n%100!==11?'боец':n%10>1&&n%10<5&&(n%100<12||n%100>14)?'бойца':'бойцов';
function say(text,warn){
  $('hint').classList.remove('off');
  clearTimeout(sayTimer);$('hint').classList.toggle('warn',!!warn);
  if(text){$('hint').textContent=text;sayTimer=setTimeout(say,2200);return}
  const i=hover>=0?hover:selected,c=state.cells[i];
  $('hint').textContent=c?`${{castle:'Столица',barracks:'Казарма',field:'Поле'}[view[i].b]||'Сота'} ${c.side?'бота':'под твоим флагом'}, ${c.units} ${word(c.units)}`:(clock>7||SHOW?'':'Выбери отряд, затем цель')}
function pick(i){
  if(over||SHOW)return;
  if(i<0||i===selected){selected=-1;say();return}
  if(selected>=0&&state.cells[selected].side===0){
    if(targetInRange(state.cells,0,selected,i)){if(order(0,selected,i)){sfx('tap');selected=-1;say()}return}
    if(state.cells[i].side){say('Атаковать можно только соседнюю соту.',1);sfx('no');return}}
  if(state.cells[i].side)say('Сначала выбери свою соту.',1);
  else if(state.cells[i].units<2)say('Здесь один боец, он держит соту.',1);
  else{selected=i;setHero(0,i);sfx('tap');say()}}

// ---------- линия маршрута
const trail=new THREE.Mesh(new THREE.BufferGeometry(),flat({color:new THREE.Color(.9,.55,.18),side:THREE.DoubleSide}));trail.renderOrder=2;trail.frustumCulled=false;scene.add(trail);let trailKey='';
function drawTrail(){
  const ok=selected>=0&&hover>=0&&hover!==selected&&targetInRange(state.cells,0,selected,hover),path=ok&&route(selected,hover),key=path?path.join():'';
  if(key===trailKey)return;trailKey=key;const p=[];
  if(path)for(let i=0;i<path.length-1;i++){const a=P[path[i]],b=P[path[i+1]],d=b.clone().sub(a).normalize(),n=[-d.z*.022,d.x*.022];
    for(let k=0;k<4;k++){const u=a.clone().lerp(b,(k+.12)/4),w=a.clone().lerp(b,(k+.62)/4);p.push(u.x-n[0],.05,u.z-n[1],u.x+n[0],.05,u.z+n[1],w.x+n[0],.05,w.z+n[1],u.x-n[0],.05,u.z-n[1],w.x+n[0],.05,w.z+n[1],w.x-n[0],.05,w.z-n[1])}}
  trail.geometry.dispose();trail.geometry=new THREE.BufferGeometry();trail.geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3))}

// ---------- звук
let audio=null,soundOn=false;
function sfx(kind){
  if(!soundOn)return;const a=audio??=new AudioContext(),t=a.currentTime,[f,g,d,type]={tap:[520,680,.08,'triangle'],go:[150,90,.16,'square'],no:[190,130,.14,'sawtooth'],hit:[120,38,.30,'sawtooth'],win:[392,784,.35,'triangle'],feed:[660,880,.12,'sine']}[kind];
  const o=a.createOscillator(),v=a.createGain();o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(g,t+d);v.gain.setValueAtTime(.07,t);v.gain.exponentialRampToValueAtTime(.0005,t+d);o.connect(v).connect(a.destination);o.start(t);o.stop(t+d)}

// ---------- управление
const fingers=new Map(),keys=new Set();let moved=0,pinch=null;
for(const e of['pointerdown','wheel','keydown'])addEventListener(e,()=>{touched=9},{capture:true,passive:true});
cv.addEventListener('contextmenu',e=>e.preventDefault());
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,b:e.button});if(fingers.size===1)moved=0;pinch=null});
cv.addEventListener('pointermove',e=>{
  const f=fingers.get(e.pointerId);
  if(!f){const i=tileAt(e.clientX,e.clientY);if(i!==hover){hover=SHOW?-1:i;cv.style.cursor=i<0?'grab':'pointer';if(!$('hint').classList.contains('warn'))say()}return}
  const dx=e.clientX-f.x,dy=e.clientY-f.y;moved+=Math.hypot(dx,dy);
  if(fingers.size===2){
    f.x=e.clientX;f.y=e.clientY;const [a,b]=[...fingers.values()],now={d:Math.hypot(a.x-b.x,a.y-b.y),a:Math.atan2(b.y-a.y,b.x-a.x)};
    if(pinch){zoomAt(pinch.d/now.d,(a.x+b.x)/2,(a.y+b.y)/2);let t=now.a-pinch.a;if(Math.abs(t)<1)look({yaw:goal.yaw+t})}pinch=now;return}
  if(moved<7)return;cv.style.cursor='grabbing';
  if(f.b===2)look({yaw:goal.yaw-dx*.006});
  else{const a=ground(f.x,f.y),b=ground(e.clientX,e.clientY);if(a&&b){look({x:goal.x+a.x-b.x,z:goal.z+a.z-b.z});cam.x=goal.x;cam.z=goal.z;setCamera()}}
  f.x=e.clientX;f.y=e.clientY});
const lift=e=>{const f=fingers.get(e.pointerId);if(!f)return;const solo=fingers.size===1;fingers.delete(e.pointerId);pinch=null;cv.style.cursor='';
  if(e.type==='pointerup'&&solo&&moved<7){const i=tileAt(e.clientX,e.clientY);if(e.pointerType!=='mouse')hover=-1;if(f.b===2&&selected<0)return;pick(i)}if(!solo)moved=99};
cv.addEventListener('pointerup',lift);cv.addEventListener('pointercancel',lift);cv.addEventListener('pointerleave',()=>{hover=-1});
cv.addEventListener('wheel',e=>{e.preventDefault();zoomAt(Math.exp(clamp(e.deltaY*(e.deltaMode?30:1),-160,160)*.0016),e.clientX,e.clientY)},{passive:false});
addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]'))return;
  if(e.target.closest?.('button')&&(e.code==='Space'||e.code==='Enter'))return;
  keys.add(e.code);if(/^(Arrow|Space)/.test(e.code))e.preventDefault();
  if(e.code==='Space')home();if(e.code==='Escape'){selected=-1;say()}if(e.code==='KeyM')whole()});
addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
const go=i=>look({x:P[i].x,z:P[i].z,d:Math.min(goal.d,near0())}),home=()=>go(8),whole=()=>look(goal.d>overview()*.93?{...START,d:near0()}:{x:0,z:0,d:overview(),yaw:YAW});
function steer(dt){
  const k=(...c)=>c.some(q=>keys.has(q))?1:0,x=k('KeyD','ArrowRight')-k('KeyA','ArrowLeft'),y=k('KeyS','ArrowDown')-k('KeyW','ArrowUp'),v=goal.d*.75*dt,c=Math.cos(goal.yaw),s=Math.sin(goal.yaw);
  if(x||y)look({x:goal.x+(x*c+y*s)*v,z:goal.z+(y*c-x*s)*v});
  const r=k('KeyE')-k('KeyQ');if(r)look({yaw:goal.yaw+r*1.6*dt});
  const z=k('Minus','NumpadSubtract')-k('Equal','NumpadAdd');if(z)look({d:goal.d*Math.exp(z*1.6*dt)})}
let playing=true,speed=1,lookAt=0;const own=f=>TERRAIN.flatMap((_,i)=>state.cells[i].side===0&&f(i)?[i]:[]),choose=i=>{if(SHOW)return go(i);selected=i;setHero(0,i);go(i);sfx('tap');say()};
$('b-wheat').onclick=()=>{const l=own(i=>view[i].b==='barracks');if(l.length)choose(l[lookAt++%l.length])};
$('b-helm').onclick=()=>{const l=own(i=>state.cells[i].units>1).sort((a,b)=>state.cells[b].units-state.cells[a].units);if(l.length)choose(l[0])};
$('b-swords').onclick=()=>{ // лучшая атака выбранного отряда, иначе самая выгодная на карте
  let best=null;for(const a of selected>=0?[selected]:own(()=>true))for(const n of NEIGHBORS[a])if(state.cells[a].side===0&&state.cells[n].side===1){const k=state.cells[a].units-1-state.cells[n].units;if(k>0&&(!best||k>best.k))best={a,n,k}}
  if(SHOW)return go(17);if(best){go(best.n);order(0,best.a,best.n);selected=-1}else{say('Рядом нет слабой вражеской соты. Собери отряд крупнее.',1);sfx('no')}};
$('b-flag').onclick=home;
$('play').onclick=()=>{playing=!playing;$('play').title=$('play').ariaLabel=playing?'Пауза':'Продолжить';$('play').dataset.on=playing?'':'1';if(!playing)$('hint').textContent='Пауза';else say()};
$('fast').onclick=()=>{speed=speed===1?2:1;$('fast').setAttribute('aria-pressed',speed===2)};
$('turn').onclick=()=>look({yaw:goal.yaw+Math.PI/3});$('whole').onclick=whole;$('again').onclick=()=>$('pause').showModal();$('gear').onclick=()=>$('guide').showModal();
$('sound').onclick=()=>{soundOn=!soundOn;$('sound').textContent=soundOn?'Выключить звук':'Включить звук';sfx('tap')};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
for(const b of document.querySelectorAll('[data-new]'))b.onclick=()=>{b.closest('dialog').close();restart()};

// ---------- кадр
const target=new THREE.WebGLRenderTarget(2,2,{type:THREE.HalfFloatType,samples:touch?2:4}),composer=new THREE.EffectComposer(renderer,target);
composer.addPass(new THREE.RenderPass(scene,camera));composer.addPass(new THREE.UnrealBloomPass(new THREE.Vector2(256,256),.30,.6,.80));composer.addPass(new THREE.OutputPass());
let scale=Math.min(devicePixelRatio||1,touch?1.5:2);
function size(){W=stage.clientWidth;H=stage.clientHeight;renderer.setPixelRatio(scale);renderer.setSize(W,H);composer.setPixelRatio(scale);composer.setSize(W,H);camera.aspect=W/H;camera.updateProjectionMatrix();smokeMat.uniforms.px.value=H*scale/(2*Math.tan(Math.PI/18));dotMat.uniforms.px.value=H*scale*LENS*.34;look({})}
function project(p,y=0){tmp.set(p.x,p.y+y,p.z).project(camera);return[(tmp.x+1)/2*W,(1-tmp.y)/2*H]}
function animate(dt){
  for(const m of marches){
    m.t+=dt;const n=m.path.length-1,stop=m.fight?n-.55:n,u=Math.min(m.t/m.len*n,stop),i=Math.min(n-1,Math.floor(u)),a=m.path[i],b=m.path[i+1];
    m.group.position.lerpVectors(a,b,u-i);m.group.rotation.y=Math.atan2(b.x-a.x,b.z-a.z);const go=u<stop;m.group.position.y=.02+(go?Math.abs(Math.sin(m.t*11))*.06:0);pose(m.group,go?'walk':'fight',m.t,dt);
    if(!go&&m.fight){
      if(!m.hit){m.hit=m.t;sfx('hit');if(m.side||m.result==='repelled'||m.clash)floatText(m.group.position,'−'+Math.min(m.amount,m.clash??m.foe),'loss');else floatText(m.group.position,'−'+Math.min(m.amount,m.foe),'loss')}
      if(Math.random()<dt*16){tmp.lerpVectors(a,b,.62);burst(tmp,9,[1,.55,.16]);flash.position.copy(tmp).y=.9;flash.intensity=22;if(Math.random()<.35)puff(tmp.x,.3,tmp.z,.25,.8,1.4,[.10,.09,.085],.35)}
      if(m.t-m.hit>.75)m.done=true
    }else if(!go)m.done=true}
  for(const m of marches.filter(m=>m.done))arrive(m);marches=marches.filter(m=>!m.done);
  flash.intensity*=Math.exp(-dt*7);
  drawEdges();
  view.forEach(v=>{
    const sel=v.i===selected,reach=selected>=0&&!sel&&targetInRange(state.cells,0,selected,v.i),foe=v.side===1,f=v.fill.material,hot=v.i===hover;
    f.color.setRGB(...(foe?[1,.25,.04]:sel?[1,.62,.2]:[.08,.55,.6]));f.opacity=reach&&foe?.05+.04*Math.sin(time.value*4):hot?.10:0;v.fill.visible=f.opacity>0;
    v.bump=Math.max(0,(v.bump||0)-dt*3);const far=clamp((cam.d-9)/14,0,1),h=lerp(.70,1.18,far)*(1+v.bump*.35),hero=heroes.some(q=>q.at===v.i&&q.m.visible),off=v.b||hero,x=lerp(off?.20:0,0,far),y=lerp(off?-.56:0,off?-.42:0,far);
    v.num.scale.set(h*1.5,1,h);v.num.position.copy(local(P[v.i],cam.yaw,x,y,.012));v.num.rotation.y=cam.yaw;v.num.material.depthTest=!(v.b&&(v.b==='castle'||far>.25))});
  for(const h of heroes){h.pop=Math.min(1,h.pop+dt*5);h.m.scale.setScalar(1.12*(.6+.4*h.pop));if(h.m.visible)pose(h.m,'idle',time.value+h.m.id,dt)}
  battle(dt)}
function labels(dt){
  $('labels').style.fontSize=clamp(H/(2*TAN*cam.d)*.34,26,70)+'px';
  for(const f of floats){f.t+=dt;const [x,y]=project(f.p,1.25+f.t*.8);f.el.style.transform=`translate(${x}px,${y}px) translate(-50%,-50%)`;f.el.style.opacity=clamp((1.6-f.t)*2.5,0,1);if(f.t>1.6){f.el.remove();f.dead=1}}
  for(let i=floats.length;i--;)if(floats[i].dead)floats.splice(i,1)}
let last=0,slow=0,frames=0;
function tick(dt){
  const modal=!!document.querySelector('dialog[open]'),paused=modal||!playing,real=dt;time.value+=still?0:dt;if(!paused)dt*=speed;
  if(!paused&&!over){
    clock+=dt;if(queue.length&&clock>=batchAt)resolve();
    if(clock>=botAt&&!SHOW&&!over&&state.winner===null){botAt=clock+2.4;const m=chooseBotMove(state,1,false);if(m)order(1,m.from,m.to)}
    if(clock>=supplyAt&&state.winner===null){supplyAt+=6;state={...state,cells:state.cells.map(c=>({...c})),pulse:state.pulse+1};
      for(const i of supply(state)){if(!view[i].wait)paintTile(view[i]);floatText(P[i],'+1','plus')}sfx('feed')}
    const left=clamp(supplyAt-clock,0,6);$('sec').textContent='0:0'+Math.ceil(left)}
  if(!modal)steer(real);if(SHOW&&!modal)drift(real);animate(paused?0:dt);drawTrail();stepDots(paused?0:dt);stepSmoke(paused?0:dt);dt=real;
  const k=still?1:1-Math.exp(-dt*9);for(const p of['x','z','d','yaw'])cam[p]=lerp(cam[p],goal[p],k);setCamera();labels(dt)}
function frame(ms){
  requestAnimationFrame(frame);const raw=(ms-last)/1000;last=ms;if(raw>1)return;const dt=Math.min(raw,.05);tick(dt);composer.render();
  // на слабой видеокарте уменьшаем чёткость, а не частоту кадров
  if(++frames>20){slow=raw>.03?slow+1:Math.max(0,slow-1);if(slow>40&&scale>.8){scale=Math.max(.75,scale*.78);slow=0;size()}}}
new ResizeObserver(()=>{if(stage.clientWidth)size()}).observe(stage);size();look({d:near0()});restart();if(SHOW)drift(1);Object.assign(cam,goal);setCamera();requestAnimationFrame(frame);
