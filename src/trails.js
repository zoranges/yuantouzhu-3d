import * as T from 'three'
import { Batch, V, random, tau, tint, texturedMaterial } from './geometry.js'
import { clamp } from './geo.js'
import { addPetalBeds } from './petalBeds.js'

// The map has no surveyed footways inside the cherry garden. These short
// scenic links are inferred from the open plaza and paths visible around the
// tower and pond. Keep them distinct from the OSM network and out of routing.
const extraPaths = [
  [2.8, [[759.63,214.64],[765,193],[769,174],[766,164],[753,148],[743,130],[738,111],[735,98]]],
  [3.1, [[735,98],[724,95],[722.5,83],[726,73],[733,67],[745,67],[753,75],[755,87],[750,95],[735,98]]],
  [2.4, [[724,95],[709,89],[686,82],[663,70],[648,55],[633,45],[622,31],[596.11,11.1]]],
]

function loadTexture(name) {
  if(typeof document==='undefined')return null // geometry-only checks in Node
  const t=new T.TextureLoader().load('./trails/'+name+'.jpg')
  t.colorSpace=T.SRGBColorSpace
  t.anisotropy=4
  t.wrapS=t.wrapT=T.RepeatWrapping
  return t
}

// Retain the existing terrain colours and macro-height shading. Two different
// sample scales keep the verge fine at walking height without a visible repeat.
export function applyGroundTexture(land) {
  const mat=land.material, original=mat.onBeforeCompile, grass=loadTexture('grass')
  if(!grass)return land
  mat.customProgramCacheKey=()=> 'park-ground-grass'
  mat.onBeforeCompile=shader=>{
    original(shader)
    shader.uniforms.verge={value:grass}
    shader.fragmentShader='uniform sampler2D verge;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      vec2 xyGrass=coord.xz+coord.y*vec2(.31,.21);
      vec3 lawn=texture2D(verge,xyGrass*.4).rgb;
      vec3 soil=texture2D(verge,xyGrass.yx*.084).rgb;
      float nearGrass=1.-smoothstep(30.,135.,length(vViewPosition));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.26,.29,.33)+lawn*vec3(1.72,2.51,3.3)
         +soil*vec3(.34,.45,.61),nearGrass);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.81,1.01,1.19),
         nearGrass*(1.-smoothstep(1.5,2.5,coord.y)));
    `)
  }
  return land
}

function paving(name) {
  const mat=new T.MeshLambertMaterial({
    map:loadTexture(name),vertexColors:true,side:T.DoubleSide,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  })
  // Border courses of cut stone follow the curving road. Their joints and
  // lichen-darkened edges are in metre-based path UVs, not screen space.
  mat.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      #ifdef USE_MAP
        float margin=min(vMapUv.x,1.-vMapUv.x);
        float da=max(.0008,fwidth(margin));
        float edge=1.-smoothstep(.059-da,.059+da,margin);
        float joint=abs(fract(vMapUv.y*2.0+.18)-.5);
        float crack=1.-smoothstep(.001,.004+da,abs(.059-margin));
        float curb=1.-.32*(1.-smoothstep(0.,.011+fwidth(joint),joint));
        vec3 border=texture2D(map,vec2(.07+margin*1.63,vMapUv.y*.15)).rgb*vec3(.71,.82,.93);
        diffuseColor.rgb=mix(diffuseColor.rgb,border*curb,edge)*(1.-crack*.52);
      #endif
    `)
  }
  return mat
}

function triangleY(x,z,a,b,c) {
  const bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z
  const det=bx*cz-bz*cx
  if(Math.abs(det)<1e-8)return null
  const u=((x-a.x)*cz-(z-a.z)*cx)/det,v=(bx*(z-a.z)-bz*(x-a.x))/det
  if(u<-.00001 || v<-.00001 || u+v>1.00001)return null
  return a.y+u*(b.y-a.y)+v*(c.y-a.y)
}

