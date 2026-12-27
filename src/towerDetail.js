import * as T from 'three'
import {Batch,V,tint,mix,random} from './geometry.js'

// Each elevation has its own outward normal (+z locally). Dimensions below
// are in metres. The square plinths keep the original landscape obstacles.
const stone=0xbdb9ab, ash=0x87877d, plaster=0xe4ddd0, brass=0xbe934d
const red=0x93382b, chestnut=0x552d28, recess=0x261e23
const sakura={tile:0x244667,glaze:0x436784,ridge:0x172e46,beam:red,soffit:0xcdbca9}
const palace={tile:0x87413e,glaze:0xa95246,ridge:0x61232b,beam:0xddd4bf,soffit:0xc5b6a0}

function facade(b,group,j){
  const a=j*Math.PI*.5,C=Math.cos(a),S=Math.sin(a)
  const pt=(x,y,z)=>V(C*x+S*z,y,C*z-S*x)
  const box=(x,y,z,w,h,d,color)=>b.box(C*x+S*z,y,C*z-S*x,w,h,d,color,a)
  const band=(x,y,z,w,h,color)=>b.quad(pt(x-w/2,y-h/2,z),pt(x+w/2,y-h/2,z),
    pt(x+w/2,y+h/2,z),pt(x-w/2,y+h/2,z),color)
  function plaque(text,x,y,z,w,h,ink,ground,trim){
    box(x,y,z,w+.12,h+.12,.13,trim)
    if(typeof document==='undefined')return
    const cv=document.createElement('canvas')
    const vertical=h>w
    cv.width=Math.round(640*w/Math.max(w,h))
    cv.height=Math.round(640*h/Math.max(w,h))
    const ctx=cv.getContext('2d'),W=cv.width,H=cv.height
    ctx.fillStyle=ground;ctx.fillRect(0,0,W,H)
    ctx.fillStyle=ctx.strokeStyle=ink;ctx.lineWidth=2
    ctx.strokeRect(5,5,W-10,H-10)
    ctx.textAlign='center';ctx.textBaseline='middle'
    const chars=Array.from(text),n=chars.length
    const size=Math.min(vertical?W:H,(vertical?H:W)/n)*.84
    ctx.font='bold '+size+'px KaiTi,STKaiti,serif'
    if(!vertical)chars.reverse()
    chars.forEach((c,i)=>ctx.fillText(c,vertical?W*.5:W*(i+.5)/n,vertical?H*(i+.52)/n:H*.535))
    const tex=new T.CanvasTexture(cv)
    tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshLambertMaterial({map:tex}))
    mesh.position.copy(pt(x,y,z+.071));mesh.rotation.y=a;mesh.receiveShadow=true
    group.add(mesh)
  }
  return {pt,box,band,plaque}
}

// Hipped skirts: curved corners, fitted soffits, fascia, tile pans with a
// raised cover roll, ridge coping and a tapered upturned end on each hip.
function skirt(b,sides,p,rng,y,outer,inner,rise,lift){
  for(const {pt} of sides){
    const surface=(u,t,offset=0)=>{
      const r=mix(outer,inner,t)
      return pt(u*r,y+rise*(.31*t+.69*t*t)+lift*(1-t)**2*u**6+offset,r)
    }
    const n=Math.ceil(outer*6),coarse=5
    for(let i=0;i<n;i++){
      const u=i*2/n-1,v=(i+1)*2/n-1
      const c=tint(p.tile,.84+rng()*.27),highlight=tint(p.glaze,.74+rng()*.32)
      for(let l=0;l<coarse;l++){
        const t=l/coarse,s=(l+1)/coarse
        b.quad(surface(u,t),surface(v,t),surface(v,s),surface(u,s),c)
        const ridge=mix(u,v,.15),r=mix(u,v,.31)
        b.quad(surface(u,t),surface(ridge,t,.049),surface(ridge,s,.049),surface(u,s),highlight)
        b.quad(surface(ridge,t,.049),surface(r,t),surface(r,s),surface(ridge,s,.049),p.ridge)
      }
      b.quad(surface(u,0),surface(v,0),surface(v,0,-.12),surface(u,0,-.12),p.ridge)
      b.quad(surface(u,0,-.12),surface(v,0,-.12),surface(v,0,-.25),surface(u,0,-.25),p.beam)
      const cap=surface(mix(u,v,.16),0,-.046)
      const W=pt(.062,0,0),h=V(0,.062,0)
      cap.add(pt(0,0,.012))
      b.quad(cap.clone().sub(W),cap.clone().sub(h),cap.clone().add(W),cap.clone().add(h),highlight)
    }
    // Follow the same curved profile underneath. A single flat soffit would
    // cut through the concave tile bed midway up the slope and at the hips.
    for(let i=0;i<36;i++){
      const u=i/18-1,v=u+1/18
      for(let l=0;l<coarse;l++){
        const t=l/coarse,s=(l+1)/coarse
        b.quad(surface(u,t,-.25),surface(v,t,-.25),surface(v,s,-.25),surface(u,s,-.25),p.soffit)
      }
      if(i%2===0){
        b.beam(surface(u,0,-.277),surface(u,.36,-.29),.064,p.beam,4)
        b.beam(surface(u,.36,-.29),surface(u,.73,-.29),.064,p.beam,4)
      }
    }
    for(let i=0;i<9;i++){
      const t=i/9,s=(i+1)/9
      b.beam(surface(-1,t,.105),surface(-1,s,.105),.135,p.ridge,6)
      b.beam(surface(-1,t,.215),surface(-1,s,.215),.051,p.glaze,5)
    }
    const tip=surface(-1,0,.126)
    b.beam(tip,tip.clone().add(pt(-.19,.29,.19)),.14,p.ridge,6,.25)
    if(lift>.49)for(let i=1;i<=3;i++){
      const k=surface(-1,.04*i,.24)
      b.post(k.x,k.y,k.z,.086,.12+.03*i,p.ridge,5,.6)
    }
  }
}

