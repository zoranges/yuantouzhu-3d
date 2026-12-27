import * as T from 'three'
import {Batch, V, tau, random, tint, mix} from './geometry.js'

const slate=0x3d4143, ridge=0x626364, ink=0x353335, lime=0xe4dece
const amber=0xc88a37, wood=0x492d25, ochre=0xce9c4b, granite=0xb1a699
const R=random(1209)
const tone=(c,v=.23)=>tint(c,1+v*(R()-.5))

// Hand-lettered plaques and traditional right-to-left inscriptions.
function board(group,label,x,y,z,w,h,angle=0,fg='#f1d28e',bg='#302523',vertical=false,frame=true) {
  if(typeof document==='undefined')return
  const cv=document.createElement('canvas')
  cv.width=vertical?152:768;cv.height=vertical?896:192
  const ctx=cv.getContext('2d'),W=cv.width,H=cv.height
  ctx.fillStyle=bg;ctx.fillRect(0,0,W,H)
  ctx.fillStyle=ctx.strokeStyle=fg
  if(frame){
    ctx.lineWidth=3;ctx.strokeRect(6,6,W-12,H-12)
    ctx.lineWidth=1;ctx.strokeRect(12,12,W-24,H-24)
  }
  ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.font='bold '+(vertical?Math.min(118,Math.floor(800/label.length)):129)+'px KaiTi,STKaiti,serif'
  if(vertical) Array.from(label).forEach((c,i)=>ctx.fillText(c,W/2,34+(H-64)*(i+.5)/label.length))
  else ctx.fillText(Array.from(label).reverse().join(''),W/2,H*.525,W*.926)
  const map=new T.CanvasTexture(cv)
  map.colorSpace=T.SRGBColorSpace; map.anisotropy=4
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshLambertMaterial({map}))
  mesh.position.set(x,y,z);mesh.rotation.y=angle
  mesh.receiveShadow=true; group.add(mesh)
}

// Irregular fieldstone arches. Each mortar joint follows the neighbouring polygon
// and is clipped against both the deck line and the circular opening.
export function rubble(b,half,w,vault,deck) {
  const rng=random(8432)
  const seeds=[]
  for(let j=-2;j<=15;j++)for(let i=-23;i<=23;i++)
    seeds.push([(i+(j%2)*.37+rng()*.72)*.48,(j+rng()*.74)*.315])
  const cut=(poly,f)=>{
    const result=[]
    for(let i=0;i<poly.length;i++){
      const a=poly[i],q=poly[(i+1)%poly.length]
      const fa=f(...a),fq=f(...q)
      if(fa>=0)result.push(a)
      if((fa<0)!==(fq<0))result.push([mix(a[0],q[0],fa/(fa-fq)),mix(a[1],q[1],fa/(fa-fq))])
    }
    return result
  }
  for(const [x,y] of seeds){
    if(Math.abs(x)>half+.4 || y>deck(x)+.39 || y<vault(x)-.46 || y<-.43)continue
    let poly=[[x-.65,y-.51],[x+.65,y-.51],[x+.65,y+.51],[x-.65,y+.51]]
    for(const [u,v] of seeds){
      const dx=u-x,dy=v-y
      if(Math.abs(dx)>.95||Math.abs(dy)>.87||(!dx&&!dy))continue
      poly=cut(poly,(px,py)=>(x+dx*.5-px)*dx+(y+dy*.5-py)*dy)
    }
    poly=cut(poly,(px,py)=>deck(px)-py)
    poly=cut(poly,(px,py)=>py-vault(px)-.024)
    poly=cut(poly,px=>half-Math.abs(px))
    if(poly.length<3)continue
    const mx=poly.reduce((s,p)=>s+p[0],0)/poly.length,my=poly.reduce((s,p)=>s+p[1],0)/poly.length
    const color=[0x968978,0xa39682,0xb5a994,0x776f64,0x898074,0x837566,0xb3a699][Math.floor(rng()*7)]
    const c=tint(color,(.8+.43*rng())*Math.min(1.08,.44+Math.max(0,my)*.79))
    const depth=.032+rng()*.042
    for(const side of [-1,1]){
      const at=(p,f,d)=>V(mix(mx,p[0],f),mix(my,p[1],f),side*(w+d))
      const centre=V(mx,my,side*(w+depth+.011))
      for(let j=0;j<poly.length;j++){
        const a=poly[j],q=poly[(j+1)%poly.length]
        const p0=at(a,.864,depth),p1=at(q,.864,depth)
        b.quad(p0,p1,centre,centre,c)
        b.quad(at(a,.964,.002),at(q,.964,.002),p1,p0,c)
      }
    }
  }
}

