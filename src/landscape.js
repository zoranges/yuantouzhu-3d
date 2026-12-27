import * as T from 'three'
import {Batch,V,tau,random,tint,texturedMaterial} from './geometry.js'
import {addShore} from './shore.js'
import {coveredLanding,mooring} from './terminal.js'
import {sevenMast} from './junk.js'
import {bridge,tower,lighthouse,house,ferry} from './structures.js'
import {clamp} from './geo.js'
import {addTrails,applyGroundTexture} from './trails.js'
import {makeWalkway} from './walkway.js'
import {cherryGrove} from './cherry.js'
import {addHeritage} from './heritage.js'

function ground({nx,nz,xs,zs,data}) {
  const pos=new Float32Array(nx*nz*3),cols=new Float32Array(pos.length),index=[]
  const r=random(145),base=new T.Color()
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const k=j*nx+i,x=xs[i],z=zs[j],h=data[k]*.01
    pos.set([x,h,z],k*3)
    base.set(h<.8?0x5d5549:h<1.5?0x656542:0x485a34)
    base.multiplyScalar(.73+r()*.28+.11*Math.sin(x*.073+z*.045)).toArray(cols,k*3)
    if(i && j && Math.max(data[k],data[k-1],data[k-nx],data[k-nx-1])>=-40)
      index.push(k-nx-1,k-1,k-nx,k-nx,k-1,k)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('color',new T.BufferAttribute(cols,3))
  g.setIndex(index);g.computeVertexNormals()
  const mesh=new T.Mesh(g,texturedMaterial(1.56))
  mesh.receiveShadow=true
  return mesh
}
function forest(scene,terrain,foliage,mat,avoid,trails,objects,fade,trees,wind) {
  const r=random(175),bark=new Batch(),close=new Batch(),{height}=terrain
  const leaves=new T.MeshBasicMaterial({map:foliage,vertexColors:true,alphaTest:.54,side:T.DoubleSide})
  // Fade only the leaves immediately in front of the walking camera.
  leaves.onBeforeCompile=s=>{
    s.uniforms.walking=fade
    s.uniforms.springTime=wind
    s.vertexShader='uniform float springTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float wave=sin(springTime*1.34-position.x*.185-position.z*.072);
      float h=smoothstep(0.,.39,mod(uv.y,.5));
      transformed.xz+=vec2(.088,.036)*h*wave;
    `)
    s.vertexShader='varying vec3 viewP;\n'+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nviewP=mvPosition.xyz;')
    // The daylight atlas includes warm light already. Cool the deep shade
    // and neutralise the pink cast only on the cherry half of the sheet.
    s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float yLeaf=dot(diffuseColor.rgb,vec3(.25,.65,.10));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(yLeaf),vMapUv.x<.5?.57:.155);
    `)
    s.fragmentShader='varying vec3 viewP; uniform float walking;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',`
      if(walking>.5){
        if(length(viewP)<1.22||(-viewP.z<5.65&&length(viewP.xy*vec2(1.6,1.))<1.6))discard;
      }
      #include <alphatest_fragment>`)
  }
  // Crossed and pitched crown surfaces retain volume in an aerial view.
  function card(batch,x,y,z,w,h,angle,tilt,part,c) {
    const u=V(Math.cos(angle),0,Math.sin(angle)).multiplyScalar(w*.5)
    const v=V(-Math.sin(angle)*Math.sin(tilt),Math.cos(tilt),Math.cos(angle)*Math.sin(tilt)).multiplyScalar(h*.5)
    const p=V(x,y,z)
    // Offset the upper corners independently. A four-vertex split bough
    // has the original triangle budget, with a different contour per tip.
    const skew=part===3?0:.19*Math.sin(x*1.43+z*2.55+angle)
    const corner=(i,j)=>p.clone().addScaledVector(u,i+skew*j).addScaledVector(v,j+i*skew)
    const u0=part%2*.5+.008,v0=part<2?.528:.028,U=u0+.484,W=v0+.467
    batch.quad(corner(-1,-1),corner(1,-1),corner(1,1),corner(-1,1),c,[u0,v0,U,v0,U,W,u0,W])
    const start=batch.rgb.length-12
    for(let n=0;n<12;n++){
      const top=n>=6,lit=(n>=3&&n<9)?1:-1
      batch.rgb[start+n]*=(top?1.12:.67)+skew*lit*.77+(n%3===2&&!top?.07:0)
    }
  }
  function tree(x,z,H,pink,lean=0) {
    if(trails.nearTrail(x,z,.31))return
    objects.push({x,z,r:H*.045})
    if(pink){
      const lakeside=Math.abs(z)<43&&Math.abs(x)<13
      trees.push([x,Math.max(terrain.surface(x,z),.64),z,lakeside?H*1.17:H,lean])
      return
    }
    const y=Math.max(height(x,z),.64)-.25
    const trunk=V(x,y,z),branch=V(x+lean*.39,y+H*.28,z+(r()-.5)*.72),a0=r()*tau
    const lower=trunk.clone().lerp(branch,.47).add(V(.15,0,-.19))
    bark.beam(trunk,lower,H*.049,0x493932,10,.72)
    bark.beam(lower,branch,H*.037,0x47362d,10,.82)
    for(let i=0;i<7;i++){
      const a=a0+2.4*i,f=i/7,d=H*(.49-.35*f)*(.81+r()*.34)
      const tip=V(x+Math.cos(a)*d+lean,y+H*(.53+.37*f+r()*.09),z+Math.sin(a)*d)
      if(trails.nearTrail(tip.x,tip.z,.8))tip.y=Math.max(tip.y,y+5.8)
      const fork=branch.clone().lerp(lower,i%3*.33)
      const knot=fork.clone().lerp(tip,.45).add(V((r()-.5)*1.26,r()*1.05-.5,(r()-.5)*1.25))
      const joint=fork.clone().lerp(knot,.58).add(V(.155*Math.cos(a),.15,.12*Math.sin(a)))
      bark.beam(fork,joint,H*.015,0x574a3e,8,.78)
      bark.beam(joint.clone().lerp(fork,.08),knot,H*.0124,0x574a3e,8,.74)
      bark.beam(knot.clone().lerp(joint,.06),tip,H*.0096,0x483a32,7,.27)
      for(let j=0;j<6;j++){
        const theta=a+j*1.97,sz=H*(.25+r()*.179)
        const p=tip.clone().add(V(Math.cos(theta)*sz*.33,(r()-.42)*sz*.63,Math.sin(theta)*sz*.33))
        bark.beam(knot.clone().lerp(tip,.5),p,H*.006,0x3c332f,5,.16)
        card(close,p.x,p.y,p.z,sz*1.28,sz*1.04,theta,r()*1.8-.93,1,
          tint(0x9eb685,(.74+.48*f)*(.85+r()*.33)))
      }
    }
  }
  // Line the two banks without covering the opening of the arch.
  for(const v of [[-4.8,12,6.7,1,-1.6],[.1,16.3,7.4,1,.82],[-3.4,21,8,1,-1.7],[1,26,8.6,1,-1.6],[3.3,30,7,1,-2],
    [.55,-12.5,7.22,1,-1.1],[6.3,-15,6.8,1,.6],[2.1,-19,8.9,1,-2],[6,-25,6.5,1,-1],[7.4,-30,7.4,1,-1],[9,-36,6.2,1,-1],
    [.48,13.5,9.3,1,.9],[.94,-16,9.5,1,1.9],[1.27,-12.88,7.34,1,1.68],[-3,15.8,9.22,1,-1.3],
    [34,1,9.6,1,-2],[29,-8,7,1,-1],[28,-15,8,1,-1],[23,-25,6,1,-1],[42,14,8.5,1,-2],[46,22,7,1,-2],
    [-4.66,20.4,8,1,-.63],[1.27,21,7.8,1,1.1],[-1.46,24,7.44,1,-1.21],[3.3,24.5,6.7,1,1.1],
    [.1,28,8.4,1,-1.4],[5.64,28,7.8,1,.74],[1.91,32,8,1,-.62],[7.9,32,7,1,.71],[4.82,37,7.2,1,-.78],
    [10.05,37,8.7,1,.37],[8.96,43,7.3,1,-.63],[15.3,44.1,7,1,.58],
    [9.64,-23,8,1,.29],[11.61,-31,8,1,.67],[13.61,-35,7,1,.78],
    [22,52,7,1,1],[-106,65,7,1,-.5],[-119,80,9,0,0],[-124,80,8,1,0],[-82,48,7,1,-2]])tree(...v)
  for(let i=0;i<15;i++){
    const a=tau*i/15,k=17+r()*6
    if(Math.sin(a)<.63)tree(739+Math.cos(a)*k,82+Math.sin(a)*k,6+r()*4,true)
  }
  const sprig=random(603)
  // Perennial groundcover and shrub clusters between the rock face and the path.
  for(let j=0;j<1700;j++){
    const x=r()*22-10,z=r()*74-37,h=height(x,z)
    if(h<.45 || Math.abs(z)<5.3 || trails.nearTrail(x,z,.39))continue
    const size=.36+r()*.97
    for(let n=0;n<3;n++)
      card(close,x,h+.07,z,size*1.6,size,r()*tau,r()-.5,1,tint(0xabc695,.34+r()*.57))
  }
  for(let j=0;j<520;j++){
    const x=r()*63-161,z=r()*54+58,h=height(x,z)
    if(h<.45||Math.hypot(x+133,z-90)<4||trails.nearTrail(x,z,.41))continue
    const size=.33+r()*1.57
    for(let n=0;n<3;n++)card(close,x,h+.08,z,size*1.4,size,r()*tau,r()-.5,1,tint(0xa2bc91,.37+r()*.54))
  }
  // Layered planting beside the garden approaches. Leave sightlines down
  // the paths and do not place trunks or groundcover on the paved surface.
  const garden=random(983)
  for(const t of [[731,103,7.5,1,1],[746.7,105,6.6,1,.5],[747,100,8,1,1],[730,111,8,1,1],
    [31.6,-48.51,6.86,1,-.55],[29,-58.7,7.3,0,.2],[21,-53.8,6.2,1,0],
    [6,61.9,6.6,1,.5],[1099,159,7.5,0,-.3],[1112,175,7,0,.1],
    [-2249,1217,7.1,0,.35],[-2276,1213,8.9,0,.25],[-2280,1218,8,0,.65]]) {
    if(height(t[0],t[1])>1)tree(...t)
  }
  for(const [cx,cz,rx,rz,n] of [[739,105,15,12,340],[739,79,22,19,440],
    [1109,164,9,20,210],[1128,167,17,18,210],[-2265,1218,21,10,270],
    [-2278,1190,10,31,240],[29,-53,7,9,166],[13,-39,9,13,165],[2,67,17,7,130],
    [-29,88,18,5,145],[26,40,17,9,170]]) {
    for(let j=0;j<n;j++){
      const x=cx+(garden()*2-1)*rx,z=cz+(garden()*2-1)*rz,y=terrain.surface(x,z)
      const h=.34+garden()**2*1.26
      if(y<.89||trails.nearTrail(x,z,.22+h*.47))continue
      const c=tint(garden()<.5?0x93b894:0xbdc785,.41+.54*garden())
      for(let k=0;k<4;k++)card(close,x,y+h*.22,z,1.58*h,h,garden()*tau,garden()*1.5-.75,1,c)
      if(j%6===0)card(close,x,y+h*.51,z,h*.82,h*.31,garden()*tau,.84,0,tint(0xff8baa,.79))
    }
  }
  // Low growth breaks up the DEM's straight pond edges without extending
  // the walkable bank into water. Keep the trunks outside all paths.
  const margin=random(622)
  for(const [left,right,north,south] of [[627,750,93,176],[-2360,-2070,970,1340],[-111,-9,26,110]]){
    const island=left< -1000,step=island?2.43:1.19
    for(let x=left;x<right;x+=step)for(let z=north;z<south;z+=step){
      const X=x+margin()*step,Z=z+margin()*step,y=terrain.surface(X,Z)
      if(y<.08||y>(island?2.78:1.52)||trails.nearTrail(X,Z,.85))continue
      const reach=island?7:3.6
      if(Math.min(height(X-reach,Z),height(X+reach,Z),height(X,Z+reach),height(X,Z-reach))>.22)continue
      const k=margin(),scale=(island?1.54:.62)*(.43+k*k*1.94)
      const c=tint(k>.68?0x778b64:0x98a673,.46+margin()*.46)
      for(let j=0;j<4;j++){
        const a=2.4*j+margin()
        card(close,X+.2*Math.cos(a),y+.18*scale,Z+.2*Math.sin(a),scale*1.77,scale,a,j===3?1.04:margin()-.53,1,c)
      }
    }
  }
  // Long overhanging shoots of new willow foliage at the garden pools.
  const spring=random(4487)
  for(const [x,z,H,ex,ez] of [[30,-6,8.9,-2,1],[-28,43,8,-1,2],
      [712,113,8.8,-2.4,1],[729,124,9.8,-3.5,1],[659,118,8.7,1,1.9]]){
    if(trails.nearTrail(x,z,.68)||height(x,z)<.83)continue
    objects.push({x,z,r:.34})
    const foot=V(x,height(x,z)-.19,z),fork=foot.clone().add(V(ex*.16,H*.28,ez*.16))
    bark.beam(foot,fork,.275,0x594c36,8,.77)
    for(let j=0;j<12;j++){
      const angle=2.4*j,dx=Math.cos(angle),dz=Math.sin(angle)
      const tip=foot.clone().add(V(ex+dx*H*.38,H*(.74+spring()*.22),ez+dz*H*.38))
      const elbow=fork.clone().lerp(tip,.57).add(V(.31*dx,H*.1,.31*dz))
      bark.beam(fork,elbow,.11,0x685139,6,.67)
      bark.beam(elbow,tip,.073,0x796345,5,.19)
      for(let i=0;i<9;i++){
        const p=tip.clone().add(V(spring()*2-1,spring()-.58,spring()*2-1))
        const c=tint(spring()<.33?0xc1bb6d:0xb7ce76,.59+.6*spring())
        card(close,p.x,p.y,p.z,2.17,1.58,angle+i,spring()*1.64-.63,1,c)
        const length=(.14+.46*spring())*H
        for(let k=0;k<3;k++){
          const t=(k+.5)/3
          card(close,p.x+t*.25*dx,p.y-t*length,p.z+t*.25*dz,.31+.25*spring(),length*.6,angle+i+.23*k,.07,1,c)
        }
      }
    }
  }
  scene.add(close.build(leaves),bark.build(mat))
  const herbs=new Batch()
  for(let i=0;i<8300;i++){
    const x=sprig()*22-10,z=sprig()*52-26,y=height(x,z)
    if(y<.65||trails.nearTrail(x,z,.2)||Math.abs(z)<4.5)continue
    const stem=V(x,y-.04,z),h=.06+sprig()*.25
    for(let j=0;j<4;j++){
      const a=sprig()*tau,v=V(.019*Math.cos(a),0,.019*Math.sin(a))
      const tip=stem.clone().add(V(sprig()*.19-.085,h,sprig()*.22-.11))
      herbs.quad(stem.clone().sub(v),stem.clone().add(v),tip.clone().addScaledVector(v,.15),tip,tint(0xb7bb53,.28+sprig()*.9))
    }
  }
  scene.add(herbs.build(mat,false))
  const chunks=[]
  // Middle distance: use a real trunk and several separate, angled
  // crown lobes. Keep the random stream for tree placement independent.
  const stand=random(43297)
  function groveTree(wood,group,x,h,z,s,a,cherry,onBank=false){
    // Keep every original trunk and collision radius. Use a separate
    // botanical field so grove colour and density never move a path.
    const seed=random(Math.round(x*27167+z*18407))
    const valley=Math.hypot((x-723)*.72,z-16)<144
    const patches=.45*Math.sin(.065*x+.049*z)+.35*Math.cos(.093*z-.027*x)+.20*Math.sin(.142*x)
    const apron=Math.hypot(x-739,z-82)
    const probability=valley?clamp(.61+.39*patches+.21*(1-clamp((apron-23)/54,0,1)),.2,.94):.46+.18*patches
    const bloom=cherry&&seed()<(onBank?1:probability)
    const pale=seed()
    const broad=.88+.38*seed(),offset=seed()*tau
    const foliageTone=pale<.21?0xb5b179:pale<.46?0xa8bd8b:pale<.78?0x849e87:0x617b75
    const tintBase=bloom?(pale<.22?0xffd4df:pale<.52?0xffedf1:0xf8f5ff):foliageTone
    const light=bloom?.52+.22*seed():.63+.32*seed()
    if(cherry&&!bloom)s*=.92+.36*seed()
    const foot=V(x,h-.29,z),crotch=V(x+s*.039*Math.cos(a),h+s*.248,z+s*.04*Math.sin(a))
    wood.beam(foot,crotch,s*.036,0x483b34,5,.68)
    for(let k=0;k<5;k++){
      const theta=k*2.399+a+.75*(seed()-.5)
      const w=s*(.39-.063*k)*(.75+.46*stand())*broad
      const tip=V(x+w*Math.cos(theta),h+s*((bloom?.46:.42)+(bloom?.065:.093)*k+.14*stand()),z+w*Math.sin(theta))
      wood.beam(crotch,tip,s*.017,0x483631,4,.175)
      for(let l=0;l<4;l++){
        const b=l*1.69+theta+offset,wide=s*((bloom?.48:.44)+.24*stand())*broad
        const sun=.09*Math.cos(b+.61)
        const color=tint(tintBase,light*(.57+.13*k+sun)*(.81+stand()*.33))
        card(group,tip.x+s*.118*Math.cos(b),tip.y+s*(stand()-.44)*.226,tip.z+s*.118*Math.sin(b),
          wide,wide*((bloom?.51:.70)+.21*seed()),b,l===3?.86+.5*seed():stand()*1.62-.74,bloom?0:1,color)
      }
    }
  }
  for(let ix=-16;ix<17;ix++)for(let iz=-9;iz<=14;iz++){
    const x0=ix*154,z0=iz*154,group=new Batch(),wood=new Batch()
    const local=x0>=-2464&&x0<1650&&z0>-550&&z0<1350
    const step=local?7.2:18
    for(let i=0;i<154;i+=step)for(let j=0;j<154;j+=step) {
      const x=x0+i+r()*step,z=z0+j+r()*step,h=height(x,z)
      if(h<1 || (x<32 && x>-9 && Math.abs(z)<45 || x< -104 && x> -174 && z<107&&z>52 || Math.abs(x-92)<22&&Math.abs(z+132)<21) || avoid(x,z))continue
      const cherry=Math.hypot((x-723)*.72,z-16)<144 || (x<300&&x>-106&&Math.abs(z)<145&&h<9&&r()<.67)
      const s=(cherry?7:local?10:17)*(.65+r()*.73),a=r()*tau
      const color=cherry?tint(r()<.73?0xeeeae9:0xe7c6ce,.58+r()*.33):tint(r()<.5?0x9ab39c:0xbfb997,.47+r()*.59)
      const w=s*(.88+r()*.54)
      const pitchA=.07+(r()-.5)*.46,pitchB=local?.07+(r()-.5)*.46:0,pitchC=local?.71+r()*.57:0
      if(Math.hypot(x-40,z+58)<9)continue
      if(local)objects.push({x,z,r:.33})
      if(cherry||Math.hypot(x-1126,z-166)<66||Math.hypot(x,z)<102){
        groveTree(wood,group,x,h,z,s,a,cherry)
      }else{
        card(group,x,h+s*.45-.42,z,w,s,a,pitchA,3,color)
        if(local){
          card(group,x,h+s*.45-.42,z,w*.89,s,a+1.37,pitchB,3,color)
          card(group,x+s*.08*Math.cos(a),h+s*.67,z+s*.08*Math.sin(a),w*.72,s*.58,a+.82,pitchC,1,color)
        }
      }
    }
    if(!group.pos.length)continue
    const mesh=group.build(leaves,local)
    mesh.geometry.computeBoundingSphere()
    scene.add(mesh);chunks.push(mesh)
    if(wood.pos.length){
      const trunks=wood.build(mat)
      trunks.geometry.computeBoundingSphere()
      scene.add(trunks);chunks.push(trunks)
    }
  }
  // The narrow arc enclosing Qingfen Island is planted on the flanks,
  // where the coarse hillside sampler excludes everything near a path.
  // Select one margin for each station, retaining a clear lane and the
  // sightline over the central crossing in the official spring aerials.
  const bank=new Batch(),limbs=new Batch(),row=random(2171)
  const hedge=[[-11.9,64.9],[-15.1,59.9],[-18.4,55],[-22.5,49.5],[-26,44.6],
    [-31.1,39.8],[-36.1,37.3],[-41.8,34.6],[-47.3,31.9],[-53,31.1],
    [-59.6,30.9],[-66,35.3],[-71.8,39],[-77.9,41.8],[-84.4,44.7],
    [-91,47.3],[-96.1,50.6],[-102.5,55.9],[-110.8,61.2],[-116.3,64.8],[-122.5,69.3]]
  for(const [i,[u,v]] of hedge.entries()){
    const [a,b]=hedge[Math.max(0,i-1)],[c,d]=hedge[Math.min(hedge.length-1,i+1)]
    const length=Math.hypot(c-a,d-b),side=(i%4===1||i%4===2)?-1:1
    for(const k of [2.47,-2.41,2.01,-1.94,1.75,-1.72]){
      const x=u-side*k*(d-b)/length,z=v+side*k*(c-a)/length,h=terrain.surface(x,z)
      if(h<.8||trails.nearTrail(x,z,.43)||objects.some(o=>o.r&&Math.hypot(o.x-x,o.z-z)<1.6))continue
      const pink=i<14?i!==5:i%4===0
      const size=pink?5.4+2.16*row():7.32+3.7*row()
      if(pink&&i<14&&i%4===0)trees.push([x,h,z,size,.9*Math.sin(i+1)])
      else groveTree(limbs,bank,x,h,z,size,tau*row(),pink,true)
      objects.push({x,z,r:.29})
      break
    }
  }
  if(bank.pos.length)scene.add(bank.build(leaves),limbs.build(mat))
  return chunks
}
export function landscape(scene,terrain,map,foliage,stoneMap,textures={atlas:foliage,bark:stoneMap,normal:null}) {
  const mat=texturedMaterial(1.01),{height}=terrain
  const place=(obj,x,y,z,rot=0)=>{obj.position.set(x,y,z);obj.rotation.y+=rot;scene.add(obj);return obj}
  const land=ground(terrain),fade={value:0}
  applyGroundTexture(land)
  // Keeping a little contrast at the edge of the inner DEM prevents its
  // ridgelines from turning white in front of the more distant terrain.
  const groundShader=land.material.onBeforeCompile
  land.material.onBeforeCompile=shader=>{
    groundShader(shader)
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      #ifdef USE_FOG
        float d=length(vViewPosition);
        float haze=1.-exp(-.00042*d);
        vec3 distant=vec3(.39,.50,.57);
        vec3 base=mix(gl_FragColor.rgb,distant,smoothstep(1050.,3380.,d)*.82);
        gl_FragColor.rgb=mix(base,fogColor,haze);
      #endif
    `)
  }
  const trails=addTrails(scene,terrain,map)
  scene.add(land,bridge(texturedMaterial(1.52)))
  place(lighthouse(mat),-133,1.42,90)
  place(tower(mat,3,4,9.15,5.4,'赏樱楼'),739, height(739,82),82,.26)
  place(tower(mat,3,8,7.9,5.9,'舒天阁',0xb57523),1126,height(1126,166),166,.3)
  place(tower(mat,4,4,14,6.6,'灵霄宫',0xac412d),-2257,height(-2257,1194),1194,.48)
  const clear=[[739,82,15],[1126,166,13],[-2257,1194,21],[-133,90,10],[65,-117,15],[-32,81,5],[27.6,40.9,12],[-45.35,67.1,11],[-4,69,6],[25,-52,7],[25,-41,8],[8,65,5]]
  const objects=[{x:739,z:82,w:17.6,d:17.6,rot:.26},{x:1126,z:166,r:10.1},{x:-2257,z:1194,w:27.5,d:27.5,rot:.48},{x:-133,z:90,r:2.87}]
  objects.push(...addHeritage(scene,terrain,map,mat).obstacles)
  clear.push([739,109,12],[1107,169,13],[-2266,1218,12],[-2260,1233,9])
  clear.push([36,-56,8],[7,67,7],[-20,75,11])
  const homes=new Batch()
  for(const [id,polygon] of map.houses) {
    if([932318106,683838245,683840920,932314505,932314506].includes(id))continue
    const [[x0,z0],[x1,z1],[x2,z2]]=polygon
    const x=(x0+x2)/2,z=(z0+z2)/2
    let w=Math.hypot(x1-x0,z1-z0),d=Math.hypot(x2-x1,z2-z1),a=Math.atan2(z0-z1,x1-x0)
    if(d>w){[w,d]=[d,w];a+=Math.PI/2}
    if(w>70||w<2)continue
    clear.push([x,z,.56*w])
    objects.push({x,z,w,d,rot:a})
    house(homes,x,Math.max(.68,height(x,z)),z,w,d,a)
  }
  // Small eaves between trees, sized to the visible roofs on the three
  // ridges. The former repeated red boxes obscured the silhouette of the palace.
  for(const [x,z,w,d,a,red] of [[-2253,1248,12,10,.34,true],[-2190,1118,13,8,.16,false],
    [-2232,1045,16,9,-.48,false],[-2167,1179,27,6,.66,false],[-2171,1059,15,6,-.45,false]]) {
    house(homes,x,height(x,z),z,w,d,a,red)
    // Build down to the slope beneath the eaves, avoiding floating walls.
    homes.box(x,height(x,z)-3,z,w+.2,6.2,d+.2,0x817a70,a)
    objects.push({x,z,w,d,rot:a})
  }
  scene.add(homes.build(mat))
  const piers=new Batch(),pierDecks=[]
  function pier(x,z,u,v,w,h=1.35){
    const len=Math.hypot(x-u,z-v),a=Math.atan2(z-v,u-x)
    pierDecks.push({x,z,dx:u-x,dz:v-z,w,len,y:h,minX:Math.min(x,u)-w,maxX:Math.max(x,u)+w,minZ:Math.min(z,v)-w,maxZ:Math.max(z,v)+w})
    piers.box((x+u)/2,h-.34,(z+v)/2,len+.25,.68,w,0xb4a990,a)
  }
  for(const p of map.piers)for(let j=1;j<p.length;j++)pier(...p[j-1],...p[j],4)
  pier(82,-134,121,-151,5)
  pier(83,-134,110,-98,6)
  piers.box(91,1,-133,27,1.4,22,0xcfc3a5,.35)
  // Omit rails within connecting gangways and across the boarding apron.
  function joint(x,z,p){
    const a=x-91,b=z+133
    if(Math.abs(a*.93937-b*.3429)<13.65&&Math.abs(b*.93937+a*.3429)<11.15)return true
    return pierDecks.some(q=>{
      if(p===q||x<q.minX||x>q.maxX||z<q.minZ||z>q.maxZ)return false
      const u=x-q.x,v=z-q.z,t=(u*q.dx+v*q.dz)/q.len
      return t>-.24&&t<q.len+.24&&Math.abs(u*q.dz-v*q.dx)<q.len*(q.w/2+.12)
    })
  }
  for(const p of pierDecks) {
    const {x,z,dx,dz,w,len,y}=p,n=Math.ceil(len/2.48)
    for(const side of [-1,1]){
      let prev=null
      for(let i=0;i<=n;i++){
        const X=x+dx*i/n-side*dz/len*(w*.5-.19),Z=z+dz*i/n+side*dx/len*(w*.5-.19)
        if(joint(X,Z,p)){prev=null;continue}
        piers.post(X,-.55,Z,.103,y+1.58,0x564a3d,8)
        piers.post(X,y+.96,Z,.112,.09,0x957452,8)
        if(prev)for(const k of [.35,.63,.92])piers.beam(V(prev.x,y+k,prev.z),V(X,y+k,Z),k>.9?.061:.021,0x614c34,7)
        prev={x:X,z:Z}
      }
    }
  }
  // Concrete slab joints and mooring cleats.
  const dock=(x,z)=>[91+x*Math.cos(.35)+z*Math.sin(.35),-133-x*Math.sin(.35)+z*Math.cos(.35)]
  for(let i=-6;i<=6;i++){
    const [x,z]=dock(i*2,0)
    piers.box(x,1.698,z,.02,.009,22,0x968b7e,.35)
    if(Math.abs(i)<=5){
      const [u,v]=dock(0,i*2)
      piers.box(u,1.697,v,27,.009,.02,0x968b7e,.35)
    }
  }
  for(const i of [-9,-3,5,11])for(const k of [-10.68,10.68]){
    const [x,z]=dock(i,k)
    if(pierDecks.some(p=>Math.abs((x-p.x)*p.dz-(z-p.z)*p.dx)<p.len*(p.w*.5+.5)))continue
    piers.box(x,1.75,z,.59,.1,.46,0x43403a,.35)
    piers.post(x,1.78,z,.131,.31,0x2e3130,10)
    piers.post(x,2.04,z,.18,.072,0x484749,10)
  }
  mooring(piers)
  scene.add(piers.build(mat),coveredLanding(mat,objects))
  const boats=[[43,-106.4,2.96],[61,-143.1,-.153],[125,-145.4,.38],[-2157,726,.34],[-73,-247,2.7]].map(([x,z,a],i)=>place(ferry(mat,i),x,0,z,a))
  boats.push(place(sevenMast(mat,null,true),-16.6,0,26.5,2.18))
  // A dispersed group with dark reed sails and a few warm panels, as in
  // spring aerials. The boats depict an arrangement, not a timetable.
  for(const [x,z,a,c] of [[-206,-112,1.37,0xa27959],[-257,-209,.91,0x7a5341],
    [-308,-254,1.21,0x9f4937],[-343,82,.69,0x724a3d],[-295,190,1.27,0x8b5d48],
    [-427,138,.79,0x855548],[-374,291,.58,0xb27852],[-1810,1310,.54,0xa37856]])
    boats.push(place(sevenMast(mat,c),x,0,z,a))
  const avoid=(x,z)=>trails.nearTrail(x,z,2.7)||clear.some(([u,v,w])=>Math.abs(x-u)<w&&Math.abs(z-v)<w)
  addShore(scene,terrain,map,stoneMap,trails,pierDecks,foliage)
  const trees=[],wind={value:0}
  const chunks=forest(scene,terrain,foliage,mat,avoid,trails,objects,fade,trees,wind)
  const updateTrees=cherryGrove(scene,trees,textures,wind)
  const walkway=makeWalkway(terrain,trails,objects,pierDecks)
  return {chunks,boats,walkway,extraPaths:trails.extraPaths,fade,wind,updateTrees}
}