// The four intersecting gables above the upper gallery, and the smaller
// pediments in front of the first and second eaves, share this profile.
function gable(b,side,y,z,width,rise,depth,full=false){
  const {pt,box}=side
  const H=u=>y+rise*(1-Math.abs(u))**1.37+.18*Math.abs(u)**7
  const at=(u,t,dy=0)=>pt(u*width,H(u)+dy,z-depth*t*(full?1-Math.abs(u)*.999:1))
  const steps=full?32:18
  for(let i=0;i<steps;i++){
    const u=2*i/steps-1,v=u+2/steps
    b.quad(at(u,0),at(v,0),at(v,1),at(u,1),sakura.tile)
    b.quad(at(u,0),at(v,0),at(v,0,-.17),at(u,0,-.17),sakura.ridge)
    b.quad(at(u,0,-.17),at(v,0,-.17),at(v,0,-.3),at(u,0,-.3),red)
    b.quad(pt(u*width,y-.28,z-.05),pt(v*width,y-.28,z-.05),
      pt(v*width,H(v)-.28,z-.05),pt(u*width,H(u)-.28,z-.05),plaster)
    b.beam(at(u,0,.026),at(u,1,.026),.047,sakura.glaze,5)
    if(full&&Math.abs(u)<.86)box(u*width,(H(u)+y)/2-.27,z-.033,.052,H(u)-y,.05,ash)
  }
  box(0,y-.26,z,2*width,.12,.15,sakura.glaze)
  b.beam(at(0,0,.12),at(0,1,.12),.14,sakura.ridge,6)
  if(full){
    const k=at(0,0,.12)
    b.post(k.x,k.y,k.z,.134,.35,sakura.ridge,6,.5)
    const yy=y+rise*.29
    for(let r=0;r<2;r++){
      const p=i=>pt(Math.sin(i*Math.PI/4)*(.61-.23*r),yy+Math.cos(i*Math.PI/4)*(.54-.19*r),z+.06)
      for(let i=0;i<8;i++)b.beam(p(i),p(i+1),.055,brass,5)
    }
  }
}

function masonry(side,half,top,pitch,width,color){
  const {band}=side
  for(let n=0;n*pitch<top;n++){
    const y=n*pitch
    band(0,y,half+.004,half*2,.024,color)
    for(let x=-half+(n%2?.5:1)*width;x<half-.03;x+=width)
      band(x,y+.5*pitch,half+.005,.021,pitch,color)
  }
}

function balustrade(side,y,r,stonework){
  const {box}=side
  const tone=stonework?stone:brass
  const n=Math.ceil(2*r/(stonework?.59:.52))
  for(let i=0;i<n;i++){
    const thick=stonework?.19:i%4?.043:.087
    box(mix(-r,r,i/n),y+.47,r,thick,.94,thick,tone)
  }
  box(0,y+.945,r,2*r+.16,stonework?.159:.08,stonework?.21:.103,tone)
  box(0,y+(stonework?.17:.66),r,2*r,.075,.089,tone)
}