// Rectangular hipped roofs, with concave sweep, raised corners and rolled end tiles.
function roof(b,x,y,z,w,d,h,run,color=slate,up=.44) {
  const trim=b.trim??b
  const inset=Math.min(d*.49,w*.45)
  const end=(sx,sz,t)=>V(x+sx*mix(w/2,run/2,t),y+h*t*t+up*(1-t)**2,z+sz*mix(d/2,.022,t))
  const edges=[[-1,1,1,1],[1,1,1,-1],[1,-1,-1,-1],[-1,-1,-1,1]]
  const tileCap=color===slate?ridge:color===amber?0xdca75d:0x9e4432
  for(const [sx,sz,ux,uz] of edges){
    const n=Math.ceil((sx===ux?d:w)/.195)
    const P=(t,f)=>{
      const a=end(sx,sz,t),q=end(ux,uz,t),p=a.lerp(q,f)
      p.y-=up*(1-t)**2*(1-Math.pow(Math.abs(f*2-1),4))
      return p
    }
    for(let i=0;i<n;i++){
      const f=i/n,g=(i+1)/n,shade=tone(color,.2)
      for(let j=0;j<5;j++){
        const a=P(j/5,f),q=P(j/5,g),p=P((j+1)/5,f),v=P((j+1)/5,g)
        b.quad(a,q,v,p,shade)
        if(j<2 || i%2===0) trim.beam(a,p,.047,tone(tileCap,.25),5)
      }
      const a=P(0,f),q=P(0,g)
      b.beam(a,q,.128,ink,5)
      trim.beam(a.clone().add(V(0,-.155,0)),q.clone().add(V(0,-.155,0)),.04,wood,4)
      const low=P(0,f);low.y-=.108
      trim.beam(low,low.clone().lerp(P(.39,f),.25),.076,tileCap,8,.7)
      if(i%2===0) trim.beam(low.clone().add(V(0,-.054,0)),P(.25,f).add(V(0,-.26,0)),.066,wood,4)
    }
    for(let i=0;i<5;i++)b.beam(P(i/5,0),P((i+1)/5,0),.114,tileCap,7)
    const e=P(0,0)
    b.beam(e,e.clone().add(V(sx*.154,.193,sz*.18)),.125,tileCap,7,.48)
  }
  if(run>.1){
    b.box(x,y+h,z,run,.213,.31,tileCap)
    for(const s of [-1,1]){
      const X=x+s*run/2
      b.beam(V(X,y+h,z),V(X+s*.19,y+h+.37,z),.154,tileCap,6,.48)
    }
  }else b.post(x,y+h,z,.155,.235,tileCap,8,.52)
  // Shadowed soffit under the eaves.
  b.box(x,y-.133,z,w-.56,.16,d-.56,wood)
  for(const s of [-1,1]) for(let i=-w/2+.62;i<=w/2-.61;i+=.58)
    b.box(x+i,y-.223,z+s*(d/2-.51),.092,.13,Math.min(inset,.73),tone(wood))
}

