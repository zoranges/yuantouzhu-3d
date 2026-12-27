import {before, mock, test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Scene, Texture, TextureLoader} from 'three'
import {clamp, places, readTerrain} from '../src/geo.js'
import {landscape} from '../src/landscape.js'
import {bridgeSurface, entries, makeWalkway, walkRoutes} from '../src/walkway.js'

const data=name=>readFileSync(new URL('../public/data/'+name,import.meta.url))
const raw=data('relief.bin')
const terrain=readTerrain(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength))
const vector=JSON.parse(data('park.json'))
const routes=walkRoutes(vector)
let park

// Build the actual terrain, trees, landmarks and pier colliders once. No GPU,
// image decoding or external HTTP requests are needed for geometry tests.
before(()=>{
  const documentBefore=globalThis.document
  const load=mock.method(TextureLoader.prototype,'load',()=>new Texture())
  globalThis.document={
    createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})
  }
  try {
    park=landscape(new Scene(),terrain,vector,new Texture(),new Texture()).walkway
  } finally {
    load.mock.restore()
    if(documentBefore===undefined)delete globalThis.document
    else globalThis.document=documentBefore
  }
})

test('each of the nine scenic stops has a spawn and a walking route',()=>{
  assert.ok(places.length>=9)
  assert.equal(entries.length,places.length)
  assert.equal(routes.length,places.length)
})

// Match the guide's nearest segment selection. Some spawns start part way
// along an approach and some routes return to a point near their start.
function firstTarget(route,x,z) {
  let best=Infinity,target=1
  for(let j=1;j<route.length;j++){
    const [u,v]=route[j-1],dx=route[j][0]-u,dz=route[j][1]-v
    const t=clamp(((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz||1),0,1)
    const d=Math.hypot(x-u-t*dx,z-v-t*dz)
    if(d<best){best=d;target=j}
  }
  return best>2.6?1:target
}

for(const [i,place] of places.entries()){
  test('guide can reach the end on foot and at a run · '+place.name,()=>{
    const [x,z]=entries[i],route=routes[i],y=park.surface(x,z)
    assert.ok(Number.isFinite(y)&&y>0,'unusable spawn')
    assert.ok(route.length>=2)
    for(const step of [.04,.16]){
      const pos={x,y,z}
      let travel=0
      for(let j=firstTarget(route,x,z);j<route.length;j++){
        const [u,v]=route[j]
        const remaining=()=>Math.hypot(u-pos.x,v-pos.z)
        let limit=Math.ceil(remaining()*2/step)+8
        while(remaining()>.26&&limit-->0){
          const scale=step/remaining()
          const moved=park.move(pos,(u-pos.x)*scale,(v-pos.z)*scale)
          if(moved<.0001)break
          travel+=moved
        }
        assert.ok(remaining()<=.26,
          'blocked before waypoint '+j+' at '+JSON.stringify(pos)+' with step '+step)
      }
      assert.ok(travel>0)
    }
  })
}

test('bridge deck crosses the water, rises above the approaches and blocks sideways escape',()=>{
  const arch=vector.paths.find(([,p])=>p.length===2&&p.every(([x,z])=>bridgeSurface(x,z)))
  assert.ok(arch,'no bridge centreline')
  const [[x,z],[u,v]]=arch[1],len=Math.hypot(u-x,v-z)
  assert.ok(terrain.surface(0,0)<0)
  const y=park.surface(0,0)
  assert.ok(y>Math.max(park.surface(x,z),park.surface(u,v)))
  for(const sign of [-1,1]){
    const pos={x:0,y,z:0}
    park.move(pos,sign*4*(v-z)/len,sign*4*(x-u)/len)
    const deck=bridgeSurface(pos.x,pos.z)
    assert.ok(deck&&!deck.rail)
    assert.ok(Math.hypot(pos.x,pos.z)>.5,'deck is not walkable')
  }
})

test('open water is impassable while the ferry landing supports pedestrians',()=>{
  const [[x,z],[u,v]]=vector.ferry.slice(-2)
  assert.equal(park.surface((x+u)/2,(z+v)/2),null)
  const [px,pz]=entries[places.findIndex(p=>p.name==='游船码头')]
  assert.ok(park.pierHeight(px,pz)>0)
  assert.equal(park.surface(px,pz),park.pierHeight(px,pz))
})

test('even a large movement cannot skip a trunk, rotated wall or shoreline',()=>{
  const flat={height:(x,z)=>x>=60?-.5:2}
  const walk=makeWalkway(flat,{heightAt:()=>null},[
    {x:30,z:30,r:.3},{x:30,z:40,w:.15,d:4,rot:Math.PI/4}
  ],[])
  for(const z of [30,40]){
    const pos={x:27,y:2,z}
    assert.equal(walk.surface(30,z),null)
    walk.move(pos,6,0)
    assert.ok(pos.x>27&&pos.x<30)
    assert.equal(walk.occupied(pos.x,z),false)
  }
  const pos={x:58,y:2,z:50}
  walk.move(pos,5,0)
  assert.ok(pos.x>59&&pos.x<60)
  assert.equal(pos.y,2)
})
