import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Texture,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {createAvatar} from '../src/avatar.js'
import {bridgeSurface} from '../src/walkway.js'
import {makeFace} from '../src/face.js'

// Parse the shipping GLB, including the source bind transforms. Geometry
// and animation tests need neither a renderer nor a decoded image.
async function loadVisitor(t,face=true){
  const data=readFileSync(new URL('../public/avatar/visitor.glb',import.meta.url))
  t.mock.method(GLTFLoader.prototype,'loadAsync',function(){
    return this.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
  })
  for(const [k,value] of Object.entries({self:globalThis,createImageBitmap:async()=>({width:1,height:1,close(){}})})){
    const old=globalThis[k]
    globalThis[k]=value
    t.after(()=>{if(old===undefined)delete globalThis[k];else globalThis[k]=old})
  }
  const actor=await createAvatar(face?()=>makeFace(new Texture()):undefined)
  t.after(()=>actor.dispose())
  return actor
}
const v=()=>new Vector3()

test('hover, glide and bank move the rig but preserve the navigator transform',async t=>{
  const {root,update,head}=await loadVisitor(t)
  const start=v().set(-32,45,14)
  root.position.copy(start)
  root.rotation.y=1.74
  const q=root.quaternion.clone()
  const joint=name=>root.getObjectByName('Bip01_'+name)
  const point=node=>root.worldToLocal(node.getWorldPosition(v()))
  const at=name=>point(joint(name))
  const fly=(speed,bank=0,climb=0)=>{
    update(1/30,0,{blend:1,speed,bank,climb})
    root.updateMatrixWorld(true)
    assert.ok(root.position.equals(start)&&root.quaternion.equals(q))
  }
  fly(0)
  const hover=point(head),foot=at('L_Foot')
  const hands=()=>at('L_Hand').distanceTo(at('R_Hand'))
  assert.ok(hover.y>1.6&&Math.abs(hover.z)<.18)
  assert.ok(hands()>.68&&hands()<1.15)
  assert.ok(at('L_Calf').z<foot.z-.15,'knee did not flex')
  fly(14)
  const cruise=point(head)
  assert.ok(cruise.z<-.5&&cruise.y<hover.y-.25)
  assert.ok(at('L_Toe0').z>.72&&at('R_Toe0').z>.72)
  assert.ok(hands()>1.29)
  const gaze=head.getWorldDirection(v()).applyQuaternion(q.clone().invert())
  assert.ok(gaze.z<-.93,'head points down instead of along the flight path')
  for(const side of ['L_','R_']){
    const elbow=at(side+'Forearm')
    const bend=elbow.clone().sub(at(side+'UpperArm')).angleTo(at(side+'Hand').sub(elbow))
    assert.ok(bend>.18&&bend<.57,'arm should have a soft elbow')
    const palm=v().set(0,1,0).transformDirection(joint(side+'Hand').matrixWorld)
    assert.ok(palm.y<-.65)
    assert.ok(at(side+'Finger12').distanceTo(at(side+'Finger42'))>.074)
  }
  const wingHeight=()=>at('L_Hand').y-at('R_Hand').y
  fly(14,.48)
  assert.ok(wingHeight()>.5)
  fly(14,-.48)
  assert.ok(wingHeight()<-.5)
  fly(14,0,9)
  assert.ok(point(head).y>cruise.y+.09)
  fly(14,0,-9)
  assert.ok(point(head).y<cruise.y-.09)
})

test('both neck meshes stay joined through launch, high speed turns and landing',async t=>{
  const {root,update,head}=await loadVisitor(t)
  const collar=root.getObjectByName('VisitorCollar')
  const skins=head.getObjectByProperty('isLOD',true).levels.map(l=>l.object.getObjectByName('Facial contours'))
  const count=collar.geometry.attributes.position.count
  const at=(mesh,i)=>mesh.getVertexPosition(i,v()).applyMatrix4(mesh.matrixWorld)
  const bones=[]
  root.traverse(o=>{if(o.isBone)bones.push([o,o.quaternion.clone()])})
  for(let i=0;i<=240;i++){
    const blend=Math.min(1,i/45,(240-i)/45)
    const speed=18*Math.sin(i*Math.PI/120)**2
    update(1/60,0,{blend,speed,bank:.48*Math.sin(i*.11),climb:10*Math.cos(i*.074)})
    root.updateMatrixWorld(true)
    for(const [bone,prev] of bones){
      assert.ok(bone.quaternion.angleTo(prev)<.13,'joint snapped: '+bone.name)
      prev.copy(bone.quaternion)
    }
    const top=Array.from({length:22},(_,j)=>at(collar,count-22+j))
    for(const m of skins){
      const {across,steps}=m.geometry.userData.neck
      const {position}=m.geometry.attributes
      const hem=Array.from({length:across+1},(_,j)=>at(m,j))
      for(const p of top)assert.ok(hem.some(h=>h.distanceToSquared(p)<1e-12))
      for(let j=0;j<=across;j+=2)for(let r=0;r<steps*5;r++){
        const k=j+r*(across+1)
        assert.ok(position.getY(k+across+1)>position.getY(k)-.6,'inverted neck fold')
      }
    }
  }
})