// A uniform spatial grid for walking queries and for keeping trees off the trail.
function indexTrails() {
  const grid=new Map(),key=(i,j)=>i*8192+j
  function insert(a,b,width) {
    const pad=width*.8+2.5
    const x=a.x,z=a.z,dx=b.x-x,dz=b.z-z
    const strip={a,b,x,z,dx,dz,dd:dx*dx+dz*dz,r:width*.5}
    for(let i=Math.floor((Math.min(x,b.x)-pad)/8);i<=Math.floor((Math.max(x,b.x)+pad)/8);i++)
      for(let j=Math.floor((Math.min(z,b.z)-pad)/8);j<=Math.floor((Math.max(z,b.z)+pad)/8);j++){
        const k=key(i,j)
        if(!grid.has(k))grid.set(k,[])
        grid.get(k).push(strip)
      }
  }
  function heightAt(x,z){
    const nearby=grid.get(key(Math.floor(x/8),Math.floor(z/8)))
    let best=null
    if(nearby)for(const {a,b} of nearby){
      const y=triangleY(x,z,a.left,a.right,b.right)??triangleY(x,z,a.left,b.right,b.left)
      if(y!==null && (best===null || y>best))best=y
    }
    return best
  }
  function nearTrail(x,z,clearance=0){
    if(Math.abs(x*.212-z*.977)<9.7+clearance && Math.abs(x*.977+z*.212)<1.9+clearance)return true
    const nearby=grid.get(key(Math.floor(x/8),Math.floor(z/8)))
    if(nearby)for(const s of nearby){
      const dx=x-s.x,dz=z-s.z,t=clamp((dx*s.dx+dz*s.dz)/s.dd,0,1)
      if((dx-s.dx*t)**2+(dz-s.dz*t)**2<=(s.r+clearance)**2)return true
    }
    return false
  }
  return {insert,heightAt,nearTrail}
}

// A low kerb on land, structural girders and piers rather than floating
// strips on the garden ponds. The Changchun arch is a separate detailed mesh.
const isBridgePoint=([x,z])=>Math.abs(x)<2&&Math.abs(z)>8&&Math.abs(z)<9
function crossSections(width,points,height,offset) {
  const rows=[],w=width*.5
  const route=points.map(p=>isBridgePoint(p)?
    [-Math.sign(p[1])*Math.cos(1.357)*9.565,Math.sign(p[1])*Math.sin(1.357)*9.565]:p)
  const segments=route.slice(1).map(([u,v],i)=>{
    const [x,z]=route[i],len=Math.hypot(u-x,v-z)
    return {x,z,len,dx:(u-x)/len,dz:(v-z)/len}
  })
  const corners=route.map((p,i)=>{
    const a=segments[i-1]??segments[0],b=segments[i]??segments.at(-1)
    if(isBridgePoint(points[i]))return [Math.sin(1.357)*1.56,Math.cos(1.357)*1.56]
    const factor=w/Math.max(.81,1+a.dx*b.dx+a.dz*b.dz)
    return [-(a.dz+b.dz)*factor,(a.dx+b.dx)*factor]
  })
  let distance=0
  for(let i=0;i<segments.length;i++){
    const {x,z,len,dx,dz}=segments[i]
    const fine=Math.abs(x)<190&&Math.abs(z)<165||Math.abs(x-739)<140&&Math.abs(z-82)<175
    const steps=Math.max(1,Math.ceil(len/(fine?1.05:2.85)))
    for(let j=i===0?0:1;j<=steps;j++){
      const k=len*j/steps,X=x+dx*k,Z=z+dz*k
      let nx=-dz*w,nz=dx*w
      if(j===0||j===steps)[nx,nz]=corners[j===0?i:i+1]
      const l=height(X-nx,Z-nz),r=height(X+nx,Z+nz),mid=height(X,Z)
      const cross=clamp((r-l)*.5,-w*.105,w*.105)
      const y=Math.max(1.45,mid,l+cross,r-cross)+.06+offset
      const left=V(X-nx,y-cross,Z-nz),right=V(X+nx,y+cross,Z+nz)
      if(Math.hypot(X,Z)<11.6)left.y=right.y=1.51
      const node=j===0?points[i]:j===steps?points[i+1]:null
      rows.push({x:X,z:Z,left,right,bed:mid,distance:distance+k,lowL:l,lowR:r,key:node?.join(',')})
    }
    distance+=len
  }
  return rows
}

// Where a path meets a wider road on a slope, both meshes should share a
// small landing. Otherwise independent cross-falls produce a visible step.
function joinLandings(routes,height) {
  const links=new Map()
  for(const route of routes)route.rows.forEach((row,i)=>{
    if(!row.key)return
    if(!links.has(row.key))links.set(row.key,[])
    links.get(row.key).push({route,i})
  })
  for(const entries of links.values()){
    if(entries.length<2)continue
    let top=0
    const span=Math.max(...entries.map(({route})=>route.width))*.65
    const {x,z}=entries[0].route.rows[entries[0].i]
    const g=(a,b)=>clamp((Math.max(1.45,a)-Math.max(1.45,b))/(2*span),-.2,.2)
    const gx=g(height(x+span,z),height(x-span,z))
    const gz=g(height(x,z+span),height(x,z-span))
    const tilt=p=>gx*(p.x-x)+gz*(p.z-z)
    for(const {route:{rows},i} of entries){
      for(let j=Math.max(i-6,0);j<=Math.min(i+6,rows.length-1);j++){
        if(Math.abs(rows[j].distance-rows[i].distance)>span+.58)continue
        const {left,right}=rows[j]
        top=Math.max(top,left.y-tilt(left),right.y-tilt(right))
      }
    }
    for(const {route:{rows,id},i} of entries){
      for(let j=Math.max(i-16,0);j<=Math.min(i+16,rows.length-1);j++){
        const dist=Math.abs(rows[j].distance-rows[i].distance)
        const y=top+(id%7)*.0007-Math.max(0,dist-span-.45)*.27
        const {left,right}=rows[j]
        left.y=clamp(y+tilt(left),left.y,left.y+1.05)
        right.y=clamp(y+tilt(right),right.y,right.y+1.05)
      }
    }
  }
}