export function stoneBeacon(mat){
  const b=new Batch(),g=new T.Group()
  // 1982 square Jinshan-stone facing, 13.1 m high including the double tiled roof.
  for(const [y,w,h,c] of [[-.15,4.15,.37,granite],[.22,3.72,.32,0x837569],[.54,3.34,.15,granite],
    [.69,2.94,1.91,0x978777],[2.6,3.16,.36,0x998377],[2.96,3.24,.113,granite]])
    b.box(0,y+h/2,0,w,h,w,c)
  const radius=h=>mix(1.425,1.032,(h-3.06)/6.96)
  const faces=[[-1,1,1,1],[1,1,1,-1],[1,-1,-1,-1],[-1,-1,-1,1]]
  const cap=0xaa7867
  for(const [sx,sz,ux,uz] of faces) {
    const edge=(f,y)=>V(radius(y)*mix(sx,ux,f),y,radius(y)*mix(sz,uz,f))
    for(let j=0;j<9;j++){
      const y=3.06+j*.77
      b.quad(edge(0,y),edge(1,y),edge(1,y+.77),edge(0,y+.77),tone(0xd1c3ae,.105))
    }
    b.beam(edge(0,3.06),edge(0,10.04),.038,0xb6998a,6)
    if(sx!==ux)for(const h of [4.28,6.57,8.83]){
      const s=sz
      b.box(0,h,radius(h)*s,.29,.43,.079,0xb49886)
      b.box(0,h+.025,(radius(h)+.042)*s,.183,.314,.066,0x413436)
    }
  }
  for(const [h,w,d,c] of [[9.97,2.22,.1,0x593e3d],[10.07,2.32,.24,cap],[10.31,2.45,.1,wood],[10.41,2.43,.15,0x87624f],[10.56,2.5,.11,0xc3ac96],[11.47,2.29,.13,lime]])b.box(0,h+d/2,0,w,d,w,c)
  b.box(0,11.08,0,1.65,.9,1.65,0x474a46)
  for(const s of [-1,1])for(const t of [-1,1]){
    b.box(s*.954,11.106,t*.954,.215,.943,.215,lime)
    b.box(s*.954,11.48,t*.954,.33,.19,.33,granite)
    b.box(s*.954,11.59,t*.954,.49,.13,.49,lime)
    for(let j=-1;j<=1;j++){
      b.box(j*.44,11.08,.846*t,.041,.84,.044,0xc9b699)
      b.box(s*.845,11.08,j*.44,.044,.84,.045,0xc9b699)
    }
  }
  roof(b,0,11.79,0,3.23,3.23,.46,.01,0x943023,.27)
  b.box(0,12.098,0,1.76,.487,1.76,0x684237)
  roof(b,0,12.423,0,2.59,2.59,.439,0,0x9c3325,.24)
  b.post(0,12.83,0,.058,.27,0x483b30,6,.45)
  for(const s of [-1,1]){
    b.box(0,3.671,1.412*s,1.73,.726,.085,0x735f54)
    board(g,'鼋头渚灯塔铭',0,3.671,1.46*s,1.66,.66,s===1?0:Math.PI,'#bdb29c','#4a403a')
  }
  g.add(b.build(mat));g.rotation.y=.268
  return g
}

