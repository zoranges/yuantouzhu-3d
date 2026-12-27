import * as T from 'three'
import {Batch,V,mix,tau,random,tint,texturedMaterial} from './geometry.js'
import {clamp} from './geo.js'

// One material for dressed stone, ledges and loose fragments. The moisture
// boundary follows a common lake datum even where adjacent rocks are tilted.
function shorelineStone(stoneMap){
  const mat=texturedMaterial(.87,stoneMap),base=mat.onBeforeCompile
  mat.customProgramCacheKey=()=>stoneMap?'shorestone-1':'shorestone-plain'
  mat.onBeforeCompile=s=>{
    base(s)
    s.fragmentShader=s.fragmentShader.replace('#include <alphamap_fragment>',`
      vec2 shoreUV=coord.xz+vec2(.51,.93)*coord.y;
      float fleck=texture2D(grainMap,shoreUV*.032).r;
      float stain=texture2D(grainMap,shoreUV*.0042).r;
      float level=coord.y+(fleck-.5)*.075+(stain-.5)*.122;
      float damp=1.-smoothstep(.19,.46,level);
      float mark=1.-smoothstep(.016,.047,abs(level-.327));
      // Cool the dressed revetment before adding the green patina. Keep
      // the warmer bedding at the lighthouse on the south-west headland.
      float revetment=smoothstep(-120.,-105.,coord.x)*(1.-smoothstep(65.,76.,coord.z));
      float gray=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
      diffuseColor.rgb=mix(diffuseColor.rgb,gray*vec3(.98,1.,1.043),.44*revetment);
      vec3 moss=vec3(.41,.54,.23)*(.6+.73*fleck);
      float cover=smoothstep(.61,.94,stain*.81+fleck*.19);
      diffuseColor.rgb*=mix(vec3(1.),moss,cover*(.79-.44*smoothstep(.5,1.8,level)));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.64,.71,.66),damp);
      diffuseColor.rgb+=vec3(.102,.089,.064)*mark*(.48+fleck);
      // Broken bedding traces on the exposed south-west point.
      float bed=coord.y*6.32+coord.x*.92-coord.z*.33+stain*.22+fleck*.081;
      float seam=1.-smoothstep(.026,.082+fwidth(bed),abs(fract(bed)-.5));
      diffuseColor.rgb*=1.-.225*seam*(1.-smoothstep(.08,.45,fwidth(bed)))
                          *(1.-smoothstep(-133.,-111.,coord.x))*smoothstep(64.,82.,coord.z);
      #include <alphamap_fragment>`)
  }
  return mat
}

const normal=V(),edge=V()
function triangle(batch,a,b,c,color){
  const first=batch.pos.length/3
  normal.subVectors(b,a).cross(edge.subVectors(c,a)).normalize()
  for(const p of [a,b,c]){
    batch.pos.push(p.x,p.y,p.z)
    batch.normal.push(normal.x,normal.y,normal.z)
    batch.rgb.push(color.r,color.g,color.b)
  }
  batch.index.push(first,first+1,first+2)
}

