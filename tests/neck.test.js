import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Line3, Texture, Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {createAvatar} from '../src/avatar.js'
import {makeFace} from '../src/face.js'

test('one continuous jaw and neck meets the animated collar in both detail levels',async t=>{
  // Parse the shipping skeleton and animations. Only bitmap decoding is stubbed.
  const bin=readFileSync(new URL('../public/avatar/visitor.glb',import.meta.url))
  t.mock.method(GLTFLoader.prototype,'loadAsync',function(){
    return this.parseAsync(bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.byteLength),'')
  })
  for(const [key,value] of Object.entries({self:globalThis,createImageBitmap:async()=>({width:1,height:1,close(){}})})){
    const old=globalThis[key]
    globalThis[key]=value
    t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old})
  }
  const avatar=await createAvatar(()=>makeFace(new Texture()))
  t.after(()=>avatar.dispose())
  const neck=avatar.root.getObjectByName('VisitorCollar')
  const body=neck.parent.children.find(o=>o.material?.name==='m024_body')
  const p=neck.geometry.attributes.position,q=body.geometry.attributes.position
  const at=(mesh,i)=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld)
  const rim=22
  const matching=Array.from({length:rim},(_,i)=>{
    const a=new Vector3().fromBufferAttribute(p,i),b=new Vector3()
    for(let j=0;j<q.count;j++)if(a.equals(b.fromBufferAttribute(q,j)))return j
    assert.fail('No matching jacket vertex for collar point '+i)
  })
  avatar.root.updateMatrixWorld(true)
  const eye=avatar.head.localToWorld(new Vector3(.0323,.0128,.0857))
  assert.ok(eye.y>1.61&&eye.y<1.65)
  const skins=avatar.head.getObjectByProperty('isLOD',true).levels.map(l=>l.object.getObjectByName('Facial contours'))
  assert.equal(skins.length,2)
  for(const {geometry:g} of skins){
    const {across,steps}=g.userData.neck
    const {position,contour}=g.attributes
    // Confirm that every vertex pair in the throat-to-cheek profile actually
    // shares a triangle, including the turn underneath the chin.
    for(let row=0;row<11*steps;row++)for(let j=0;j<across;j++){
      const v=row*(across+1)+j,i=6*(row*across+j)
      assert.equal(g.index.getX(i),v)
      assert.equal(g.index.getX(i+2),v+across+1)
      assert.ok(contour.getX(v)<contour.getX(v+across+1))
      assert.ok(position.getY(v)<0)
      if(row>=steps*5)assert.ok(position.getY(v+across+1)>position.getY(v),'fold below the ear')
    }
  }
  const v=new Vector3(),line=new Line3()
  for(const speed of [0,1.45,3.25,0])for(let i=0;i<60;i++){
    avatar.root.position.set(24+.01*i,1.5,66)
    avatar.root.rotation.y=i*.085
    avatar.head.rotation.z=speed===0?-.055:0
    avatar.update(1/30,speed)
    avatar.root.updateMatrixWorld(true)
    const top=Array.from({length:rim},(_,j)=>at(neck,p.count-rim+j))
    for(let j=0;j<rim;j++){
      assert.ok(at(body,matching[j]).distanceTo(at(neck,j))<1e-6,'collar seam at '+j)
    }
    for(const m of skins){
      const {across,steps}=m.geometry.userData.neck
      const {position,normal}=m.geometry.attributes
      const hem=Array.from({length:across+1},(_,j)=>at(m,j))
      for(const corner of top)assert.ok(hem.some(pt=>pt.distanceTo(corner)<1e-6))
      for(const pt of hem){
        assert.ok(top.some((corner,j)=>{
          line.set(corner,top[(j+1)%rim])
          return line.closestPointToPoint(pt,true,v).distanceTo(pt)<1e-6
        }),'neck/collar gap')
      }
      for(let j=0;j<=across;j+=4){
        for(let r=0;r<steps*5;r++){
          const k=j+r*(across+1)
          assert.ok(v.fromBufferAttribute(normal,k).lengthSq()>.98)
          assert.ok(position.getY(k+across+1)>position.getY(k)-.6,'inverted neck fold at '+[speed,i,j,r])
        }
      }
    }
  }
})