// A gate at each end of the causeway. The square arch faces the old boat landing.
function gate(b,g,solid) {
  const blue=0x477777,black=0x383936
  for(const s of [-1,1]){
    for(const u of [1.64,3.12]){
      const x=s*u,h=u<2?4.23:3.52
      b.box(x,.69,0,.425,1.42,.43,black)
      b.post(x,1.39,0,.197,h-1.38,0xc12d21,12)
      b.box(x,h-.16,0,.51,.19,.66,wood)
      for(const t of [-1,1]){
        b.box(x,.265,t*.48,.294,.54,.62,black)
        b.box(x,.695,t*.349,.293,.79,.365,black,0,0,t*.44)
      }
      solid(x,0,.49)
    }
    const X=s*2.4
    b.box(X,2.96,0,1.5,.227,.245,blue)
    b.box(X,3.62,0,1.5,.176,.32,blue)
    for(let j=-2;j<=2;j++)for(const k of [-1,1])
      b.box(X+j*.185,3.296,0,.046,.475,.115,lime,0,k*.67)
    roof(b,X,3.91,0,2.43,2.19,.474,1.81,amber,.28)
  }
  b.box(0,3.67,0,3.04,1.089,.218,blue)
  b.box(0,4.273,0,3.51,.21,.35,wood)
  roof(b,0,4.646,0,4.39,2.72,.677,3.66,amber,.265)
  board(g,'具区胜境',0,3.715,.123,2.89,.62)
  board(g,'横云山庄',0,3.715,-.123,2.89,.62,Math.PI)
}
function entrance(b,g,solid) {
  const gray=0x686668
  for(const s of [-1,1]){
    const x=s*3.568
    b.box(x,1.325,0,3.286,2.67,.32,lime)
    b.box(x,.348,0,3.31,.701,.48,0x535359)
    b.box(x,.722,0,3.35,.122,.53,gray)
    roof(b,x,2.91,0,3.61,1.11,.309,3.47,slate,.116)
    b.box(s*1.783,1.51,0,.485,3.08,.46,gray)
    b.box(s*1.783,.45,0,.566,.91,.56,ink)
    for(let i=0;i<14;i++)
      b.box(s*1.783,.945+i*.144,0,.5,.128,.489,tone(0x837f80))
    b.box(s*1.352,1.541,0,.459,3.082,.398,lime)
    b.box(s*1.148,.857,0,.168,1.75,.443,gray)
    solid(s*3.13,0,4.13,.524)
  }
  const radius=1.164
  for(let j=0;j<31;j++){
    const a=j*Math.PI/31,u=a+Math.PI/31
    const p=(t,r,z)=>V(Math.cos(t)*r,1.67+Math.sin(t)*r,z)
    for(const s of [-1,1]){
      const z=s*.222
      b.quad(p(a,radius,z),p(u,radius,z),V(radius*Math.cos(u),3.105,z),V(radius*Math.cos(a),3.105,z),lime)
      b.quad(p(a,1.068,z*1.05),p(u-.002,1.068,z*1.05),p(u-.002,1.25,z*1.05),p(a,1.25,z*1.05),tone(gray))
    }
    b.quad(p(a,1.068,.233),p(a,1.068,-.233),p(u,1.068,-.233),p(u,1.068,.233),gray)
  }
  b.box(0,3.49,0,3.86,.835,.39,wood)
  for(const s of [-1,1]) {
    b.box(s*1.405,3.461,0,.57,.557,.428,lime)
    b.box(s*1.79,3.48,0,.158,.9,.529,wood)
    for(let j=0;j<4;j++)b.box(s*1.66,3.91+j*.072,0,.46+j*.17,.117,.44+j*.25,wood)
  }
  roof(b,0,4.39,0,4.66,2.04,.704,4.13)
  board(g,'太湖佳绝处',0,3.494,.236,2.3,.634,0,'#28241e','#c1b4a1')
  board(g,'太湖佳绝处',0,3.494,-.236,2.3,.634,Math.PI,'#28241e','#c1b4a1')
}

