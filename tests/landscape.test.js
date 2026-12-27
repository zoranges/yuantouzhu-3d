import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Box3,MeshLambertMaterial,Texture,Vector3} from 'three'
import {readTerrain} from '../src/geo.js'
import {distantHills} from '../src/ridges.js'
import {lake,petalRafts,shelter} from '../src/lake.js'
import {sevenMast} from '../src/junk.js'

const data=file=>readFileSync(new URL('../public/data/'+file,import.meta.url))
const array=file=>{
  const bytes=data(file)
  return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
}
const ground=readTerrain(array('relief.bin'))
test('the background DEM has no triangles inside the playable park',()=>{
  const {geometry:g}=distantHills(array('ridges.bin'))
  g.computeBoundingBox()
  assert.ok(g.boundingBox.max.y>200&&g.boundingBox.max.y<360)
  assert.ok(g.index.count>10000)
  const pos=g.getAttribute('position')
  for(const i of g.index.array){
    assert.ok(Math.abs(pos.getX(i))>3000 || Math.abs(pos.getZ(i))>1750)
  }
})
test('bridge and lotus pool are sheltered, open water retains the wind field',()=>{
  const water=lake(new Texture(),true,new Vector3(1,2,3).normalize(),ground)
  const {data,width}=water.material.uniforms.localWater.value.image
  for(const [x,z,v] of [[15,5,1],[-56,45,1],[-61,-80,0],[-162,76,0]]){
    assert.ok(ground.surface(x,z)<0)
    assert.equal(shelter(x,z),v)
    const i=Math.floor((x+192)/.75),j=Math.floor((z+192)/.75)
    assert.equal(data[(j*width+i)*2],255*v)
  }
  assert.ok(water.material.fragmentShader.includes('vec3 outgoingLight=mix(deep,mirror'))
})
test('inner lake petal rafts clear the land and the bridge passage',()=>{
  const mesh=petalRafts(ground,{value:0}),v=mesh.geometry.getAttribute('position')
  assert.ok(v.count>4000)
  for(let i=0;i<v.count;i+=4){
    const x=v.getX(i),z=v.getZ(i)
    assert.ok(ground.surface(x,z)<-.16)
    assert.ok(Math.hypot(x,z)>3.5)
    assert.ok(v.getY(i)>0&&v.getY(i)<.03)
  }
})
test('moored junk has seven stepped masts with a 25 m hull and 5.2 m beam',()=>{
  const mat=new MeshLambertMaterial()
  const m=sevenMast(mat,null,true)
  const size=new Box3().setFromObject(m).getSize(new Vector3())
  assert.ok(Math.abs(size.x-25)<.24&&Math.abs(size.z-5.2)<.55)
  const pos=m.geometry.getAttribute('position')
  const tops=new Set()
  for(let i=0;i<pos.count;i++)if(pos.getY(i)>6.38&&Math.abs(pos.getZ(i))<.09)tops.add(Math.round(pos.getX(i)))
  assert.ok(Math.abs(new Box3().setFromObject(m).max.y-18.37)<.02)
  for(const mast of [-11,-9,-6,0,6,9,12])assert.ok(tops.has(mast))
})