function sakuraTower(b,sides,radius,rng){
  const base=radius*1.37/Math.SQRT2,core=base-1.66
  b.box(0,-1.23,0,2*base,2.56,2*base,ash)
  b.box(0,.415,-.54,2*base,.87,2*base-1.08,ash)
  for(const s of [-1,1])b.box(s*(base+4.2)*.5,.415,base-.542,base-4.2,.87,1.08,ash)
  for(let i=0;i<6;i++)
    b.box(0,.084+i*.142,base-.09-i*.18,8.4,.162,.184,stone)
  b.box(0,1.94,0,core*2,2.25,core*2,0x434847)
  b.box(0,3.09,0,core*2+.71,.27,core*2+.71,stone)
  for(const side of sides){
    masonry(side,core,3,.265,.72,0x7e817b)
    balustrade(side,3.22,core+.04,true)
  }
  // Dark brick terrace with the front landing and split stone stairs.
  for(const s of [-1,1])for(let i=0;i<15;i++){
    const h=.16*(i+1)
    b.box(s*(3.31+.267*i),.85+h/2,base-.79,.27,h,1.49,stone)
    b.box(s*(3.31+.267*i),1.12+h,base-.092,.269,.56,.187,ash)
  }
  for(let j=0;j<3;j++)sides[0].plaque('臺櫻賞'[j],(j-1)*1.57,2.49,core+.08,.65,.77,'#9b7135','#d9d0bb',stone)
  for(let k=0;k<3;k++){
    const floor=[3.22,8.45,13.15][k],r=[6.07,4.78,3.51][k],outer=[9.01,7.33,5.84][k]
    const y=[7.46,12.21,16.96][k],H=y-floor,wall=r*.61
    b.box(0,floor-.14,0,2*r+1.08,.28,2*r+1.08,plaster)
    b.box(0,y-.35,0,2*r+.5,.27,2*r+.5,red)
    const backing=k===2?3.21:[5.18,3.9][k]
    b.box(0,y+.42,0,2*backing,1.12,2*backing,chestnut)
    // Recessed stairwell, separate from the open, columned gallery.
    b.box(0,floor+H*.5,0,2*wall,H,2*wall,0x534039)
    for(const [j,side] of sides.entries()){
      const {pt,box,band}=side
      if(k)balustrade(side,floor,r+.36,false)
      band(0,floor+H*.45,wall+.01,wall*1.82,H*.78,0x242326)
      for(let i=-6;i<=6;i++)box(i*wall*.14,floor+H*.43,wall+.05,.068,H*.81,.088,0x704435)
      const bays=k===2?3:5
      for(let m=0;m<bays;m++){
        const x=mix(-r,r,m/bays)
        box(x,floor+H*.462,r,.353,H*.924,.353,plaster)
        box(x,floor+.17,r,.445,.34,.445,ash)
        box(x,y-.82,r,.425,.32,.425,0x3b3436)
        box(x,y-.58,r,.68,.18,.55,red)
        box(x,y-.38,r,.82,.19,.72,red)
      }
      box(0,y-.59,r,2*r,.45,.22,0x442328)
      for(let i=-r+.17;i<r-.19;i+=.28){
        const a=pt(i-.11,y-.75,r+.131),q=pt(i+.11,y-.44,r+.131)
        b.beam(a,q,.019,brass,4)
        b.beam(pt(i+.11,y-.75,r+.131),pt(i-.11,y-.44,r+.131),.019,brass,4)
      }
      for(const h of [.28,.847])box(0,y-h,r+.14,r*2+.25,.158,.264,red)
      if(k<2){
        const width=k===0?2.53:2.01
        gable(b,side,y+.19,outer+.27,width,.83,1.38)
        for(const s of [-1,1])box(s*width*.71,y-.365,(outer+r)*.5,.22,.26,outer-r+.29,red)
        if(j===0){
          box(0,y-.48,outer+.05,width*1.44,.96,.47,red)
          side.plaque(k?'惠風和暢':'櫻谷花語',0,y-.48,outer+.34,width*1.28,.89,
            k?'#31281e':'#efbd5d',k?'#eee6d6':'#15253c',chestnut)
          for(const s of [-1,1])box(s*(width*.71),y-.48,outer+.35,.16,1.24,.18,red)
        }
      }
    }
    skirt(b,sides,sakura,rng,y,outer,backing-.10,k===2?1.1:.98,.82)
  }
  b.box(0,18.36,0,6.59,1.1,6.59,chestnut)
  for(const side of sides){
    for(const s of [-1,1])side.box(s*1.69,18.44,3.35,.22,1.26,.22,red)
    side.plaque('賞櫻樓',0,18.36,3.42,2.87,.92,'#332823','#e1d6bb',chestnut)
    gable(b,side,19.53,3.71,3.71,2.46,3.71,true)
  }
  skirt(b,sides,sakura,rng,19.19,4.86,3.46,.57,.85)
  b.post(0,21.94,0,.23,1.36,brass,10,.19)
  b.post(0,22.14,0,.345,.22,brass,10,.61)
}