function hall(b,g,solid,label,width,depth) {
  const song=label==='诵芬堂',tea=label==='绛雪轩',columns=song?5:3
  const hw=width/2,hd=depth/2, span=(width-1.06)/columns
  const wall=song?ochre:lime,base=song?.55:.17,H=3.51+base
  b.box(0,base*.5-1.29,0,width,base+2.57,depth,0x938877)
  b.box(0,base-.074,0,width+.13,.197,depth+.14,granite)
  b.box(0,base+1.606,0,width-1.16,3.154,depth-2.08,wall)
  b.box(0,H-.33,0,width-.44,.293,depth-.43,wood)
  solid(0,0,width-.47,depth-.4)
  for(const s of [-1,1]){
    // Return the timber framing and stone plinth around the gable ends.
    const outer=s*(hw-.535)
    b.box(outer,base+.195,0,.186,.389,depth-1.97,granite)
    b.box(outer,base+.405,0,.235,.077,depth-1.89,lime)
    b.box(outer,H-.512,0,.158,.213,depth-1.85,wood)
    for(const j of [-1,1]) {
      b.box(outer,base+1.52,j*(hd-1.1),.167,3.09,.176,wood)
      b.post(s*(hw-.45),base,j*(hd-1.91),.12,H-base-.36,wood,9)
      b.post(s*(hw-.45),base,j*(hd-1.91),.17,.355,granite,9)
    }
    // Stone facing below the waterside gallery.
    for(let j=0;j<3;j++) {
      const y=base-.38-j*.377
      b.box(s*hw,y,0,.026,.019,depth,0x645e53)
      for(let k=-hd+(j%2)*.62;k<hd;k+=1.24)
        b.box(s*hw,y+.185,k,.024,.353,.02,0x665e52)
    }
    for(let i=0;i<=columns;i++){
      const x=-hw+.53+i*span,z=s*(hd-.26)
      b.post(x,base,z,.143,H-base-.22,wood,10)
      b.post(x,base,z,.2,.289,granite,10)
      for(let k=0;k<3;k++)
        b.box(x,H-.56+k*.142,z,.448+k*.259,.144,.316+k*.169,tone(wood))
      if(i===columns)continue
      const f=x+span*.5,az=s*(hd-1.017)
      const door=i===(columns-1)/2,w=span-.626
      b.box(f,base+1.519,az,w,door?2.89:1.918,.125,ink)
      b.box(f,base+1.62,az+s*.071,w-.222,door?2.43:1.565,.056,0x28383a)
      for(let j=0;j<13;j++)
        b.box(f+w*.45*(j/6-1),base+1.59,az+s*.111,j%3?.024:.069,door?2.606:1.76,.043,tone(wood))
      for(let k=0;k<5;k++){
        const y=base+1.59+(door?.591:.373)*(k-2)
        b.box(f,y,az+s*.115,w-.165,.059,.041,wood)
      }
      if(!door){
        b.box(f,base+.526,s*(hd-.212),span,.144,.208,wood)
        for(let j=0;j<14;j++)b.box(x+j*span/14,base+.284,s*(hd-.228),.063,.402,.066,ink)
      }
    }
    b.box(0,H-.413,s*(hd-.22),width-.45,.232,.284,wood)
  }
  roof(b,0,H,0,width+1.001,depth+.96,song?1.879:1.342,width-depth*.61)
  if(song||tea)roof(b,0,H-.13,hd-.35,width*.545,2.64,.621,width*.489)
  if(label==='涵万轩'){
    b.box(0,H+.67,0,width*.563,.875,depth*.577,wall)
    roof(b,0,H+1.223,0,width*.66,depth*.75,.967,width*.449)
  }
  board(g,label,0,H-.56,hd+.049,2.45,.607,0,tea?'#242321':'#ffe7aa',tea?'#d3ad72':'#392820')
  if(song) {
    for(const s of [-1,1])
      board(g,s===1?'湖阔鱼龙跃':'山阴草木香',s*span*.5,1.85,hd+.023,.371,2.48,0,'#292722','#ebdfba',true)
    for(let j=0;j<7;j++)b.box(0,base-.091-j*.194,hd+.158+j*.31,3.46,.212,.334,granite)
  }
  if(tea) {
    board(g,'长春花漪',0,H-.56,-hd-.07,2.51,.635,Math.PI,'#191b1c','#e2d9bf')
    for(const s of [-1,1]) {
      const x=s*4.17,z=hd+.63
      b.box(x,.331,z,2.53,.658,.62,wood)
      for(let j=0;j<4;j++)b.box(x,.091+j*.163,z,2.57,.139,.69,tone(0x58382a))
      for(let j=0;j<13;j++){
        const u=x-1.1+j*.182
        b.rock(u,.73+R()*.14,z,.281,.139+R()*.36,.249,tone(0x657232,.76),R()*tau)
      }
      solid(x,z,2.55,.7)
    }
  }
}