// Grid-cell diagonals and the road triangulation can cross between profile
// samples. Check the interior of each strip and only lift the offending span.
function matchTerrain(rows,height) {
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i]
    let lift=0
    for(let j=0;j<=4;j++)for(let k=0;k<=4;k++){
      const s=j*.25,t=k*.25
      const p=s>=t?a.right:b.left
      const u=1-Math.max(s,t),v=Math.abs(s-t),w=Math.min(s,t)
      const x=u*a.left.x+v*p.x+w*b.right.x,z=u*a.left.z+v*p.z+w*b.right.z
      lift=Math.max(lift,height(x,z)+.017-(u*a.left.y+v*p.y+w*b.right.y))
    }
    if(lift>.001)for(const row of [a,b]){
      row.left.y+=lift;row.right.y+=lift
    }
  }
}

// A few low-poly cut leaves per clump, with curved tips. These geometries
// are instanced by area and culled as a group for distant aerial views.
function vergeGeometry(kind) {
  const rng=random(301),batch=new Batch()
  for(let i=0;i<9;i++){
    const a=i*2.4,r=.108+rng()*.23,h=.08+rng()*.235
    const point=(d,y)=>V(Math.cos(a)*d*r,y*h,Math.sin(a)*d*r)
    const w=V(-Math.sin(a),0,Math.cos(a)).multiplyScalar(.011+rng()*.012)
    const base=point(.09,-.16),bend=point(.55,.84),tip=point(.96,.73+.45*rng())
    const left=bend.clone().sub(w),right=bend.clone().add(w)
    const color=tint(rng()<.5?0x829543:0x608341,.6+rng()*.65)
    batch.quad(base.clone().sub(w),base.clone().add(w),right,left,color)
    batch.quad(left,right,tip.clone().addScaledVector(w,.08),tip,color)
  }
  if(kind==='bloom')for(let i=0;i<3;i++){
    const p=V((rng()-.5)*.19,.2+rng()*.18,(rng()-.5)*.19)
    batch.beam(V(0,-.01,0),p,.005,0x749051,3,.75)
    const c=i===0?0xffdec9:0xffabc3
    const tip=a=>p.clone().add(V(Math.cos(a)*.039,.007+rng()*.021,Math.sin(a)*.039))
    for(let k=0;k<5;k++){
      const a=k*tau/5
      batch.quad(p,tip(a-.61),tip(a),tip(a+.61),c)
    }
    batch.post(p.x,p.y+.003,p.z,.012,.011,0xf5bf45,5)
  }
  return batch.build(null,false).geometry
}

function addVerges(scene,sections,terrain,nearTrail) {
  const zones=[
    [0,0,110],[-117,84,72],[737,88,128],[1126,166,79],[-2257,1194,88],[100,-104,55]
  ].map(([x,z,r])=>({x,z,r,tuft:[],bloom:[]}))
  const rng=random(1215)
  for(const [a,b,width] of sections){
    const area=zones.find(p=>(a.x-p.x)**2+(a.z-p.z)**2<p.r*p.r)
    if(!area)continue
    const d=b.distance-a.distance,dx=(b.x-a.x)/d,dz=(b.z-a.z)/d
    for(const sign of [-1,1]){
      if(rng()<.77){
        const start=rng()*d,side=sign*(width*.5+.35+rng()*.46)
        const count=2+Math.floor(5*rng()),bloom=rng()<.29
        for(let j=0;j<count;j++){
          const t=start+(rng()-.5)*1.28,q=side+sign*(rng()-.3)*.68
          const x=a.x+dx*t-dz*q,z=a.z+dz*t+dx*q
          const y=(terrain.surface??terrain.height)(x,z)
          if(y<.9||nearTrail(x,z,.15))continue
          area[bloom&&rng()<.5?'bloom':'tuft'].push([x,y-.023,z,.64+rng()*.68])
        }
      }
    }
  }
  const matrix=new T.Matrix4(),mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})
  const tintColor=new T.Color()
  for(const kind of ['tuft','bloom']){
    const geometry=vergeGeometry(kind)
    for(const zone of zones){
      const points=zone[kind]
      if(!points.length)continue
      const m=new T.InstancedMesh(geometry,mat,points.length)
      for(let i=0;i<points.length;i++){
        const [x,y,z,k]=points[i]
        matrix.makeRotationY(rng()*tau).scale(V(k,k*(.77+.45*rng()),k)).setPosition(x,y,z)
        m.setMatrixAt(i,matrix)
        tintColor.setScalar(.68+rng()*.46)
        if(kind==='bloom')tintColor.r=1.07
        m.setColorAt(i,tintColor)
      }
      m.receiveShadow=true
      m.computeBoundingSphere()
      const lod=new T.LOD(),center=m.boundingSphere.center
      lod.name='步道近景 '+kind
      lod.position.copy(center);m.position.copy(center).negate()
      lod.addLevel(m,0)
      lod.addLevel(new T.Group(),zone.r+68)
      scene.add(lod)
    }
  }
}