// Coarse polygonal paving at the beacon. Clip irregular Voronoi cells
// against the perimeter and leave narrow recessed mortar joints.
function terrace(stone,ground){
  const rng=random(335),outline=[[-6,-2],[-3.8,-5.3],[2,-4.8],[5,-2.2],[5.3,2],[2.6,4.8],[-4.5,4.3]]
  const y=ground(-133,90)
  const p=(x,z,h=0)=>V(-133+x,y+h,90+z)
  for(let i=1;i<outline.length-1;i++)
    triangle(stone,p(...outline[0],.005),p(...outline[i],.005),p(...outline[i+1],.005),tint(0x676259,1))
  const seeds=[]
  for(let j=-7;j<=7;j++)for(let i=-8;i<=7;i++)seeds.push([i*.9+rng()*.64,j*.89+rng()*.72])
  for(const [x,z] of seeds){
    let poly=outline
    for(const [u,v] of seeds){
      const dx=u-x,dz=v-z
      if((!dx&&!dz)||Math.abs(dx)>2.4||Math.abs(dz)>2.4)continue
      const dist=(a,b)=>(x+.5*dx-a)*dx+(z+.5*dz-b)*dz
      const cut=[]
      for(let i=0;i<poly.length;i++){
        const a=poly[i],b=poly[(i+1)%poly.length],d=dist(...a),e=dist(...b)
        if(d>=0)cut.push(a)
        if((d>=0)!==(e>=0))cut.push([mix(a[0],b[0],d/(d-e)),mix(a[1],b[1],d/(d-e))])
      }
      poly=cut
      if(poly.length<3)break
    }
    if(poly.length<3)continue
    const c=tint(rng()>.5?0xbeb6a7:0xb3ab9e,.77+rng()*.20),h=.016+.007*rng()
    const top=poly.map(([u,v])=>p(mix(u,x,.016),mix(v,z,.016),h))
    for(let i=1;i<top.length-1;i++)triangle(stone,top[0],top[i],top[i+1],c)
    for(let i=0;i<top.length;i++){
      const j=(i+1)%top.length
      stone.quad(top[i],top[j],p(...poly[j],-.05),p(...poly[i],-.05),tint(c,.64))
    }
  }
}