function lotusPavilion(b,g,solid) {
  const blue=0x304b47
  b.post(0,-2.6,0,3.977,2.22,0x92846d,12,.96)
  b.box(0,-.186,0,5.32,.49,5.32,lime)
  for(const x of [-2.188,2.188]) for(const z of [-2.188,2.188]){
    b.post(x,0,z,.152,3.34,blue,10)
    b.post(x,0,z,.185,.175,granite,10)
    b.box(x,3.25,z,.485,.23,.49,wood)
    solid(x,z,.2)
  }
  for(const s of [-1,1]){
    for(const a of [0,1]){
      const beam=(y,w,h,t,offset,c)=>b.box(a?s*offset:0,y,a?0:s*offset,a?t:w,h,a?w:t,c)
      beam(3.08,4.59,.28,.221,2.191,blue)
      beam(2.866,4.39,.137,.161,2.191,0x658271)
      beam(.472,4.3,.101,.455,2.21,wood)
      beam(.252,4.3,.364,.169,2.21,lime)
      for(let j=-9;j<=9;j++)for(const h of [.179,.324])
        b.box(a?s*2.303:j*.203,h,a?j*.203:s*2.303,a?.05:.133,.064,a?.133:.05,blue)
    }
  }
  roof(b,0,3.59,0,6.39,6.39,1.015,0,slate,.524)
  b.box(0,4.4,0,3.09,1.225,3.09,0x533c35)
  b.box(0,4.94,0,3.416,.193,3.416,blue)
  roof(b,0,5.247,0,4.479,4.479,1.049,0,slate,.371)
  board(g,'藕花深处',0,2.941,-2.318,2.11,.547,Math.PI)
}

function scholarStone(b,x,z,y,scale=1) {
  b.box(x,y+.193*scale,z,1.74*scale,.443*scale,1.29*scale,granite)
  b.box(x,y+.41*scale,z,1.94*scale,.108*scale,1.43*scale,slate)
  for(const [a,h,d,w,ht] of [[.05,.86,0,.431,.646],[.14,1.51,0,.343,.588],[-.033,2.044,.034,.432,.554],
    [-.32,1.723,.07,.295,.14],[-.604,2.097,.09,.295,.237],[-.485,2.541,-.1,.405,.263],
    [-.232,2.701,-.12,.56,.342],[.401,2.371,-.24,.289,.152],[.192,1.238,-.15,.307,.174]]){
    b.rock(x+a*scale,y+h*scale,z+d*scale,w*scale,ht*scale,w*.849*scale,tone(0x918f82),R()*tau)
  }
}
function stoneRailing(b,solid,x0,z0,x1,z1,side) {
  const dx=x1-x0,dz=z1-z0,L=Math.hypot(dx,dz),K=Math.ceil(L/2.2)
  const yaw=Math.atan2(-dz,dx)
  for(let i=0;i<K;i++){
    const x=x0+dx*(i+.5)/K-side*dz/L*1.106,z=z0+dz*(i+.5)/K+side*dx/L*1.106
    const w=L/K
    for(const [y,h,d] of [[1.593,.16,.228],[1.813,.188,.118],[2.238,.132,.159]]) b.box(x,y,z,w,h,d,tone(granite,.135),yaw)
    solid(x,z,w,.19,yaw,true)
    for(let t=0;t<=(i===K-1?1:0);t++){
      const X=x+dx*(t-.5)/K,Z=z+dz*(t-.5)/K
      b.box(X,1.972,Z,.215,.962,.214,granite,yaw)
      b.box(X,2.464,Z,.22,.047,.219,lime,yaw)
    }
  }
}

