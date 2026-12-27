import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Texture, Box3, Vector3} from 'three'
import {makeFace} from '../src/face.js'
import {features} from '../src/faceShape.js'

test('both head levels are finite and preserve the facial landmarks and scale',t=>{
  const face=makeFace(new Texture())
  t.after(()=>face.dispose())
  const [near,far]=face.root.getObjectByProperty('isLOD',true).levels
  assert.ok(near.distance<.8 && far.distance>.8 && far.distance<3)
  for(const {object} of [near,far]){
    const size=new Box3().setFromObject(object).getSize(new Vector3())
    assert.ok(size.x>.17 && size.x<.22 && size.y>.26 && size.y<.29 && size.z>.22 && size.z<.26)
    for(const {geometry} of object.children){
      const {position,normal,uv}=geometry.attributes
      for(const attribute of [position,normal,uv]){
        assert.equal(attribute.count,position.count)
        assert.ok(attribute.array.every(Number.isFinite))
      }
      assert.ok(geometry.index.array.every(i=>i<position.count))
    }
  }
  assert.ok(features(0,-25)>20)
  assert.ok(features(32,13)<0)
  assert.ok(features(32,26)>features(32,13))
  assert.ok(far.object.getObjectByName('Facial contours').geometry.index.count
    <near.object.getObjectByName('Facial contours').geometry.index.count/3)
})

test('lids close and reopen, while reduced motion keeps the portrait still',t=>{
  for(const reduced of [true,false]){
    const face=makeFace(new Texture(),reduced)
    t.after(()=>face.dispose())
    const {blink,clock,gaze}=face.root.getObjectByName('Facial contours').material.uniforms
    assert.equal(blink.value,0)
    for(let i=0;i<217;i++)face.update(1/60)
    assert.equal(blink.value,reduced?0:1)
    assert.equal(clock.value===0,reduced)
    assert.equal(gaze.value.length()===0,reduced)
    for(let i=0;i<12;i++)face.update(1/60)
    assert.equal(blink.value,0)
  }
})
