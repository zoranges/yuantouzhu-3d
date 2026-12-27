import {Batch,V,tint,random} from './geometry.js'

// The footprint is centred on OSM way 683840920. The canopy is open at
// the gangway ends. A smaller berth-side landing remains clear for flight.
export const terminal={x:101.57,z:-132.61,angle:.38}
export function coveredLanding(mat,objects){
  const {x,z,angle}=terminal,c=Math.cos(angle),s=Math.sin(angle)
  const b=new Batch(),post=0x87989b,bar=0x536a6c,r=random(174)
  const obstacle=(u,v,w,d)=>objects.push({x:x+c*u+s*v,z:z-s*u+c*v,w,d,rot:angle})
  b.box(0,-.68,0,26.6,1.34,20.6,0x918c80)
  b.box(0,-.14,0,26.8,.266,20.8,0xc2baa9)
  for(const side of [-1,1]){
    for(const u of [-11.4,-5.7,0,5.7,11.4]){
      const v=side*8.13
      b.post(u,0,v,.167,3.87,post,8)
      b.post(u,0,v,.26,.28,bar,8)
      obstacle(u,v,.46,.46)
      for(const d of [-1,1])b.beam(V(u,2.71,v),V(u+d,3.79,v),.054,bar,5)
    }
    b.box(0,3.65,side*8.13,24,.19,.21,bar)
    b.box(side*11.4,3.76,0,.2,.23,17,bar)
    // Twin hipped, ivory-coloured roof bays. The folds face the pier.
    const x0=side*6.4
    for(const end of [-1,1]){
      const edge=(t,k)=>V(x0+end*(6.4-6.4*k),3.91+2.13*k+.156*t*t*(1-k),t*(9.72-5.75*k))
      for(let j=0;j<24;j++){
        const a=j/12-1,d=(j+1)/12-1
        b.quad(edge(a,0),edge(d,0),edge(d,.999),edge(a,.999),tint(0xd9d6c0,.91+.1*r()))
        if(!(j%2))b.beam(edge(a,0),edge(a,1),.035,0xbebdab,4)
      }
      const e=V(x0+6.4,4.066,end*9.72),q=V(x0-6.4,4.066,end*9.72),p=V(x0,6.04,end*3.97)
      b.quad(e,q,p,p,0xd1cdb8)
      b.beam(e,p,.065,0xb0aea1,5);b.beam(q,p,.065,0xb0aea1,5)
      b.box(x0,3.95,end*9.72,12.84,.26,.21,post)
      b.box(x0+end*6.4,3.84,0,.17,.21,19.42,post)
    }
    b.box(x0,6.04,0,.19,.16,8.11,0xb6b4a7)
    for(const u of [-7.8,-2.3,3.2,8.7]){
      const v=side*5.69
      for(let i=0;i<5;i++){
        const seat=u+i*.57
        b.box(seat,.47,v,.52,.067,.49,0x385f69)
        b.box(seat,.73,v+side*.245,.52,.52,.062,0x446e79)
      }
      b.box(u+1.14,.358,v,2.94,.11,.23,post)
      for(const t of [0,2.28])b.post(u+t,0,v,.041,.4,bar,6)
      obstacle(u+1.14,v,2.9,.55)
    }
  }
  const m=b.build(mat)
  m.name='太湖游船码头 · 候船棚'
  m.position.set(x,1.7,z);m.rotation.y=angle
  return m
}

// Mooring for the seven-mast junk on the west side of the embankment.
// This narrow service plank is a prop, not a public walking path.
export function mooring(b){
  const a=V(-3.73,1.37,21.66),q=V(-12.7,1.18,27.15)
  const axis=q.clone().sub(a).normalize(),n=V(-axis.z,0,axis.x)
  for(const s of [-1,1]){
    b.beam(a.clone().addScaledVector(n,.6),q.clone().addScaledVector(n,.6),.084,0x483529,5)
    for(const t of [0,.56,.98]){
      const p=a.clone().lerp(q,t).addScaledVector(n,s*.75)
      b.post(p.x,-.43,p.z,.104,p.y+.79,0x644934,8)
    }
  }
  for(let j=0;j<44;j++){
    const p=a.clone().lerp(q,(j+.5)/44)
    b.box(p.x,p.y,p.z,.224,.095,1.45,j%2?0x866855:0x79604b,Math.atan2(-axis.z,axis.x))
  }
}