export function addShore(scene,terrain,map,stoneMap,trails,pierDecks,foliage){
  const stone=new Batch(),plants=new Batch(),leaves=new Batch(),rng=random(9587)
  const ground=terrain.surface??terrain.height
  const pick=colors=>colors[Math.floor(rng()*colors.length)]
  const c=Math.cos(1.357),s=Math.sin(1.357)
  const arch=(x,z,r=0)=>Math.abs(x*c-z*s)<4.22+r&&Math.abs(x*s+z*c)<10+r
  const pier=(x,z,r)=>pierDecks.some(p=>x>=p.minX-r&&x<=p.maxX+r&&z>=p.minZ-r&&z<=p.maxZ+r)
  const clear=(x,z,r)=>!arch(x,z,r)&&!trails.nearTrail(x,z,r)&&!pier(x,z,r)
  const earth=[0x98765b,0x9b836e,0x705b50,0xa68261,0x826755,0x8d7058]
  const garden=[0x837d6f,0x989181,0x66675e,0x9c927f,0xa99b87,0x807568]

  // Rough split faces on a common dipping plane. A second recessed tier
  // gives large shelves a shadowed joint, rather than scaling a round mesh.
  function slab(x,z,y,w,d,h,angle,rock,layered=false){
    const ca=Math.cos(angle),sa=Math.sin(angle)
    const cut=.14+.24*rng(),tilt=layered?.12:.24*(rng()-.5)
    const polygon=[[-1,-.64],[-.63,-1],[.74,-.88],[1,-cut],[.88,.71],[.15,1],[-.85,.66]]
    const corners=polygon.map(([u,v])=>[u*w*(.79+rng()*.32),v*d*(.81+rng()*.29)])
    const color=tint(rock,.76+rng()*.38),height=h*(.05+rng()*.11)
    const ring=(k,t,noise)=>corners.map(([u,v])=>{
      const f=k*(1+noise*(rng()-.5))
      const dx=(ca*u-sa*v)*f,dz=(sa*u+ca*v)*f
      return V(x+dx,y+t*h+tilt*(dz*.34-dx)+height*(rng()-.5),z+dz)
    })
    const side=(lo,hi,shade)=>{
      for(let i=0;i<lo.length;i++){
        const j=(i+1)%lo.length
        stone.quad(lo[i],hi[i],hi[j],lo[j],tint(color,shade*(.8+rng()*.28)))
      }
    }
    let base=ring(1,0,.13)
    if(layered){
      const edge=ring(.99,.48,.19),split=ring(.88,.49,.10),lip=ring(.97,.56,.09)
      side(base,edge,.83);side(edge,split,.61);side(split,lip,.43)
      base=lip
    }
    const rim=ring(.91,.84,.21),cap=ring(.73,.98,.29)
    side(base,rim,.88);side(rim,cap,1.02)
    const top=V(x+.07*w,y+h,z-.11*d)
    for(let i=0;i<cap.length;i++)triangle(stone,top,cap[i],cap[(i+1)%cap.length],tint(color,1.04+.084*rng()))
  }

  // Rushes form small fans rooted in crevices, leaving gaps between patches.
  function sedge(x,y,z,size){
    const hue=pick([0x657734,0x7d8039,0x53733e,0x849143])
    for(let i=0;i<9;i++){
      const a=i*2.4+rng()*.54,co=Math.cos(a),si=Math.sin(a)
      const width=size*(.016+rng()*.034),reach=size*(.21+.42*rng())
      const blade=(t,h,k)=>V(x+co*t*reach-si*k*width,y+size*h,z+si*t*reach+co*k*width)
      const bend=.39+.36*rng()
      const left=blade(.39,bend,-.76),right=blade(.39,bend,.76)
      const green=tint(hue,.65+.59*rng())
      plants.quad(blade(.08,-.13,-1),blade(.08,-.13,1),right,left,tint(green,.63))
      triangle(plants,left,right,blade(1,bend+.42*rng()-.10,0),green)
    }
  }
  // Sample the existing green crown quadrant only. Staggered foliage hangs
  // over the coping without forming a continuous clipped hedge.
  function scrub(x,y,z,size,drop=false){
    if(!foliage)return
    const n=drop?5:9
    for(let i=0;i<n;i++){
      const a=rng()*tau,r=size*(.12+rng()*.38),w=size*(.48+rng()*.54)
      const centre=V(x+Math.cos(a)*r,y+size*(drop?-.16+rng()*.39:.24+.45*rng()),z+Math.sin(a)*r)
      const u=V(Math.cos(i*2.4),0,Math.sin(i*2.4)).multiplyScalar(w*.74)
      const v=V(-Math.sin(i*2.4)*.54,(drop?.94:1)*(i%3?.86:.34),Math.cos(i*2.4)*.54).multiplyScalar(w*.66)
      const corner=(k,j)=>centre.clone().addScaledVector(u,k).addScaledVector(v,j)
      const shade=tint(drop?0x91a954:0x9aaa65,.55+rng()*.48)
      leaves.quad(corner(-1,-1),corner(1,-1),corner(1,1),corner(-1,1),shade,
        [.509,.529,.991,.529,.991,.994,.509,.994])
    }
  }

  // A battered masonry return closes each of the four exposed ends of
  // the dyke against the bridge. Its foot is below lake level and clears
  // the 3.48 m intrados radius. The upper courses step back to the coping.
  function abutment(end){
    const along=end.x*c-end.z*s,across=end.x*s+end.z*c
    if(Math.abs(along)>4.32||Math.abs(across)>7)return
    const side=Math.sign(along),bank=Math.sign(across)
    const outer=Math.abs(across),back=Math.abs(along)+.16
    const rng=random(807+8*side+bank),levels=[-.47,.16,.43,.73,1.03,1.293,1.408]
    const pos=(u,v,y)=>V(side*u*c+bank*v*s,y,-side*u*s+bank*v*c)
    for(let j=1;j<levels.length;j++){
      const lo=levels[j-1],hi=levels[j],cap=j===levels.length-1
      const foot=3.496+(cap?.316:(j-1)*.079)
      const edge=outer+.154+(cap?.024:(6-j)*.035)
      const tone=tint(cap?0xbaaf98:0xaea18c,.83+rng()*.22)
      // Broad bonded stones on the return, with a small worn arris.
      const n=cap?1:j%2?2:3
      for(let k=0;k<n;k++){
        const a=mix(1.73,edge,k/n),b=mix(1.73,edge,(k+1)/n)
        const offset=foot+.018*rng()
        const stoneColor=tint(tone,.88+.23*rng())
        const A=pos(offset,a,lo),B=pos(offset,b,lo),C=pos(offset,b,hi-.02),D=pos(offset,a,hi-.02)
        const E=pos(offset+.027,a,hi),F=pos(offset+.027,b,hi)
        stone.quad(A,B,C,D,stoneColor)
        stone.quad(D,C,F,E,tint(stoneColor,1.14))
        stone.quad(E,F,pos(back,b,hi),pos(back,a,hi),tone)
        stone.quad(B,pos(back,b,lo),pos(back,b,hi-.02),C,tint(stoneColor,.96))
        stone.quad(C,pos(back,b,hi-.02),pos(back,b,hi),F,tint(stoneColor,1.1))
      }
    }
  }

  // Retaining masonry with recessed pointing, staggered courses and
  // longer capstones. Positive local depth is towards open water.
  function wall(len,at){
    const top=1.31
    const end0=at(0,0,top),end1=at(len,0,top)
    abutment(end0);abutment(end1)
    stone.quad(at(0,0,-.47),end0,end1,at(len,0,-.47),0x57534a)
    for(const t of [0,len]){
      stone.quad(at(t,0,-.47),at(t,-1.68,-.47),at(t,-1.68,top),at(t,0,top),0x837966)
    }
    for(let row=0;row<4;row++){
      const lo=-.205+row*.38,hi=lo+.37
      let a=0
      while(a<len-.006){
        let b=Math.min(len,a+.56+rng()*.88)
        if(len-b<.32)b=len
        const off=.045+rng()*.064
        const p=at(a+.006,off,lo+.008*rng()),q=at(b-.006,off,lo+.008*rng())
        const u=at(a+.018,off,hi-.028*rng()),v=at(b-.019,off,hi-.028*rng())
        const col=tint(pick(garden),.73+.3*rng())
        stone.quad(p,q,v,u,col)
        stone.quad(u,v,at(b,0,hi+.008),at(a,0,hi+.008),tint(col,1.18))
        stone.quad(p,u,at(a,0,hi),at(a,0,lo),tint(col,.67))
        stone.quad(v,q,at(b,0,lo),at(b,0,hi),tint(col,.67))
        a=b
      }
    }
    const n=Math.ceil(len/1.55)
    for(let i=0;i<n;i++){
      const a=i*len/n,b=(i+1)*len/n,h=1.415+rng()*.018
      const col=tint(0xb3a893,.75+rng()*.20)
      stone.quad(at(a,.145,top-.032),at(b,.145,top-.032),at(b,.145,h-.025),at(a,.145,h-.025),tint(col,.81))
      stone.quad(at(a,.145,h-.025),at(b,.145,h-.025),at(b-.008,.12,h),at(a+.008,.12,h),col)
      stone.quad(at(a+.008,.12,h),at(b-.008,.12,h),at(b-.008,-1.73,h),at(a+.008,-1.73,h),col)
    }
  }

  // park.json rings run with water on their left in the east/south frame.
  // Reserve the entire vault opening, not just a gap along the world Z axis.
  for(const poly of map.shore)for(const [hole,ring] of poly.entries())for(let j=1;j<ring.length;j++){
    const [x,z]=ring[j-1],[u,v]=ring[j]
    if(x>185||x< -181||z>160||z< -158)continue
    const len=Math.hypot(x-u,z-v),dx=(u-x)/len,dz=(v-z)/len
    if(len<.1||len>150)continue
    let a=0,b=len
    while(a<b&&arch(x+a*dx,z+a*dz))a+=.08
    while(a<b&&arch(x+b*dx,z+b*dz))b-=.08
    if(b-a<.15)continue
    const at=(t,q,y=0)=>V(x+(t+a)*dx-q*dz,y,z+(t+a)*dz+q*dx)
    const middle=at((b-a)*.5,0)
    const point=middle.x< -120&&middle.z>61&&middle.z<123
    const formal=!hole&&!point&&middle.z<71&&middle.x<85
    const pond=!!hole
    if(formal)wall(b-a,at)
    for(let t=rng()*.4;t<b-a;){
      const p=at(t,.05)
      if(!formal&&!pier(p.x,p.z,.3)){
        const k=(point?1.08:pond?.43:.6)*(1.02+1.28*rng()**2)
        if(clear(p.x,p.z,k*1.25)){
          const angle=point?.22+rng()*.26:Math.atan2(dz,dx)+.72*(rng()-.5)
          const col=pick(point?earth:garden)
          slab(p.x,p.z,-.64,k*1.31,k,.99+.62*k+rng()*.43,angle,col,point||rng()<.3)
          if(rng()<.62){
            const toe=at(t+k*.27,k*.98)
            slab(toe.x,toe.z,-.48,k*.69,k*.58,.54+.48*rng(),angle+.22,col)
          }
        }
        t+=k*(.74+.88*rng())
      }else t+=.86
    }
    for(let t=rng()*4;t<b-a;t+=1.3+rng()*5.6){
      const p=at(t,-1.4)
      if(!clear(p.x,p.z,1.22))continue
      if(formal&&Math.abs(p.x)<15&&Math.abs(p.z)<33&&rng()<.72)continue
      const size=.51+rng()*(point?1.16:.78)
      scrub(p.x,Math.max(ground(p.x,p.z),1.2),p.z,size)
      if(pond||formal&&rng()<.46){
        const vine=at(t,.04)
        scrub(vine.x,1.34,vine.z,size*.76,true)
      }
      for(let i=0;i<4;i++){
        const foot=at(t+rng()-.5,-.98-.86*rng()),y=ground(foot.x,foot.z)
        if(y<.25||!clear(foot.x,foot.z,.36))continue
        sedge(foot.x,formal?Math.max(y,1.42):y,foot.z,.28+rng()*.47)
      }
    }
  }

  terrace(stone,ground)
  // Broken beds step down from the lighthouse terrace towards open lake.
  // The west-facing ledges share a dip; offsets and cracks interrupt it.
  for(let i=0;i<168;i++){
    const x=-159+rng()*25,z=76+rng()*31
    if(!clear(x,z,2.3)||Math.hypot((x+133)*.9,z-90)<6.9)continue
    const h=ground(x,z)
    if(h< -2.5)continue
    const size=.42+1.55*rng(),angle=.24+.39*rng()
    const groundY=Math.max(-.49,h-.54)
    slab(x,z,groundY,size*1.35,size*.78,.65+size*.3,angle,pick(earth),size>1)
    if(rng()>.56)sedge(x+.2,groundY+.68,z+.1,.27+.46*rng())
  }
  for(const [x,z,size] of [[-139.5,88,1.1],[-138,94.5,1.2],[-135,95,.72],[-137.7,86,.61],[-129.8,95.2,.9]]){
    if(!clear(x,z,size))continue
    slab(x,z,ground(x,z)-.19,size,.56*size,.48+.32*rng(),.28,pick(earth),true)
    scrub(x-.44,ground(x,z),z+.46,size)
  }
  // Small multi-stemmed shrubs on the flanks of the headland, leaving the
  // line of sight between the water, lantern and viewing platform open.
  for(const [x,z,h] of [[-141,99,2.5],[-138,101,3.1],[-131,99,2.2],
    [-145,96,1.9],[-137,79,2.9],[-134.4,76.5,3.3],[-147,88,1.5]]){
    if(!clear(x,z,2.5))continue
    const base=V(x,ground(x,z)-.09,z)
    for(let i=0;i<5;i++){
      const a=i*2.4+rng()*.51
      const fork=base.clone().add(V(Math.cos(a)*.38,.36*h,Math.sin(a)*.38))
      const end=base.clone().add(V(Math.cos(a)*h*.52,h*(.57+.22*rng()),Math.sin(a)*h*.53))
      plants.beam(base,fork,.069,0x594539,5,.71)
      plants.beam(fork,end,.047,0x675443,4,.27)
      scrub(end.x,end.y-.32,end.z,h*(.42+rng()*.27))
    }
  }
  function add(batch,mat,name,casts=false){
    if(!batch.pos.length)return
    const mesh=batch.build(mat,casts)
    mesh.receiveShadow=true;mesh.name=name
    scene.add(mesh)
  }
  add(stone,shorelineStone(stoneMap),'鼋渚岩滩与湖堤',true)
  add(plants,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),'石隙草丛')
  add(leaves,new T.MeshLambertMaterial({map:foliage,vertexColors:true,side:T.DoubleSide,alphaTest:.5}),'临水灌丛与垂藤')
}