function lingxiao(b,sides,radius,rng){
  const base=radius*1.37/Math.SQRT2,wall=base-1.55
  const warm=0xd9d0b9,metal=0x997339,sky=0x739aa4
  b.box(0,-1,0,2*base,3.39,2*base,0x858477)
  b.box(0,.77,0,base*2,.19,base*2,stone)
  b.box(0,4.28,0,wall*2,7.08,wall*2,0x737d7a)
  b.box(0,7.87,0,wall*2+.29,.18,wall*2+.29,warm)
  for(const [j,side] of sides.entries()){
    const {box,band}=side
    masonry(side,wall,7.79,.563,1.71,0xb4b5a4)
    if(j){
      for(let i=-2;i<=2;i++){
        box(i*4.1,3.85,wall+.065,2.54,4.87,.17,warm)
        band(i*4.1,3.85,wall+.16,2.13,4.46,0x484448)
        for(let t=-2;t<=2;t++)box(i*4.1+t*.38,3.85,wall+.175,.068,4.51,.084,chestnut)
      }
    }
    // Outer buttresses end in stepped corbels under short tiled caps.
    for(const s of [-1,1]){
      box(s*(wall-.98),8.9,wall-.17,1.92,2.18,.81,warm)
      for(let i=0;i<3;i++)box(s*(wall-.98),9.92+i*.23,wall-.15,2.61-.34*i,.22,1.42-.25*i,palace.tile)
    }
  }
  const {box,band,plaque}=sides[0]
  const portal=wall+.081
  for(let i=-1;i<=1;i++){
    const x=i*3.72
    box(x,2.29,portal,3.71,3.1,.15,0x271719)
    for(const s of [-1,1]){
      box(x+s*.84,2.28,portal+.11,1.59,2.94,.12,0x5c211b)
      for(let k=0;k<5;k++)for(let q=0;q<4;q++)band(x+s*(.32+.34*q),1.31+k*.45,portal+.184,.071,.067,brass)
      box(x+s*.12,2.26,portal+.23,.082,.39,.112,brass)
    }
    box(x,4.05,portal+.19,3.74,.95,.27,chestnut)
    box(x,4.05,portal+.34,3.08,.74,.08,brass)
    band(x,4.05,portal+.391,2.91,.62,0x9e321e)
    for(let q=-2;q<=2;q++)band(x+q*.49,4.05,portal+.397,.096,.096,brass)
  }
  for(let i=0;i<4;i++){
    const x=(i-1.5)*3.72
    box(x,2.77,portal+.29,.37,3.95,.41,0x322128)
    for(const s of [-1,1])band(x+s*.124,2.46,portal+.507,.028,3.02,brass)
    for(let k=0;k<4;k++)box(x,4.36+k*.135,portal+.11+.081*k,.41+k*.094,.13,.78+k*.16,warm)
    for(let k=0;k<3;k++)box(x,4.89+k*.119,portal+.42,.935-.29*k,.12,1.56,palace.ridge)
  }
  box(0,4.61,portal+.46,11.98,.18,1.08,warm)
  for(let k=0;k<4;k++)box(0,4.73+.09*k,portal+.91-.24*k,11.91,.093,.32,palace.tile)
  plaque('靈霄宮',0,6.45,portal+.29,1.47,2.45,'#f8e5a9','#618fa7',brass)
  for(const s of [-1,1]){
    box(s*3.71,6.42,portal+.14,1.69,1.59,.23,brass)
    band(s*3.71,6.42,portal+.265,1.46,1.38,sky)
  }

  // Six glazed storeys over the tall gatehouse. Above the last storey two
  // shallow intermediate roofs form the distinctive triple-eaved crown.
  const decks=[7.94,12.18,16.03,19.97,24.04,28.46]
  const eaves=[11.86,15.76,19.69,23.76,28.12,32.63]
  for(let k=0;k<6;k++){
    const floor=decks[k],y=eaves[k],H=y-floor
    const r=[9.78,8.46,7.93,7.22,5.73,5.19][k]
    const R=[12.61,11.72,10.79,10.02,8.86,7.61][k]
    const bays=k<2?5:3
    b.box(0,floor+H*.51,0,r*2,H*1.07,r*2,plaster)
    for(const [j,side] of sides.entries()){
      const {box,band}=side
      for(let i=0;i<bays;i++){
        const edge=mix(-r,r,i/bays),next=mix(-r,r,(i+1)/bays),x=(edge+next)/2
        const width=next-edge-.56
        const sill=floor+.21,high=y-.57
        box(x,(sill+high)/2,r+.03,width,high-sill,.106,chestnut)
        band(x,(sill+high)/2,r+.092,width-.14,high-sill-.16,
          tint(k===0?0x707477:0x41414a,.84+.24*rng()))
        for(let q=-2;q<=2;q++)box(x+q*width/6,(sill+high)/2,r+.119,.054,high-sill,.061,chestnut)
        for(const dy of [0,.23])box(x,high-.54+dy,r+.14,width,.057,.045,chestnut)
        for(let q=0;q<4;q++)box(x+(q-1.5)*width*.213,high-.42,r+.17,.038,.29,.042,0xa48660)
        box(edge,floor+H*.5,r+.035,.472,H,.526,warm)
        for(let m=0;m<3;m++)box(edge,y-.72+m*.18,r+.13+m*.17,.51+m*.18,.19,.83+m*.35,plaster)
      }
      box(0,y-.47,r+.18,2*r+.53,.41,.44,warm)
      box(0,floor+.12,r+.16,2*r+.42,.25,.39,palace.ridge)
      if(k<3&&j%2===0){
        // Small projecting secondary eave along the centre of the facade.
        const w=R*.44
        box(0,y-.32,R-.47,w*2,.18,2.06,warm)
        for(const s of [-1,1])box(s*w*.72,y-.51,(r+R)*.5,.31,.24,R-r+.67,warm)
        for(let i=0;i<5;i++)box(0,y+.07+.093*i,R+.54-i*.44,w*2,.104,.49,palace.tile)
        for(const s of [-1,1]){
          const at=(u,t)=>side.pt(s*(w-.38+.99*u),y+.093*t+.46*u*u,R+.73-.44*t)
          for(let c=0;c<5;c++)b.quad(at(0,c),at(1,c),at(1,c+1),at(0,c+1),palace.tile)
          b.beam(at(1,0),at(1,5),.076,palace.ridge,6)
          b.beam(at(0,0),at(1,0),.092,warm,5)
        }
      }
    }
    skirt(b,sides,palace,rng,y,R,r*.74,1.15,.61)
  }
  plaque('天開畫圖',0,10.86,10.58,8.07,1.63,'#f4d27d','#09285c',0x3d3532)
  for(let i=0;i<2;i++){
    const r=5.01-.28*i,y=34.46+i*1.83
    b.box(0,y-1,0,2*r,2.34,2*r,0x69564c)
    for(const side of sides)for(let j=-2;j<=2;j++)side.box(j*r*.47,y-.88,r+.14,.29,1.62,.43,plaster)
    skirt(b,sides,palace,rng,y,7.35-i*.36,i===0?4.27:.41,i===0?.92:1.81,.49)
  }
  b.post(0,37.98,0,.68,.33,palace.ridge,8,.8)
  b.post(0,38.29,0,.41,3.27,metal,10,.125)
  for(let k=0;k<9;k++)b.post(0,38.46+k*.28,0,.52-.046*k,.16,brass,10,.73)
  b.post(0,41.5,0,.093,.5,metal,8,.033)
}

export function landmarkTower(mat,radius,name){
  const group=new T.Group(),b=new Batch(),rng=random(name==='赏樱楼'?1786:7239)
  group.name=name
  const sides=[0,1,2,3].map(j=>facade(b,group,j))
  if(name==='赏樱楼')sakuraTower(b,sides,radius,rng)
  else lingxiao(b,sides,radius,rng)
  const mesh=b.build(mat)
  mesh.name=name+' · 外檐与立面'
  group.add(mesh)
  return group
}
