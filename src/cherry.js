import * as T from 'three'
import {Batch,V,random,tau,mix} from './geometry.js'
import {clamp} from './geo.js'

// A travelling gust, with two shorter waves for the tips. Displacements
// are in metres. Each junction shares the same position and flex weights.
const bending=`
  uniform float springTime;
  attribute float flex;
  vec3 bendBranch(vec3 p, float f) {
    float t=springTime;
    float swell=.5+.5*sin(t*.85-p.x*.12-p.z*.09);
    float phase=dot(p,vec3(.7,.51,-.35));
    float rustle=sin(t*3.7+phase*2.)+sin(t*5.26+p.y*2.3-p.x*.27);
    float sweep=(.064+.105*swell)*sin(t*1.54-phase*.31)+.102*swell;
    float flutter=.013*rustle*(.6+swell)*f*f;
    return vec3((sweep+flutter)*f, .031*sin(t*1.82+phase)*f+flutter,
                (.34*sweep+.044*sin(t*1.16+phase))*f-flutter);
  }`

function bindWind(mat,time,mode){
  mat.customProgramCacheKey=()=> 'spring-'+mode
  mat.onBeforeCompile=shader=>{
    shader.uniforms.springTime=time
    shader.vertexShader=bending+'\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed+=bendBranch(position,flex);
    `)
    if(mode==='bloom'){
      // Open Yoshino petals are nearly white. Leave the red calyces, buds
      // and the dark twig itself intact rather than whitening the whole map.
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        float petalY=dot(diffuseColor.rgb,vec3(.26,.61,.13));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(petalY),.61*smoothstep(.17,.48,petalY));
      `)
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        outgoingLight=outgoingLight*.90+diffuseColor.rgb*vec3(.192,.180,.212);
        if(length(vViewPosition)<.83)discard;
        #include <opaque_fragment>
      `)
    }
  }
  return mat
}

function materials(atlas,bark,normal,time){
  const common={vertexColors:true,side:T.DoubleSide}
  const wood=bindWind(new T.MeshStandardMaterial({...common,map:bark,normalMap:normal,
      normalScale:new T.Vector2(.79,.79),roughness:.89} ),time,'wood')
  const sprays=bindWind(new T.MeshLambertMaterial({...common,map:atlas,alphaTest:.52}),time,'bloom')
  const shadow=(map,alphaTest)=>bindWind(new T.MeshDepthMaterial({
    depthPacking:T.RGBADepthPacking,side:T.DoubleSide,map,alphaTest
  }),time,map?'sprayDepth':'limbDepth')
  return {wood,sprays,branchShadow:shadow(null,0),sprayShadow:shadow(atlas,.58)}
}

function batch(){
  const b=new Batch()
  b.flex=[]
  return b
}

const up=V(0,1,0),east=V(1,0,0)
const point=(p,a,h,d)=>V(p.x+Math.cos(a)*d,p.y+h,p.z+Math.sin(a)*d)
const node=(p,r,f)=>({p,r,f})
// Extrude one continuous, tapered ring along a branch axis. Transporting
// the tangent around each bend keeps the bark from changing orientation.
function limb(wood,nodes,sides,seed){
  const {pos,index,normal,rgb,uv,flex}=wood
  let len=seed*3,radial=V(1,0,0)
  const wrap=Math.max(.03,nodes[0].r*tau/1.6)
  if(sides>=7&&nodes.length>2){
    const smooth=[]
    const curve=new T.CatmullRomCurve3(nodes.map(n=>n.p))
    for(let i=0;i<nodes.length-1;i++){
      const a=nodes[i],b=nodes[i+1]
      smooth.push(a,node(curve.getPoint((i+.5)/(nodes.length-1)),(a.r+b.r)*.5,(a.f+b.f)*.5))
    }
    nodes=[...smooth,nodes.at(-1)]
  }
  const N=nodes.length
  for(let i=0;i<N;i++){
    const {p,r,f}=nodes[i]
    if(i)len+=p.distanceTo(nodes[i-1].p)
    const tangent=nodes[Math.min(N-1,i+1)].p.clone().sub(nodes[Math.max(i-1,0)].p).normalize()
    if(Math.abs(radial.dot(tangent))>.96)radial=Math.abs(tangent.y)>.9?east.clone():up.clone()
    const v=tangent.clone().cross(radial).normalize()
    radial.crossVectors(v,tangent).normalize()
    const start=pos.length/3
    for(let j=0;j<=sides;j++){
      const a=j*tau/sides
      const n=radial.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a))
      const radius=r*(1+.082*Math.sin(a*3+seed+len*.72)+.048*Math.cos(a*5+len))
      pos.push(p.x+n.x*radius,p.y+n.y*radius,p.z+n.z*radius)
      normal.push(n.x,n.y,n.z)
      uv.push(seed+j/sides*wrap,len/1.6)
      flex.push(f)
      const tone=(.92+.27*seed)*(i===0&&r>.24?.54:1)
      rgb.push(tone,tone*.92,tone*.90)
      if(i&&j){
        const k=start+j,q=k-sides-1
        index.push(q-1,q,k-1,k-1,q,k)
      }
    }
  }
}

// A branchlet starts at the actual cut end of one of four botanical
// sprays. Roll about the stem and vary droop independently of its spread.
const starts=[.489,.31,.473,.367]
function spray(b,p,dir,roll,size,part,color,flex){
  const u=V().crossVectors(dir,Math.abs(dir.y)>.97?east:up).normalize().applyAxisAngle(dir,roll)
  const v=V().crossVectors(dir,u).normalize()
  const across=size*(part===1?.96:1.04)
  const root=starts[part]
  const u0=(part%2)*.5+.003,v0=part<2?.501:.002
  const k=b.pos.length/3
  // Curve the spray around its midrib. Curved normals avoid a hard
  // lighting seam when a stem turns edge-on to the camera.
  for(let j=0;j<2;j++)for(let i=0;i<3;i++){
    const lat=i*.5-root
    const q=p.clone().addScaledVector(u,lat*across).addScaledVector(dir,size*j)
      .addScaledVector(v,(lat*lat*.42+j*.024)*size)
    b.pos.push(q.x,q.y,q.z)
    const normal=v.clone().addScaledVector(u,-lat*.84).normalize()
    b.normal.push(normal.x,normal.y,normal.z)
    b.uv.push(u0+.247*i,v0+.496*j)
    b.rgb.push(color.r,color.g,color.b)
    b.flex.push(flex+j*.34)
  }
  b.index.push(k,k+1,k+3,k+1,k+4,k+3,k+1,k+2,k+4,k+2,k+5,k+4)
}

function populate(tree,wood,flowers,r){
  const [x,y,z,H,lean]=tree,base=V(x,y-.19,z),width=H*.036*(.81+r()*.28)
  const bank=Math.abs(z)<42&&Math.abs(x)<13
  const angle=r()*tau,shade=r()
  const tint=new T.Color().setRGB(1.05,.855+.205*shade,.97+.13*shade)
  const breadth=.94+.23*Math.sin(angle*2.37)**2
  const trunkA=point(base,angle,.083*H,.10)
  const trunkB=point(base,angle+.94,.169*H,.19)
  trunkB.x+=lean*.208
  const crown=point(trunkB,angle+2,.096*H,.217)
  crown.x+=lean*.13
  const trunk=[node(base,width*1.56,0),node(base.clone().lerp(trunkA,.5),width*1.12,0),
    node(trunkA,width*.98,.002),node(trunkB,width*.78,.005),node(crown,width*.55,.018)]
  limb(wood,trunk,11,r())
  // Root flare and small areas of exposed root.
  for(let i=0;i<5;i++){
    const a=angle+i*1.256+r()*.32
    const n=point(base,a,.146,width*1.48)
    limb(wood,[node(trunkA.clone().lerp(base,.39),width*.53,0),node(n,width*.37,0),
      node(point(n,a+.27,-.226,width*1.89),.008,0)],6,r())
  }
  const limbs=5+Math.floor(r()*2)
  for(let i=0;i<limbs;i++){
    const a=angle+i*2.399+r()*.54,f=i/limbs
    const low=i<=1,join=low?trunk[3]:trunk[4]
    const len=H*(.425-.25*f)*(.83+.30*r())*breadth
    const elbow=point(join.p,a-.43+r()*.86,H*(.124+.037*r()),len*.30)
    const mid=point(elbow,a+.34,H*(.10+.072*f),len*.33)
    const end=point(base,a,H*(.45+f*.288+.054*r()),len*.82)
    end.x+=lean*.7;mid.x+=lean*.14
    if(bank){mid.y+=.62;end.y+=.69}
    if(low&&end.y<y+3.05)end.y=y+3.05
    const arm=[join,node(elbow,width*.366,.06),node(mid,width*.255,.125),node(end,width*.117,.25)]
    limb(wood,[node(join.p,width*.485,join.f),...arm.slice(1)],7,r())
    // Successive asymmetric secondary limbs fan out and finish in small,
    // upturned fruiting twigs. Leave negative space between the layers.
    for(let l=0;l<4;l++){
      const axis=a+(l<2?(l?1.19:-1.23):l===2?-.55:.49)+r()*.56-.28
      const start=arm[l===0?1:l===3?3:2]
      const span=H*(.12+r()*.116)
      const rise=H*(.018+r()*.181+.042*Math.sin(axis*2.5))
      const bend=point(start.p,axis+.26,rise*.33,span*.40)
      const outer=point(start.p,axis,rise,span)
      if(bank){bend.y+=.45;outer.y+=.72}
      const side=[node(start.p,width*.145,start.f),node(bend,width*.108,.29),node(outer,width*.053,.48)]
      limb(wood,side,5,r())
      for(let q=0;q<5;q++){
        const parent=q<2?side[1]:side[2]
        const az=axis+(q%2?-1:1)*(.33+r()*1.27)
        const d=.46+r()*.66
        const h=q===4?.74+r()*.36:(r()-.38)*1.155
        const p1=point(parent.p,az-.27,h*.62+.084,d*.47)
        const p2=point(parent.p,az,h,d)
        p2.y=Math.max(p2.y,y+2.62)
        const fork=[node(parent.p,.018,parent.f),node(p1,.011,.59),node(p2,.0036,.775)]
        limb(wood,fork,4,r())
        const brightness=(.34+1.01*clamp((p2.y-y)/H,0,1)+.17*Math.cos(az+.55))*(.81+r()*.36)
        const color=tint.clone().multiplyScalar(brightness)
        // Flowering is strongest on the illuminated outer fans. Keep a
        // few sparse, visible twigs and gaps near each branch crotch.
        const density=.91+.115*Math.sin(az*2.76+shade*4)+.045*q
        for(let j=0;j<9;j++){
          const a1=az+j*2.4
          const from=j<3?parent.p:p1,to=j<3?p1:p2,along=j<3?.225+j*.3:(j-2)/6
          const root=from.clone().lerp(to,along)
          const lift=(r()-.23)*1.38
          const axis=V(Math.cos(a1),lift,Math.sin(a1)).normalize()
          const part=r()<.47?0:r()<.57?2:r()<.64?1:3
          const roll=r()*Math.PI,size=(.355+.34*r())*density
          if(j===0&&density<1.015||j<3&&q===0)continue
          spray(flowers,root,axis,roll,size,part,color,
            mix(j<3?parent.f:.59,j<3?.59:.775,along))
        }
      }
    }
  }
}

// Individual flowers for low, reachable twigs: five cupped petals, a
// notched rim and a small golden centre. Geometry is shared by all blooms.
function corolla(){
  const pos=[],rgb=[],idx=[]
  for(let j=0;j<5;j++){
    const a=j*tau/5,c=Math.cos(a),s=Math.sin(a),base=pos.length/3
    for(const [h,w,d] of [[0,0,0],[.44,-.35,.15],[.44,0,.04],[.44,.35,.15],
      [.77,-.4,.29],[.96,-.19,.32],[.88,0,.19],[.96,.19,.32],[.77,.4,.29]]){
      pos.push(c*h-s*w,s*h+c*w,d)
      rgb.push(1.12,.21+.85*Math.sqrt(h),.37+.72*Math.sqrt(h))
    }
    for(const v of [0,1,2,0,2,3,1,4,2,2,4,5,2,5,6,2,6,7,2,7,8,2,8,3])idx.push(base+v)
    pos.push(.08*c,.08*s,.015,.244*c-.042*s,.244*s+.042*c,.384,
      .244*c+.042*s,.244*s-.042*c,.384)
    rgb.push(1,.64,.26,1.5,1.2,.37,1.45,1,.33)
    idx.push(base+9,base+10,base+11)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(idx);geo.computeVertexNormals()
  return geo
}
function floweringSpur(wood,flowers,blooms,start,end,r){
  const length=start.distanceTo(end)
  const thick=length>6.5
  const arc=t=>start.clone().lerp(end,t).add(V((thick?.46:.22)*Math.sin(t*6)+.067*Math.sin(t*17),
    Math.sin(t*Math.PI)*(thick?2.22:.75)+.11*Math.sin(t*14),.21*Math.sin(t*9)))
  const branch=[]
  for(let j=0;j<=12;j++){
    const t=j/12
    branch.push(node(arc(t),(thick?.166:.082)*(1-t)**1.3+.005,t*.68))
  }
  limb(wood,branch,7,r())
  // Boughs extending over the water split repeatedly before the last
  // bend. Spread these lateral fans asymmetrically across the skyline.
  if(thick)for(let j=3;j<13;j++){
    const a=(j%2?.18:Math.PI+.12)+.91*(r()-.5),root=branch[j]
    const reach=.7+r()*1.83
    const mid=point(root.p,a+.42,.18+.4*r(),reach*.51)
    const head=point(mid,a-.18,r()*1.03-.68,reach*.44)
    limb(wood,[node(root.p,.033,root.f),node(mid,.019,.62),node(head,.007,.75)],5,r())
    for(let k=0;k<7;k++){
      const angle=a+2.399*k,u=angle+.37
      const origin=k<2?root.p.clone().lerp(mid,.38+k*.47):mid.clone().lerp(head,(k-2)/4)
      const blend=k<2?mix(root.f,.62,.38+k*.47):mix(.62,.75,(k-2)/4)
      const knot=point(origin,u,.06+r()*.28,.38)
      const tip=point(knot,angle,r()-.52,.17+.43*r())
      limb(wood,[node(origin,.012,blend),node(knot,.006,.84),node(tip,.002,.93)],4,r())
      for(let l=0;l<12;l++){
        const az=angle+2.4*l
        const pos=l<4?origin.clone().lerp(knot,(l+1)/4):knot.clone().lerp(tip,(l-3)/8)
        const f=l<4?mix(blend,.84,(l+1)/4):mix(.84,.93,(l-3)/8)
        spray(flowers,pos,V(Math.cos(az),r()*1.74-.69,Math.sin(az)).normalize(),r()*Math.PI,
          .35+r()*.32,r()<.5?0:Math.floor(r()*4),new T.Color(1.11,1.01,1.06).multiplyScalar(.76+r()*.41),f)
      }
    }
  }
  for(let j=2;j<=12;j++){
    const n=branch[j],a=j*2.39
    const k=point(n.p,a,.24-r()*.57,.33+r()*.43)
    const tip=point(k,a+.38,.22-r()*.52,.15+r()*.44)
    limb(wood,[node(n.p,.014,n.f),node(k,.007,.73),node(tip,.002,.88)],4,r())
    for(let m=0;m<7;m++){
      const u=m/6,b=m*2.399+a
      const origin=k.clone().lerp(tip,u)
      const axis=V(Math.cos(b),r()-.35,Math.sin(b)).normalize()
      const w=.73+.15*u
      spray(flowers,origin,axis,r()*Math.PI,.255+r()*.285,Math.floor(r()*4),
        new T.Color(1.09,.97,1.04),w)
      if(m%2)continue
      const bud=origin.clone().addScaledVector(axis,.092)
      limb(wood,[node(origin,.0024,w),node(bud,.0014,w+.065)],3,r())
      for(let i=0;i<5;i++){
        const d=V(Math.cos(i*2.46+a),r()*1.93-.92,Math.sin(i*2.46+a)).normalize().addScaledVector(axis,.7).normalize()
        blooms.push([bud.clone().addScaledVector(d,.027),d,.015+r()*.012,w+.065])
      }
    }
  }
}

function showBlooms(scene,positions,time){
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})
  mat.onBeforeCompile=s=>{
    s.uniforms.springTime=time
    s.vertexShader=bending+'\n'+s.vertexShader.replace('#include <project_vertex>',`
      vec4 mvPosition = instanceMatrix*vec4(transformed,1.);
      mvPosition.xyz+=bendBranch(mvPosition.xyz,flex);
      mvPosition=modelViewMatrix*mvPosition;
      gl_Position=projectionMatrix*mvPosition;
    `)
  }
  const geo=corolla(),instance=new T.InstancedMesh(geo,mat,positions.length)
  const attr=new T.InstancedBufferAttribute(new Float32Array(positions.length),1)
  geo.setAttribute('flex',attr)
  const forward=V(0,0,1),matrix=new T.Matrix4(),rot=new T.Quaternion()
  positions.forEach(([p,dir,size,f],i)=>{
    rot.setFromUnitVectors(forward,dir)
    instance.setMatrixAt(i,matrix.compose(p,rot,V(size,size,size)))
    attr.setX(i,f)
  })
  instance.name='五瓣早樱 · 低枝'
  scene.add(instance)
  instance.computeBoundingSphere()
  return instance
}

export function cherryGrove(scene,trees,textures,wind){
  const {atlas,bark,normal}=textures
  const mats=materials(atlas,bark,normal,wind)
  const groups=new Map(),detail=[],canopies=[]
  // Spatial batches are independently frustum culled; the distant hillside
  // uses the existing lower-resolution trees rather than these fine sprouts.
  for(const tree of trees){
    const [x,,z]=tree,id=Math.floor((x+14)/27)+':'+Math.floor(z/27)
    if(!groups.has(id))groups.set(id,[])
    groups.get(id).push(tree)
  }
  function finish(b,mat,shadow,label){
    const m=b.build(mat)
    m.geometry.setAttribute('flex',new T.Float32BufferAttribute(b.flex,1))
    m.customDepthMaterial=shadow
    m.geometry.computeBoundingSphere()
    m.geometry.boundingSphere.radius+=.48
    m.name=label
    canopies.push(m)
    scene.add(m)
  }
  for(const list of groups.values()){
    const wood=batch(),flowers=batch()
    for(const tree of list){
      const [x,,z]=tree
      populate(tree,wood,flowers,random(Math.round(x*19543+z*98438)+31745))
    }
    finish(wood,mats.wood,mats.branchShadow,'樱花 · 曲枝与树皮')
    finish(flowers,mats.sprays,mats.sprayShadow,'樱花 · 着花枝')
  }
  const spurs=[
    [[.65,3.31,13.5],[2.82,8.03,2.59]], [[.65,3.31,13.5],[1.17,5.54,8.75]], [[-4.63,3.04,12],[-3.16,8.59,5.39]],
    [[-4.63,3.04,12],[-6.46,8.28,5.41]], [[-4.63,3.04,12],[-4.26,4.95,8.32]],
    [[1.38,3.18,-12.88],[3.17,6.55,-5.81]], [[6.36,3.1,-15],[6.26,6.98,-6.83]],
    [[.61,3.19,13.5],[.52,4.39,16.4]],
    [[1,3.76,26],[-.98,4.19,22.08]], [[7.43,3,-30],[4.82,4.97,-29.39]],
    [[31.6,3.04,-48.51],[32.77,4.71,-51.63]], [[6,3.11,61.9],[3.74,4.44,65.08]],
    [[731,0,103],[735.12,2.98,106.28]],[[746.7,0,105],[741.49,3.07,104.32]]
  ]
  const s=random(123075)
  for(const [from,to] of spurs){
    const host=trees.find(([x,,z])=>Math.hypot(from[0]-x,from[2]-z)<.65)
    if(!host)continue
    const [x,y,z,H,lean]=host
    const wood=batch(),flowers=batch(),blooms=[]
    // Grow through the trunk at a point just below its first crotch.
    const r=random(Math.round(x*19543+z*98438)+31745)
    r()
    const start=point(V(x,y-.19,z),r()*tau+.94,.169*H,.19)
    start.x+=lean*.208
    const end=V(...to)
    if(!from[1])end.y+=y
    floweringSpur(wood,flowers,blooms,start,end,s)
    finish(wood,mats.wood,mats.branchShadow,'樱花 · 探水斜枝')
    finish(flowers,mats.sprays,mats.sprayShadow,'樱花 · 枝梢')
    detail.push(showBlooms(scene,blooms,wind))
  }
  return camera=>{
    for(const tree of canopies){
      const {center,radius}=tree.geometry.boundingSphere
      tree.visible=center.distanceToSquared(camera.position)<(390+radius)**2
    }
    for(const cluster of detail)
      cluster.visible=cluster.boundingSphere.center.distanceToSquared(camera.position)<22*22
  }
}
