import * as T from 'three'
import {Batch,V,tint,random,mix} from './geometry.js'

// Taihu seven-masted passenger junk. The official dimensions give the hull
// length and beam and the tallest mast length. Stations, deckhouse, sail cut
// and individual spars are proportioned from the park's broadside photograph.
export const hullLength=25,beamWidth=5.2,mainMast=17
const half=hullLength*.5
export function sevenMast(mat,canvas=null,detail=false){
  const b=new Batch(),r=random(6423),oak=0x693b27,bronze=0x86522c,rail=0xa16b41,tar=0x302621
  const side=(x,s,y=1)=>{
    const u=x/half
    const sheer=.93*Math.pow(u,4)+.3*Math.pow(Math.max(u,0),3)
    const width=beamWidth*.5*(.89+y*.11)*(1-(x>0?.96:.57)*Math.pow(u,4))
    return V(x*(.946+.054*y),-.48+y*(1.86+sheer),s*width)
  }
  // Strakes follow the rising sheer instead of intersecting a flat box.
  const stations=detail?30:14
  for(let i=0;i<stations;i++){
    const a=hullLength*i/stations-half,z=hullLength*(i+1)/stations-half
    for(const s of [-1,1]){
      const bands=detail?12:4
      for(let j=0;j<bands;j++){
        const low=j/bands,high=(j+1)/bands
        b.quad(side(a,s,low),side(z,s,low),side(z,s,high),side(a,s,high),
          tint(j<bands*.36?tar:j===bands-1?bronze:oak,.71+r()*.42))
      }
      b.beam(side(a,s),side(z,s),.082,rail,6)
      b.beam(side(a,s,.53),side(z,s,.53),.107,tar,6)
    }
    b.quad(side(a,1),side(z,1),side(z,-1),side(a,-1),0x694532)
  }
  for(const x of [-half,half])b.quad(side(x,1,0),side(x,-1,0),side(x,-1),side(x,1),oak)
  const cabin=(x,w,y,h,d,bays)=>{
    b.box(x,y+h*.5,0,w,h,d,oak)
    b.box(x,y+h+.052,0,w+.47,.136,d+.5,0x583827)
    b.box(x,y+h+.146,0,w+.54,.071,d+.63,rail)
    for(const s of [-1,1]){
      const Z=s*(d/2+.033)
      b.box(x,y+h*.55,Z,w-.23,h*.683,.062,0x203035)
      for(let i=0;i<=bays;i++){
        const u=x-w*.5+.1+(w-.2)*i/bays
        b.box(u,y+h*.5,Z,.14,h+.074,.19,bronze)
        if(detail&&i<bays)b.box(u+(w-.2)/bays*.49,y+h*.55,Z+s*.048,.043,h*.71,.08,bronze)
      }
      if(detail)for(const side of [-1,1])b.box(x+side*w*.505,y+h*.56,s*d*.232,.065,h*.64,d*.39,0x203035)
    }
  }
  cabin(-1.14,14.31,1.37,1.88,3.44,9)
  cabin(-7.21,4.11,2.48,1.63,3.69,3)
  b.box(-9.68,4.19,0,3.4,.143,4.01,0x513629)
  const ring=detail?new T.TorusGeometry(.274,.094,6,15):null
  for(const s of [-1,1]){
    b.post(-10.7,1.83,s*1.69,.069,2.36,bronze)
    for(const h of [3.69,4.02])b.box(.56,h,s*1.76,10.91,.055,.061,bronze)
    for(let j=-4;j<=6;j++)b.post(j,3.42,s*1.76,.048,.65,bronze,5)
    if(!detail)continue
    for(let j=-9;j<=9;j++){
      const p=side(j,s),q=side(j+1,s)
      b.post(p.x,p.y,p.z,.052,.54,oak,6)
      if(j<9)for(let step=0;step<4;step++){
        const rope=t=>p.clone().lerp(q,t).add(V(0,.5-.16*Math.sin(Math.PI*t),0))
        b.beam(rope(step*.25),rope((step+1)*.25),.015,0xb79463,4)
      }
      if(j%3===1||j===-7||j===-3){
        b.add(ring,new T.Matrix4().makeTranslation(j,.61,p.z+s*.061),0x201d1b)
        b.beam(p,V(j,.93,p.z+s*.054),.023,0xa88e6d,4)
      }
    }
    b.add(ring,new T.Matrix4().makeTranslation(-3.8,3.74,s*1.93),0xdb8a34)
  }
  ring?.dispose()
  const masts=[[-10.45,5.1],[-8.86,5.72],[-5.68,15.24],[0,mainMast],[5.42,14.87],[9.1,5.15],[11.52,5.9]]
  for(const [x,h] of masts){
    const top=h+1.37,X=x+x*.028
    b.beam(side(x,0),V(X,top,0),h>8?.135:.087,oak,7,.56)
    for(const s of [-1,1]){
      const foot=side(x*.93,s),mast=V(X,top-.59,0)
      b.beam(foot,mast,detail?.017:.023,tar,4)
      if(detail&&h>8)b.beam(side(x+1.8,s),mast,.013,tar,4)
    }
    if(h<8)continue
    if(!canvas){
      b.box(x,4.52,0,4.42,.19,.185,0x463022)
      for(let i=0;i<5;i++)b.beam(V(x-2.14,4.53+i*.04,0),V(x+1.76,4.46+i*.044,0),.09,tint(0x806956,.7+r()*.39),5)
      continue
    }
    const corner=(t,u)=>V(mix(x,X,t)+(u-.63)*(3.81+.38*t),
       mix(4.86,top-1.32,t)+(u-.57)*(.34+.98*t),
       .36*Math.sin(Math.PI*u)+.59*(u-.63))
    for(let i=0;i<13;i++){
      for(let j=0;j<3;j++){
        const a=j/3,d=(j+1)/3,t=i/13
        b.quad(corner(t,a),corner(t,d),corner(t+1/13,d),corner(t+1/13,a),tint(canvas,.82+.32*r()))
      }
      b.beam(corner(i/13,0),corner(i/13,1),.045,tar,4)
    }
  }
  const boat=b.build(mat)
  boat.name=canvas?'太湖七桅帆船':'七桅古船 · 落帆停泊'
  return boat
}
