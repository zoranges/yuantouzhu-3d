import * as T from 'three'
import {landmarkTower} from './towerDetail.js'
import {rubble,stoneBeacon} from './heritage.js'
import { Batch,V,tau,random,tint,mix } from './geometry.js'
const stone=0xd2c6ad, rail=0xeee2cc, iron=0x344140, wood=0x862f20, gold=0xe5ac52, tile=0x333d44
const rng=random(683)
function sign(text,w,h,ink,paper) {
  const canvas=document.createElement('canvas')
  canvas.width=512;canvas.height=160
  const ctx=canvas.getContext('2d')
  ctx.fillStyle=paper;ctx.fillRect(0,0,512,160)
  ctx.strokeStyle=ink;ctx.lineWidth=3;ctx.strokeRect(9,9,494,142)
  ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.font='116px KaiTi, serif'
  ctx.fillText(text,256,87,460)
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace
  return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:texture}))
}
export function bridge(mat) {
  const b=new Batch(),group=new T.Group(),rng=random(683)
  const half=9.6,w=1.78,R=3.48
  const deck=x=>1.46+2.73*Math.cos(Math.min(1,Math.abs(x)/half)*Math.PI/2)**1.44
  const vault=x=>Math.abs(x)>=R?-.5:Math.sqrt(1-(x/R)**2)*3.07-.12
  // Dressed blocks have small chamfers, a softened top and vertical end
  // joints, even where the longitudinal rail follows a steep grade.
  function block(cx,cy,cz,l,h,d,color,e=.009,slope=0) {
    const ring=(dy,inset)=>{
      const x=l/2-inset,z=d/2-inset,r=e-inset*.6
      return [[-x,r-z],[-x,z-r],[r-x,z],[x-r,z],[x,z-r],[x,r-z],[x-r,-z],[r-x,-z]]
        .map(([a,c])=>V(cx+a,cy+dy+a*slope,cz+c))
    }
    const low=ring(-h/2,0),rim=ring(h/2-e,0),top=ring(h/2,e)
    const c=tint(color,.87+.21*rng())
    for(let i=0;i<8;i++){
      const j=(i+1)%8
      b.quad(low[i],low[j],rim[j],rim[i],c)
      b.quad(rim[i],rim[j],top[j],top[i],tint(c,1.08))
    }
    for(let i=1;i<7;i+=2){
      b.quad(top[0],top[i],top[i+1],top[i+2],c)
      b.quad(low[0],low[i+2],low[i+1],low[i],tint(c,.69))
    }
  }
  // Solid masonry spandrels and intrados, with separate radial arch stones.
  for(let i=0;i<160;i++){
    const x=half*(i/80-1),u=x+.12
    for(const s of [-1,1]){
      const z=w*s
      b.quad(V(x,vault(x),z),V(u,vault(u),z),V(u,deck(u),z),V(x,deck(x),z),0x797363)
    }
    b.quad(V(x,vault(x),w),V(x,vault(x),-w),V(u,vault(u),-w),V(u,vault(u),w),tint(0x837965,.6+.3*rng()))
    b.quad(V(x,deck(x)-.025,w),V(u,deck(u)-.025,w),V(u,deck(u)-.025,-w),V(x,deck(x)-.025,-w),0x504d43)
  }
  rubble(b,half,w,vault,deck)
  for(const s of [-1,1]){
    for(let i=0;i<33;i++){
      const curve=(angle,depth,z)=>V((R+depth)*Math.cos(angle),-.12+(3.07+depth)*Math.sin(angle),s*z)
      const a=i*Math.PI/33,u=a+Math.PI/33-.002,sz=i===16?.56:.4
      const p=curve(a,0,1.91),p1=curve(u,0,1.91)
      b.quad(p,p1,curve(u,sz,1.91),curve(a,sz,1.91),tint(0xc3bbae,.79+rng()*.22))
      b.quad(p,p1,curve(u,0,1.76),curve(a,0,1.76),0x817764)
      b.beam(curve(a,sz,1.925),curve(u,sz,1.925),.042,0xb3a895)
    }
    const z=s*1.69,light=0xaca89e,cap=0x948e82
    for(let i=0;i<=14;i++){
      const x=half*(i/7-1),y=deck(x)
      block(x,y+.495,z,.162,1.134,.203,light,.012)
      block(x,y+1.068,z,.171,.041,.211,0xa29d92,.011)
      block(x,y+.051,z,.218,.21,.247,cap,.013)
      if(i===14)continue
      const r=x+half/7,h=deck(r),slope=(h-y)/(r-x)
      const at=(dy,thick,d,col,e=.008,gap=.148)=>
        block((x+r)*.5,(y+h)*.5+dy,z,r-x-gap,thick,d,col,e,slope)
      at(-.093,.24,.439,cap,.012,.005)
      at(.088,.15,.216,light,.011)
      at(.84,.107,.141,0xb5b0a5,.014)
      if(i>=4 && i<=9) {
        at(.433,.678,.091,0x918a7d)
        at(.725,.077,.141,cap,.007)
        at(.172,.064,.142,cap,.007)
      } else {
        at(.446,.087,.11,light)
        for(let k=1;k<=2;k++)block(mix(x,r,k/3),mix(y,h,k/3)+.307,z,.05,.341,.066,cap,.005)
      }
    }
    if(typeof document!=='undefined'){
      const tablet=sign('桥春长',1.55,.473,'#802818','#bcb29a')
      tablet.position.set(0,3.75,1.922*s);tablet.rotation.y=s<0?Math.PI:0
      group.add(tablet)
    }
  }
  // Preserve the walk model's 30 cm run and top elevations. Three staggered
  // slabs per tread, with millimetre wear underfoot and nicks on the nosing.
  const stones=[0xaca79c,0xb0aa9d,0xa39f96,0xb4afa4,0xa6a39a]
  for(let i=0;i<64;i++){
    const x=-half+(i+.5)*.3,y=Math.max(deck(x-.15),deck(x+.15))+.014
    const shift=(i%2?1:-1)*(.113+.108*rng())
    const joints=[-1.69,-.57+shift,.57+shift+.103*(rng()-.5),1.69]
    for(let k=0;k<3;k++){
      const z0=joints[k]+.003,z1=joints[k+1]-.003
      const c=tint(stones[Math.floor(rng()*stones.length)],.92+.13*rng())
      const riser=tint(c,.66),edge=tint(c,1.04)
      let prev
      for(let j=0;j<=6;j++){
        const end=j===0||j===6
        const z=end?(j?z1:z0):mix(z0+.009,z1-.009,(j-1)*.25)
        const wear=.006*Math.exp(-z*z)+.002*rng()
        const top=y-wear-(end?.007:0)
        const left=x-.1475+.0015*rng(),right=x+.1475-.0015*rng()
        const nick=()=>.006+rng()*.005+(rng()<.09?.012:0)
        const a=nick(),d=nick()
        const row=[V(left,y-.18,z),V(left,top-a,z),V(left+a,top,z),
          V(right-d,top,z),V(right,top-d,z),V(right,y-.18,z)]
        if(prev){
          const cols=[riser,edge,c,edge,riser]
          for(let m=0;m<5;m++)b.quad(prev[m],row[m],row[m+1],prev[m+1],cols[m])
        }
        if(end){
          const q=j?row.slice().reverse():row
          b.quad(q[0],q[1],q[4],q[5],riser)
          b.quad(q[1],q[2],q[3],q[4],riser)
        }
        prev=row
      }
    }
  }
  // Dominant-axis projection avoids stretched grain on the upright posts.
  // Sample the CC0 wear photograph as a scalar rather than baking its hue.
  const stoneMat=mat.clone(),pixels=new Uint8Array(256*256)
  for(let i=0;i<pixels.length;i++)pixels[i]=rng()*256
  const grain=new T.DataTexture(pixels,256,256,T.RedFormat)
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  grain.magFilter=T.LinearFilter;grain.minFilter=T.LinearMipmapLinearFilter
  grain.generateMipmaps=true;grain.needsUpdate=true
  const neutral=new T.DataTexture(new Uint8Array([120,120,120,255]),1,1)
  neutral.needsUpdate=true
  const patina={value:neutral}
  if(typeof document!=='undefined'){
    new T.TextureLoader().load('./bridge/patina.jpg',texture=>{
      texture.wrapS=texture.wrapT=T.RepeatWrapping
      texture.anisotropy=4
      patina.value=texture
      neutral.dispose()
    })
  }
  stoneMat.customProgramCacheKey=()=>'changchun-stone-1'
  stoneMat.onBeforeCompile=shader=>{
    shader.uniforms.bridgeGrain={value:grain}
    shader.uniforms.bridgePatina=patina
    const varying='varying vec2 stoneUV; varying vec3 bridgePos; varying float deckDelta;\n'
    shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vec3 axis = abs(normal);
      stoneUV = axis.y > max(axis.x,axis.z) ? position.xz : (axis.x > axis.z ? position.zy : position.xy);
      bridgePos = position;
      deckDelta = position.y - 1.46 - 2.73*pow(max(0.,cos(min(1.,abs(position.x)/9.6)*1.570796)),1.44);
    `)
    shader.fragmentShader=varying+'uniform sampler2D bridgeGrain; uniform sampler2D bridgePatina;\n'
      +shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float pits=texture2D(bridgePatina,stoneUV*.72).g;
      float grain=texture2D(bridgeGrain,stoneUV*.92).r;
      float stain=texture2D(bridgeGrain,stoneUV*.016).r*.57+texture2D(bridgeGrain,stoneUV*.069).r*.43;
      float rain=texture2D(bridgeGrain,stoneUV*vec2(.115,.009)).r;
      float margin=smoothstep(1.12,1.63,abs(bridgePos.z));
      float damp=1.-smoothstep(.09,.68,bridgePos.y+stain*.19);
      float base=margin*(1.-smoothstep(.08,.36,abs(deckDelta)));
      float exposed=margin*smoothstep(.04,.25,deckDelta);
      float lichen=smoothstep(.66,.82,stain+.14*(grain-.5))*min(1.,base+damp+exposed*.29);
      float worn=clamp(1.+(pits-.47)*2.12,.46,1.47);
      diffuseColor.rgb*=worn*(1.+(grain-.5)*.34+(stain-.5)*.44);
      diffuseColor.rgb*=1.-.42*damp-.29*base-.20*exposed*smoothstep(.51,.87,rain);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.58,.70,.38),lichen);
    `)
  }
  group.add(b.build(stoneMat));group.rotation.y=1.357
  return group
}
export function lighthouse(mat) {return stoneBeacon(mat)}
// Parametric Chinese pavilion. A concave roof sweep terminates in lifted corners.
export function tower(mat,levels,sides,radius,storey,name,roofColor=tile) {
  if(name==='赏樱楼'||name==='灵霄宫')return landmarkTower(mat,radius,name)
  const b=new Batch(),group=new T.Group()
  const sakura=name==='赏樱楼',mountain=name==='舒天阁'
  const wood=sakura?0x46312b:mountain?0x79301d:0x902e19
  const trim=sakura?0x485d5d:0x8d301b
  const point=(j,y,r)=>V(Math.sin((j-.5)*tau/sides)*r,y,Math.cos((j-.5)*tau/sides)*r)
  const edge=(j,f,y,r)=>point(j,y,r).lerp(point(j+1,y,r),f)
  if(mountain)b.floor(-2.1,14.58,2.16,0xa9a393,sides)
  b.floor(-2,radius*1.32,2.6,stone,sides)
  b.floor(.6,radius*1.37,.25,rail,sides)
  for(let k=0;k<levels;k++) {
    const y=.85+k*storey,r=radius*(1-k*.072),top=k===levels-1
    const roofY=y+storey*.76, height=storey*(top?1.06:.29),R=r*1.4
    b.floor(y,r*.79,storey*.785,sakura?0xe7ddc9:0x622518,sides)
    b.floor(y-.18,r*1.13,.25,wood,sides)
    b.floor(y+.035,r*1.143,.075,0xe9ba77,sides)
    for(let j=0;j<sides;j++){
      const span=point(j,0,r).distanceTo(point(j+1,0,r)), steps=Math.ceil(span/2.7)
      const at=(t,h,d=1)=>edge(j,t,y+h,d*r)
      for(let i=0;i<steps;i++){
        const f=i/steps,pp=at(f,0)
        b.post(pp.x,y,pp.z,.19,storey*.78,sakura?0xe1d8c3:wood)
        b.post(pp.x,y,pp.z,.242,.32,stone)
        b.post(pp.x,y+storey*.59,pp.z,.214,.11,gold)
        b.post(pp.x,y+.33,pp.z,.21,.09,trim)
        for(let l=0;l<3;l++){
          const offset=.038+.014*l
          b.beam(at(f-offset,storey*.62+l*.19),at(f+offset,storey*.62+l*.19),.108,l===1?gold:wood,4)
        }
        const l=(i+.08)/steps,u=(i+.92)/steps,h=storey*.55
        b.quad(at(l,.37,.805),at(u,.37,.805),at(u,h,.805),at(l,h,.805),0x293533)
        for(let m=0;m<6;m++){
          const t=m/6*(u-l)+l
          b.beam(at(t,.3,.813),at(t,h,.813),.037,sakura?0x624731:0xb35432,4)
        }
        for(const a of [.38,h*.8,h])b.beam(at(l,a,.814),at(u,a,.814),.047,wood,4)
      }
      for(let i=0;i<steps*4;i++)b.beam(at(i/(steps*4),0,1.08),at(i/(steps*4),.94,1.08),.062,trim,6)
      for(const a of [.22,.84,storey*.68])b.beam(at(0,a,1.08),at(1,a,1.08),a>1?.17:.079,trim)
      if(top&&(sakura||mountain)){
        // Smaller upper canopy, set on a separate clerestory.
        const y0=roofY+storey*.39
        const raised=(f,t)=>edge(j,f,y0+storey*(.68*t*t+.15*(1-t)**2*Math.abs(2*f-1)**4),mix(r*.87,.04,t))
        for(let i=0;i<24;i++){
          const a=i/24,c=(i+1)/24
          for(let l=0;l<4;l++){
            const t=l*.25,v=t+.25
            b.quad(raised(a,t),raised(c,t),raised(c,v),raised(a,v),tint(roofColor,.87+rng()*.32))
          }
          b.beam(raised(a,0),raised(c,0),.092,roofColor,6)
        }
        for(let l=0;l<4;l++)b.beam(raised(0,l*.25),raised(0,(l+1)*.25),.132,gold,6)
        b.quad(edge(j,0,y0-.94,r*.58),edge(j,1,y0-.94,r*.58),edge(j,1,y0,r*.58),edge(j,0,y0,r*.58),sakura?0xf6ead3:wood)
        for(let m=0;m<=9;m++)b.beam(edge(j,m/9,y0-.95,r*.59),edge(j,m/9,y0,r*.59),.053,trim,5)
      }
      if(k===0&&j%2===0){
        const a=j*tau/sides,dir=point(j+.5,0,1),base=radius*1.37*Math.cos(Math.PI/sides)
        for(let t=0;t<5;t++){
          const length=base+.32*t
          b.box(dir.x*length,.67-.15*t,dir.z*length,3.1,.16,.38,stone,a)
        }
      }
      const roof=(f,t)=>edge(j,f,roofY+height*t*t+storey*.23*(1-t)**2*Math.abs(2*f-1)**4,mix(R,top?.035:r*.54,t))
      const n=Math.ceil(span*4.7)
      for(let l=0;l<n;l++){
        const s=l/n,u=(l+1)/n
        const color=tint(roofColor,.86+rng()*.24)
        for(let a=0;a<6;a++){
          const t=a/6,v=(a+1)/6
          b.quad(roof(s,t),roof(u,t),roof(u,v),roof(s,v),color)
          if(a<2 && name)b.beam(roof(s,t),roof(s,v),.043,tint(color,1.7),5)
        }
        b.beam(roof(s,0),roof(u,0),.125,roofColor,6)
        b.beam(roof(s,0).add(V(0,-.136,0)),roof(u,0).add(V(0,-.136,0)),.057,gold,5)
      }
      for(let a=0;a<6;a++)b.beam(roof(0,a/6),roof(0,(a+1)/6),.166,tint(roofColor,1.4))
      const corner=roof(0,0)
      b.beam(corner,point(j,corner.y+.5,R+.48),.15,roofColor,6,.32)
      b.post(corner.x,corner.y-.54,corner.z,.115,.28,gold,6,.47)
      if(k===0 && name && j%2===0){
        const plaque=sign(name,Math.min(span*.52,3.5),.92,'#ebc478','#262721')
        plaque.position.copy(at(.5,storey*.625,1.085));plaque.rotation.y=j*tau/sides;group.add(plaque)
      }
    }
    if(top){
      b.post(0,roofY+height-.35,0,.45,2,gold,10,.06)
      for(let i=0;i<3;i++)b.post(0,roofY+height+i*.36,0,.45-i*.085,.17,0xc4944e)
    }
  }
  group.add(b.build(mat))
  return group
}
export function house(b,x,y,z,w,d,rot,red=false) {
  b.box(x,y+1.65,z,w,5.8,d,red?0x8e3424:0xe4d9be,rot)
  const p=(u,v,h)=>V(x+Math.cos(rot)*u+Math.sin(rot)*v,y+h,z-Math.sin(rot)*u+Math.cos(rot)*v)
  const c=red?0x954135:0x455258
  const top=4.55+Math.min(d*.36,4)
  for(const s of [-1,1]) {
    const l=p(-w*.55,d*.6*s,4.3),r=p(w*.55,d*.6*s,4.3)
    b.quad(l,r,p(w*.42,0,top),p(-w*.42,0,top),c)
    const a=p(w*.55*s,d*.6,4.3)
    b.quad(a,p(w*.55*s,-d*.6,4.3),p(w*.42*s,0,top),p(w*.42*s-.001,0,top),c)
    for(let i=-w*.38;i<w*.44;i+=2.7){
      const v=p(i,d*.503*s,2.48)
      b.box(v.x,v.y,v.z,1.34,1.83,.12,0x374346,rot)
    }
  }
  b.beam(p(-w*.46,0,top),p(w*.46,0,top),.21,c)
}
export function ferry(mat,variant=0) {
  const b=new Batch(),white=0xeeeae0,navy=[0x164458,0x22656a,0x233f51][variant%3]
  const awning=[0x43868e,0xe5e2d5,0x457780][variant%3]
  b.box(0,.55,0,21,1.67,5,navy)
  b.box(0,1.39,0,21.2,.22,5.18,white)
  b.box(-.4,2.69,0,17,2.5,4.6,white)
  b.box(-.4,4,0,18,.23,5,white)
  for(const s of [-1,1]){
    for(let i=0;i<11;i++)b.box(i*1.47-7.67,2.96,s*2.31,1.29,1.34,.05,0x274752)
    for(let i=0;i<14;i++)b.post(i*1.27-8.71,4.1,s*2.33,.038,.91,white)
    b.box(-.46,5,s*2.33,16.7,.085,.084,white)
    b.box(0,.86,s*2.52,21,.18,.08,0xe15b32)
    b.quad(V(10,-.38,s*2.5),V(12.69,-.14,0),V(13.74,1.5,0),V(10,1.5,s*2.5),navy)
  }
  for(const s of [-1,1]){
      for(let j=0;j<3;j++)b.box(8.128,2.96,s*(.36+j*.68),.074,1.25,.6,0x284c5a)
      b.box(9.1,1.67,s*2.36,2.65,.18,.15,white)
      const bow=V(13.48,1.55,0),end=V(10,1.55,s*2.5)
      for(const h of [0,.81])b.beam(bow.clone().add(V(0,h,0)),end.clone().add(V(0,h,0)),.048,white,7)
      for(let j=0;j<=5;j++){
        const p=bow.clone().lerp(end,j/5);b.post(p.x,p.y,p.z,.042,.81,white)
      }
      b.quad(bow,end,V(10,1.55,0),V(10,1.55,0),white)
      const tyre=new T.TorusGeometry(.283,.117,7,20)
      for(let j=0;j<5;j++){
        b.add(tyre,new T.Matrix4().makeTranslation(-8.8+j*4.53,.96,s*2.61),0x292b2a)
        b.post(-8.8+j*4.53,1.21,s*2.58,.023,.42,0xb3a591)
      }
      tyre.dispose()
    }
    b.box(5,5,0,4.3,2.2,3.8,white);b.box(5,5.4,0,4.38,.91,3.9,navy)
  b.post(5,6,0,.08,1.61,white)
  for(const s of [-1,1]){
    for(let j=0;j<6;j++){
      b.box(-8+j*3.02,1.58,s*2.57,.24,.48,.18,navy)
      b.post(-8+j*3.02,1.56,s*2.4,.046,.78,white)
    }
    b.box(-.25,2.28,s*2.4,16,.065,.065,white)
    for(let m=0;m<3;m++)b.box(-8.93,2.93,s*(.32+m*.67),.08,1.07,.57,navy)
    for(let q=0;q<8;q++)b.box(-4.73+.96*q,4.45,s*1.54,.65,.62,.51,0x417c91)
    const hoop=new T.TorusGeometry(.32,.076,7,24)
    b.add(hoop,new T.Matrix4().makeTranslation(-7.9,4.65,s*2.39),0xe55722)
    hoop.dispose()
  }
  b.box(-3,5.97,0,11,.21,4.8,awning)
  for(let j=0;j<=10;j++){
    b.box(-8.41+1.076*j,6.092,0,.04,.033,4.76,white)
    for(const side of [-1,1]){
      const x=j*1.47-7.67
      b.box(x,3.32,side*2.346,1.28,.031,.026,0x969a95)
      b.box(x-.38,2.96,side*2.346,.021,1.33,.026,0x9ba09b)
      b.box(x,2.259,side*2.359,1.42,.051,.104,0x87877f)
      b.box(x,3.96,side*2.513,1.47,.112,.032,navy)
    }
  }
  b.box(5,6.15,0,4.88,.13,4.47,white)
  for(const s of [-1,1]){
    b.box(-.46,4.67,s*2.33,16.72,.035,.063,white)
    b.box(-.46,4.36,s*2.33,16.72,.035,.063,white)
    b.box(4.76,5.46,s*1.962,.053,1.02,.04,white)
    b.box(6.23,5.46,s*1.962,.053,1.02,.04,white)
    b.box(7.21,5.4,s*.96,.068,1.04,.068,white)
    b.post(4.08,6.22,s*1.62,.026,1.72,white,5)
    b.box(5,6.47,s*.64,.79,.41,.61,0xd9d4c7)
    b.box(0,.28,s*2.51,21,.18,.07,0x2d3031)
    b.beam(V(10,.79,s*2.51),V(13.28,.9,0),.087,0xc86a42,6)
    for(const u of [-5.7,-3.5,-1.3,.9]){
      b.box(u,4.46,s*.73,1.61,.08,.46,0x327586)
      b.box(u,4.69,s*.51,1.61,.45,.081,0x458294)
    }
  }
  for(const s of [-2,2])for(let i=-8;i<3;i+=2)b.post(i,4,s,.064,2,white)
  return b.build(mat)
}