export function addTrails(scene,terrain,vector) {
  const height=terrain.surface??terrain.height,{insert,heightAt,nearTrail}=indexTrails()
  const slabs=new Batch(),garden=new Batch(),roads=new Batch(),walls=new Batch()
  const sections=[],routes=[],rng=random(1219)
  const allPaths=[...vector.paths,...extraPaths]
  for(const [id,[width,raw]] of allPaths.entries()){
    const points=raw.filter(([x,z],i)=>!i||Math.hypot(x-raw[i-1][0],z-raw[i-1][1])>.05)
    if(points.length<2 || points.every(isBridgePoint))continue
    const [x,z]=points[0]
    const lane=width>3.2&&!(x>1070&&x<1170&&z>120&&z<220)
    const natural=id>=vector.paths.length || width<2 || x>380&&x<1290&&z<380&&!lane
    const surface=lane?roads:natural?garden:slabs
    const rows=crossSections(width,points,height,(id%11)*.00053)
    routes.push({id,width,lane,natural,surface,rows})
  }
  joinLandings(routes,height)
  for(const {width,lane,natural,surface,rows} of routes){
    matchTerrain(rows,height)
    let lastSupport=-5
    for(let j=1;j<rows.length;j++){
      const a=rows[j-1],b=rows[j]
      insert(a,b,width)
      const u=a.distance/1.77,v=b.distance/1.77
      const color=lane?tint(0x736f69,.96+rng()*.05):natural?
        new T.Color(1.29,1.41,1.58):new T.Color(1.51,1.9,2.36)
      surface.quad(a.left,a.right,b.right,b.left,color,lane?null:[0,u,1,u,1,v,0,v])
      const suspended=a.bed<.35||b.bed<.35
      const low=(p,y)=>V(p.x,suspended?p.y-.33:Math.min(p.y-.21,y-.12),p.z)
      const l0=low(a.left,a.lowL),l1=low(b.left,b.lowL),r0=low(a.right,a.lowR),r1=low(b.right,b.lowR)
      walls.quad(a.left,l0,l1,b.left,0x978e7f)
      walls.quad(b.right,r1,r0,a.right,0x978e7f)
      if(suspended){
        walls.quad(l0,r0,r1,l1,0x625b50)
        if(a.distance-lastSupport>=4.8){
          const angle=Math.atan2(a.z-b.z,b.x-a.x)
          const h=(a.left.y+a.right.y)*.5
          walls.box(a.x,h-.39,a.z,.38,.23,width*.97,0x82796c,angle)
          for(const t of [.15,.85]){
            const p=a.left.clone().lerp(a.right,t)
            walls.post(p.x,-.38,p.z,.158,h-.04,0x776c5b,8)
          }
          lastSupport=a.distance
        }
      }
      if(!lane && !suspended) sections.push([a,b,width])
    }
  }
  function mesh(batch,material,name) {
    const m=batch.build(material,false)
    m.name=name;m.receiveShadow=true
    scene.add(m)
  }
  mesh(slabs,paving('slabs'),'湖堤石板步道')
  mesh(garden,paving('flagstones'),'园林石径')
  mesh(roads,texturedMaterial(1.7),'景区车行道')
  mesh(walls,texturedMaterial(1.52),'石砌路缘与桥墩')
  addVerges(scene,sections,terrain,nearTrail)
  addPetalBeds(scene,routes,height,heightAt)
  return {heightAt,nearTrail,extraPaths}
}