test('the original walk cycle resumes exactly even if the flight argument is omitted',async t=>{
  const actor=await loadVisitor(t,false)
  const ground=await createAvatar()
  t.after(()=>ground.dispose())
  const bones=[]
  actor.root.traverse(o=>{
    if(o.isBone||o.name==='Bip01')bones.push([o,ground.root.getObjectByName(o.name)])
  })
  for(let i=0;i<180;i++){
    const speed=i<60?1.45:i<120?3.2:0
    const airborne=i%60<29
    const flight=airborne?{blend:1,speed:18,climb:5,bank:.3}:i%2?undefined:{blend:0}
    actor.update(1/60,speed,flight)
    ground.update(1/60,speed)
    if(!airborne)for(const [a,b] of bones){
      assert.ok(a.position.equals(b.position)&&a.quaternion.equals(b.quaternion),a.name+' retained its flight offset')
    }
  }
})

test('backpack follows the chest and the two jets ignite, lengthen and cut out on landing',async t=>{
  const {root,update}=await loadVisitor(t,false)
  const pack=root.getObjectByName('Jetpack')
  const jets=['JetLeft','JetRight'].map(name=>pack.getObjectByName(name))
  assert.equal(pack.parent.name,'Bip01_Spine2')
  const offset=pack.position.clone(),rotation=pack.quaternion.clone()
  const engines=(speed,flight)=>{
    update(1/30,speed,flight)
    root.updateMatrixWorld(true)
    assert.ok(pack.position.equals(offset)&&pack.quaternion.equals(rotation))
    const point=node=>node.getWorldPosition(v())
    const centre=point(pack),chest=point(pack.parent)
    assert.ok(centre.distanceTo(chest)>.17&&centre.distanceTo(chest)<.22)
    assert.ok(centre.distanceTo(point(root.getObjectByName('Bip01_Head')))>.3)
    assert.ok(Math.abs(point(jets[0]).distanceTo(point(jets[1]))-.35904)<.001)
    for(const jet of jets)assert.equal(jet.visible,!!flight?.blend)
    return jets[0].scale.y
  }
  for(let i=0;i<35;i++)assert.equal(engines(i<20?1.48:3.32),0)
  const partial=engines(0,{blend:.2,speed:0})
  const hover=engines(0,{blend:1,speed:0})
  const boost=engines(0,{blend:1,speed:18,climb:5,bank:.43})
  const descent=engines(0,{blend:1,speed:0,climb:-6})
  assert.ok(0<partial&&partial<descent&&descent<hover&&hover<boost)
  assert.equal(engines(1.48),0)
})

test('walk cycle tracks the slopes on both halves of the bridge without stretching the shins',async t=>{
  const {root,update}=await loadVisitor(t,false)
  const at=name=>root.getObjectByName('Bip01_'+name).getWorldPosition(v())
  root.rotation.y=Math.PI/2+1.357
  for(let i=0;i<=800;i++){
    const s=-9+i*.0225,p=root.position
    p.x=-Math.cos(1.357)*s;p.z=Math.sin(1.357)*s
    p.y=bridgeSurface(p.x,p.z).y
    update(1/60,1.35);root.updateMatrixWorld(true)
    for(const side of ['L_','R_']){
      const toe=at(side+'Toe0')
      const gap=toe.y-bridgeSurface(toe.x,toe.z).y
      assert.ok(gap>-.02&&gap<.32,'toe gap '+gap)
      const length=at(side+'Calf').distanceTo(at(side+'Foot'))
      assert.ok(length>.379&&length<.383)
    }
  }
})