// Positions in the model's projected metre grid. Building outlines correspond to
// OSM 932314505 and 932314506. The gates and small structures are sight estimates.
export function addHeritage(scene,terrain,vector,mat) {
  const obstacles=[]
  function add(x,z,rotation,name,fn,y=1.51) {
    const b=new Batch(),g=new T.Group()
    const co=Math.cos(rotation),si=Math.sin(rotation)
    const solid=(u,v,w,d,rot=0,low=false)=>{
      const p={x:x+u*co+v*si,z:z-u*si+v*co,low}
      obstacles.push(d?{...p,w,d,rot:rotation+rot}:{...p,r:w})
    }
    b.trim=new Batch()
    fn(b,g,solid)
    g.name=name
    g.position.set(x,y,z);g.rotation.y=rotation
    g.add(b.build(mat))
    if(b.trim.pos.length){
      const lod=new T.LOD()
      lod.addLevel(b.trim.build(mat),0)
      lod.addLevel(new T.Group(),74,.12)
      g.add(lod)
    }
    scene.add(g)
  }
  add(25,-51.857,1.958,'太湖佳绝处',entrance)
  add(25.32,-41.04,-.057,'涵万轩',(b,g,s)=>hall(b,g,s,'涵万轩',10.56,5.57))
  add(27.607,40.91,.424,'绛雪轩',(b,g,s)=>hall(b,g,s,'绛雪轩',19.141,9.154))
  add(-45.35,67.04,Math.PI-.085,'诵芬堂',(b,g,s)=>hall(b,g,s,'诵芬堂',18.95,10.11))
  add(-31.941,81.69,-.07,'藕花深处',lotusPavilion)
  add(-5.64,69.80,1.804,'具区胜境',(b,g,s)=>{
    b.box(0,-.271,0,7.421,.49,3.623,granite)
    for(const p of [-3.1,-1.64,1.64,3.1])b.box(p,-1.062,0,.649,2,.921,slate)
    gate(b,g,s)
  })
  add(0,0,0,'清芬屿 · 曲桥',(b,g,s)=>{
    const path=[[-75.62,76.76],[-54.47,73.34],[-36.13,75.88],[-23.13,79.93],[-13.59,74.61]]
    for(let i=1;i<path.length;i++){
      const a=path[i-1],q=path[i]
      for(const side of [-1,1]){
        if(i===2&&side===-1 || i===3&&side===1) continue
        stoneRailing(b,s,...a,...q,side)
      }
    }
    scholarStone(b,-45.611,50.226,-.14,1.163)
    scholarStone(b,13.412,59.114,1.46,1.13)
    s(13.412,59.114,1.124)
    // Sparse spring pads. Mature lotus flowers would only appear in summer.
    for(let j=0;j<74;j++){
      const x=-73+R()*53,z=39+R()*52
      if(terrain.height(x,z)>-.91 || z>71 && z<84)continue
      for(let k=0;k<6;k++){
        const u=x+R()*1.74,v=z+R()*1.251,r=.073+R()*.224
        b.post(u,.009+R()*.024,v,r,.022,tone(0x597345,.741),8)
      }
    }
  },0)
  add(-126.561,94.326,2.69,'鼋头渚刻石',(b,g,s)=>{
    b.box(0,.143,0,1.475,.364,.843,0x786e62)
    b.box(0,1.128,0,1.091,1.892,.364,0x928c7c)
    b.box(0,2.096,0,1.034,.103,.334,granite)
    for (const t of [-1,1])board(g,t===1?'鼋头渚':'鼋渚春涛',0,1.164,.188*t,.619,1.755,t===1?0:Math.PI,'#8d2418','#9b9486',true,false)
    s(0,0,1.514,.883)
  },1.452)
  return {obstacles}
}
