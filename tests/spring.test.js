import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {cherryGrove} from '../src/cherry.js'
import {addPetalWind} from '../src/petalWind.js'

test('spring canopy has rooted limbs, flexible tips and finite close-up geometry',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const sway={value:0}
  const update=cherryGrove(scene,[[.48,1.46,13.5,9.3,.9]],{atlas:new T.Texture(),bark:new T.Texture(),normal:new T.Texture()},sway)
  const flowers=scene.children.find(m=>m.isInstancedMesh)
  assert.ok(flowers.count>25)
  camera.position.set(0,4,6)
  update(camera)
  assert.equal(flowers.visible,true)
  for(const m of scene.children){
    const {position,normal,uv,flex}=m.geometry.attributes
    assert.ok(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite))
    if(m.isInstancedMesh)continue
    assert.equal(uv.count,position.count)
    assert.equal(flex.count,position.count)
    assert.ok(flex.array.every(f=>f>=0&&f<2))
    assert.ok(flex.array.some(f=>f>.4))
    assert.ok(m.customDepthMaterial)
  }
  camera.position.set(130,7,57)
  update(camera)
  assert.equal(flowers.visible,false)
})

test('petals drift sideways and settle above the ground, away from distant viewpoints',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  camera.position.set(0,5,5)
  const wind=addPetalWind(scene,{surface:()=>1.5},{surface:()=>1.5})
  const mesh=scene.children[0]
  wind(0,camera)
  assert.ok(mesh.count>0)
  const initial=mesh.instanceMatrix.array.slice(0,16)
  for(let j=1;j<=60;j++)wind(j/30,camera)
  assert.notEqual(initial[12],mesh.instanceMatrix.array[12])
  assert.ok(mesh.instanceMatrix.array.every(Number.isFinite))
  for(let i=0;i<mesh.count;i++)assert.ok(mesh.instanceMatrix.array[16*i+13]>=1.5)
  camera.position.set(1126,100,166)
  wind(8,camera)
  assert.equal(mesh.visible,false)
  const quiet=new T.Scene()
  addPetalWind(quiet,{},{},{reduced:true})(0,camera)
  assert.equal(quiet.children.length,0)
})
