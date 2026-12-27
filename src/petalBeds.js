import * as T from 'three'
import {V,mix,random,tau} from './geometry.js'

// A curled rim, split tip and darker base, in millimetres. One shared
// eight-triangle petal needs neither an alpha texture nor a second pass.
function petalGeometry(){
  const g=new T.BufferGeometry(),index=[],color=[]
  const vertices=[
    [0,0,0,0xffdae3],[0,.4,-13,0xe7879c],[-7,1,-5,0xffbccf],
    [-10,2,5,0xffe6e9],[-6,2.4,12,0xfff3f0],[0,1,8,0xffd1db],
    [5,1.4,13,0xffefef],[10,1,6,0xffdce7],[7,.5,-5,0xffbad1]
  ]
  const pos=[]
  for(const [x,y,z,c] of vertices){
    pos.push(x*.001,y*.001,z*.001)
    new T.Color(c).toArray(color,color.length)
  }
  for(let i=1;i<=8;i++)index.push(0,i,i%8+1)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(color,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

// Canopy footprints around the two bridgeheads, causeway, garden gate,
// cherry tower and the west approach to the cherry garden.
const groves=[
  [0,16,10,17],[6,-21,11,24],[7,39,13,21],[12,61,16,10],
  [22,-48,21,13],[739,84,30,32],[739,109,17,19],[692,82,36,20]
]

export function addPetalBeds(scene,routes,ground,paving){
  const rng=random(4271),cells=new Map()
  function place(x,y,z,gx,gz){
    const key=Math.floor((x+10)/24)*8192+Math.floor((z+12)/24)
    if(!cells.has(key))cells.set(key,[])
    cells.get(key).push([x,y+.0016+rng()*.0014,z,gx,gz])
  }
  // Fit each small cup to the actual pavement or lawn. Discard samples
  // straddling a step or the waterline rather than bridging the height gap.
  const surface=(x,z)=>paving(x,z)??ground(x,z)
  function settle(x,z){
    const y=surface(x,z),d=.021
    if(y<.9)return
    const a=surface(x-d,z-d),b=surface(x+d,z-d),c=surface(x+d,z+d),e=surface(x-d,z+d)
    if(Math.abs(a+c-2*y)+Math.abs(b+e-2*y)>.0035)return
    place(x,y,z,(b+c-a-e)/(4*d),(c+e-a-b)/(4*d))
  }
  // Drifts follow the actual mitred kerbs, crossing section boundaries.
  // A narrow curved spine breaks up into small knots and a loose tail.
  for(const {rows,lane,width} of routes){
    if(lane)continue
    for(const side of ['left','right']){
      let next=rng()*1.5
      for(let j=1;j<rows.length;j++){
        const a=rows[j-1],b=rows[j]
        if(b.distance<next||a.bed<.35||b.bed<.35)continue
        if(!groves.some(([x,z,w,d])=>((x-a.x)/w)**2+((z-a.z)/d)**2<1))continue
        const start=Math.max(next,a.distance)
        const length=1.35+rng()*2.65,phase=rng()*tau
        next=start+length*(.77+rng()*.82)
        const grass=rng()<.31,offset=grass?.16+rng()*.74:-.09-rng()*.12
        const count=Math.ceil(length*(grass?20:29)*(1+rng()*.88))
        const knots=[rng(),rng(),rng()]
        for(let i=0;i<count;i++){
          const u=rng()<.44?knots[i%3]+(rng()-.5)*.18:rng()
          const along=start+length*u
          let k=j
          while(k<rows.length&&along>rows[k].distance)k++
          const p=rows[k-1],q=rows[k]
          if(!q||p.bed<.35||q.bed<.35||along<p.distance)continue
          const t=(along-p.distance)/(q.distance-p.distance)
          const x=mix(p[side].x,q[side].x,t),z=mix(p[side].z,q[side].z,t)
          const dx=x-mix(p.x,q.x,t),dz=z-mix(p.z,q.z,t)
          const drift=offset+.088*Math.sin(phase+u*5)+.04*Math.sin(u*10)
          const tail=rng()<.21?(rng()<.67?-width*.43:1.2)*rng()**2:0
          const shift=drift+tail+(rng()-rng())*(grass?.49:.145+.12*u)
          const scale=shift/Math.hypot(dx,dz)
          settle(x+dx*scale,z+dz*scale)
        }
      }
    }
  }

  // The bridge's flat 30 cm stone treads have a different height from
  // the smooth walking surface. Keep small pockets against the rail feet.
  const c=Math.cos(1.357),s=Math.sin(1.357)
  for(const side of [-1,1])for(const center of [-8,-5,-2,.7,4,8]){
    const origin=center+rng()-.5
    for(let i=0;i<58;i++){
      const u=origin+(rng()-rng())*1.05
      const v=side*(1.45-.23*rng()-1.18*rng()**5)
      const tread=Math.floor(Math.abs(u)/.3)*.3
      if(Math.abs(Math.abs(u)-tread-.15)>.127)continue
      const y=1.474+2.73*Math.cos(tread*Math.PI/19.2)**1.44
      place(c*u+s*v,y,-s*u+c*v,0,0)
    }
  }

  const geometry=petalGeometry(),mat=new T.MeshLambertMaterial({
    vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
  })
  const m=new T.Matrix4(),normal=V(),up=V(0,1,0),position=V(),scale=V()
  const q=new T.Quaternion(),spin=new T.Quaternion(),color=new T.Color()
  for(const points of cells.values()){
    if(points.length<16)continue
    const mesh=new T.InstancedMesh(geometry,mat,points.length)
    for(const [i,[x,y,z,gx,gz]] of points.entries()){
      const size=.76+.59*rng()
      q.setFromUnitVectors(up,normal.set(-gx,1,-gz).normalize()).multiply(spin.setFromAxisAngle(up,rng()*tau))
      scale.set(size*(.82+rng()*.38),size*(.52+rng()*1.21),size)
      mesh.setMatrixAt(i,m.compose(position.set(x,y,z),q,scale))
      const blush=rng()**2
      mesh.setColorAt(i,color.setRGB(1,1-.47*blush,1-.24*blush).multiplyScalar(.74+.34*rng()))
    }
    mesh.receiveShadow=true
    mesh.computeBoundingSphere()
    const lod=new T.LOD(),{center,radius}=mesh.boundingSphere
    lod.name='落樱 · 路缘与草坡'
    lod.position.copy(center)
    mesh.position.copy(center).negate()
    lod.addLevel(mesh,0)
    lod.addLevel(new T.Group(),radius+16,.08)
    scene.add(lod)
  }
}
