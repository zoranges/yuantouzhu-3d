import {mock,test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {BoxGeometry,Group,Mesh,PerspectiveCamera,Scene,Texture,TextureLoader,Vector3} from 'three'
import {createFlight,limits} from '../src/flight.js'
import {entries,makeWalkway} from '../src/walkway.js'
import {createWalker} from '../src/walk.js'
import {landscape} from '../src/landscape.js'
import {readTerrain} from '../src/geo.js'

const data=name=>readFileSync(new URL('../public/data/'+name,import.meta.url))
const vector=JSON.parse(data('park.json'))
const flat={height:()=>2}
const ground=(terrain,items=[])=>makeWalkway(terrain,{heightAt:()=>null},items,[])
function advance(flight,seconds,input={},dt=.05){
  for(let i=0;i<Math.round(seconds/dt);i++)flight.update(dt,input)
}

test('all nine real scenic starts can lift vertically, hover and return to their walking surface',()=>{
  const raw=data('relief.bin')
  const terrain=readTerrain(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength))
  const scene=new Scene(),before=globalThis.document
  const load=mock.method(TextureLoader.prototype,'load',()=>new Texture())
  let park
  try{
    globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})}
    park=landscape(scene,terrain,vector,new Texture(),new Texture()).walkway
  }finally{
    load.mock.restore()
    if(before===undefined)delete globalThis.document
    else globalThis.document=before
  }
  const pos=new Vector3(),flight=createFlight(pos,terrain,park,scene)
  for(const [x,z,u,v] of entries){
    const y=park.surface(x,z)
    pos.set(x,y,z)
    assert.equal(flight.toggle(),'takeoff')
    advance(flight,.3)
    assert.ok(pos.y>y&&pos.y<y+2&&flight.state.blend>0&&flight.state.blend<1)
    advance(flight,3)
    assert.equal(flight.state.phase,'cruise')
    assert.deepEqual(pos.toArray(),[x,y+12,z])
    assert.equal(flight.toggle(),'landing')
    advance(flight,4)
    assert.equal(flight.active,false)
    assert.deepEqual(pos.toArray(),[x,y,z])
    // Also cover the roofs, water, hills and causeway along the actual
    // initial viewing directions, at maximum speed and a low frame rate.
    flight.toggle();advance(flight,2)
    advance(flight,3,{dx:u-x,dz:v-z,fast:true},.1)
    assert.ok(['landing','diverted'].includes(flight.toggle()))
    advance(flight,16)
    assert.equal(flight.active,false)
    assert.equal(pos.y,park.surface(pos.x,pos.z))
  }
})

test('flight normalises diagonal input, banks into turns and brakes to a stable hover',()=>{
  const pos=new Vector3(110,2,300),flight=createFlight(pos,flat,ground(flat))
  flight.toggle();advance(flight,2)
  advance(flight,2,{dz:-1})
  assert.ok(Math.abs(flight.state.speed-9)<.01)
  advance(flight,.15,{dx:1})
  assert.ok(flight.state.bank>0&&flight.state.bank<=.48)
  advance(flight,2,{dx:1,dz:-1,fast:true})
  assert.ok(Math.abs(flight.state.speed-18)<.01)
  advance(flight,2)
  const stopped=pos.clone()
  advance(flight,2)
  assert.ok(pos.distanceTo(stopped)<.001)
  assert.ok(Math.abs(flight.state.bank)<.001)
})

test('shoreline diversion uses walkable ground and open water cannot be landed on',()=>{
  const terrain={height:x=>x<200?2:-4},map=ground(terrain)
  const pos=new Vector3(196,2,300),flight=createFlight(pos,terrain,map)
  flight.toggle();advance(flight,2)
  advance(flight,1,{dx:1})
  assert.ok(pos.x>200)
  assert.equal(flight.toggle(),'diverted')
  advance(flight,6)
  assert.ok(!flight.active&&pos.x<199.69&&pos.y===2)
  flight.toggle();advance(flight,2)
  advance(flight,4,{dx:1,fast:true});advance(flight,5,{rise:-1})
  assert.ok(pos.x>225&&pos.y>=1.29)
  assert.equal(flight.toggle(),'no-site')
  assert.equal(flight.state.phase,'cruise')
  assert.ok(pos.y>0)
})

test('overhead structures block launch, trigger a climb and exclude landings under roofs',()=>{
  const scene=new Scene(),roof=new Mesh(new BoxGeometry(12,3,14))
  roof.position.set(238,25,300);scene.add(roof)
  const pos=new Vector3(238,2,300),flight=createFlight(pos,flat,ground(flat),scene)
  assert.equal(flight.toggle(),'sheltered')
  pos.x=210
  flight.toggle();advance(flight,2)
  for(let i=0;i<45&&pos.x<237;i++){
    flight.update(.1,{dx:1,fast:true})
    if(pos.x>=231.7)assert.ok(pos.y>26.5)
  }
  assert.ok(pos.x>=237&&pos.x<244)
  assert.equal(flight.toggle(),'diverted')
  advance(flight,10)
  assert.ok(!flight.active&&Math.abs(pos.x-238)>6&&pos.y===2)
})

test('world limits hold across ascent and the pilot can cancel a long descent',()=>{
  const pos=new Vector3(limits.east-20,2,limits.north+15),flight=createFlight(pos,flat,ground(flat))
  flight.toggle();advance(flight,2)
  advance(flight,23,{dx:1,dz:-1,rise:1,fast:true},.1)
  assert.equal(pos.x,limits.east)
  assert.equal(pos.z,limits.north)
  assert.ok(pos.y<=limits.top&&pos.y>limits.top-.1)
  flight.toggle();advance(flight,5)
  assert.equal(flight.state.phase,'landing')
  assert.equal(flight.toggle(),'resume')
  const current=pos.clone()
  advance(flight,2)
  assert.equal(flight.state.phase,'cruise')
  assert.ok(pos.distanceTo(current)<.001)
  flight.reset()
  assert.equal(flight.active,false)
  assert.equal(flight.state.blend,0)
})

// Exercise the public walker and input handlers without a browser or GPU.
function setupControls(t){
  class Element extends EventTarget{
    classList={toggle(){},add(){},remove(){}}
    dataset={}
    style={}
    getContext(){return new Proxy({},{get:()=>()=>({addColorStop(){}})})}
    getBoundingClientRect(){return {x:0,y:0,width:120,height:120}}
    setPointerCapture(){}
    setAttribute(name,value){this[name]=String(value)}
    querySelectorAll(){return []}
  }
  const ids={},el=id=>ids[id]??(ids[id]=new Element())
  const events=new EventTarget()
  const env={document:Object.assign(new Element(),{createElement:()=>new Element(),getElementById:el}),
    matchMedia:()=>({matches:false}),Path2D:class{moveTo(){}lineTo(){}},
    addEventListener:events.addEventListener.bind(events)}
  for(const [name,value] of Object.entries(env)){
    const previous=globalThis[name]
    t.after(()=>{if(previous===undefined)delete globalThis[name];else globalThis[name]=previous})
    globalThis[name]=value
  }
  const camera=new PerspectiveCamera(50,1.5,.1,12000),scene=new Scene(),root=new Group()
  const walker=createWalker({camera,canvas:el('canvas'),scene,terrain:flat,vector,walkway:ground(flat),
    avatar:{root,head:new Group(),update(){}},onTurn(){},fade:{value:0}})
  const key=(code,type='keydown')=>events.dispatchEvent(Object.assign(new Event(type),{code}))
  let now=0
  const frames=n=>{for(let i=0;i<n;i++)walker.update(.05,now+=50)}
  walker.show(true)
  return {key,walker,el,frames,root,events}
}

test('keyboard, independent touch controls, map pause and scenic reset share one flight state',t=>{
  const {key,walker,el,frames,root}=setupControls(t)
  key('KeyR');assert.equal(el('follow')['aria-pressed'],'true')
  key('KeyF');frames(40)
  assert.equal(el('follow')['aria-pressed'],'false')
  assert.ok(walker.flying&&root.visible)
  key('KeyP');assert.equal(walker.closeup,false)
  key('KeyV');frames(1);assert.equal(root.visible,false)
  key('KeyV');frames(1);assert.equal(root.visible,true)
  const start=walker.position.clone()
  el('joystick').onpointerdown({pointerId:4,clientX:60,clientY:0})
  el('flight-up').onpointerdown({pointerId:6,preventDefault(){}})
  frames(24)
  assert.ok(walker.position.y>start.y+4&&Math.hypot(walker.position.x-start.x,walker.position.z-start.z)>5)
  walker.show(false);walker.show(true);frames(15)
  assert.ok(walker.flying&&walker.flight.speed===0&&walker.flight.climb===0)
  const y=walker.position.y
  el('flight-up').onpointerdown({pointerId:8,preventDefault(){}})
  el('flight-up').onpointerup({pointerId:8})
  frames(20)
  assert.ok(walker.position.y>y+.3&&walker.position.y<y+2)
  key('KeyQ');frames(10);key('KeyQ','keyup')
  assert.ok(walker.flight.climb<0)
  key('Space');frames(10);key('Space','keyup')
  assert.ok(walker.flight.climb>0)
  walker.spawn(2);frames(1)
  assert.ok(!walker.flying&&!walker.closeup&&root.visible)
  assert.equal(el('flight')['aria-pressed'],'false')
  assert.equal(walker.position.y,2)
})

test('direction buttons respond to a short tap, manual takeover, cancellation and simultaneous ascent',t=>{
  const {el,walker,frames,events}=setupControls(t)
  const p=walker.position,from=p.clone()
  const forward=el('move-forward'),pointer={pointerId:12,preventDefault(){}}
  el('follow').onclick()
  forward.onpointerdown(pointer)
  forward.onpointerup(pointer)
  assert.equal(el('follow')['aria-pressed'],'false')
  frames(14)
  assert.ok(p.distanceTo(from)>.2&&p.distanceTo(from)<.65)
  const paused=p.clone()
  frames(7)
  assert.ok(p.equals(paused))
  forward.onpointerdown(pointer)
  forward.onpointercancel({...pointer,type:'pointercancel'})
  frames(10)
  assert.ok(p.equals(paused))
  el('move-back').onclick({detail:0})
  frames(14)
  assert.ok(p.distanceTo(from)<.04)
  el('flight').onclick()
  frames(40)
  const above=p.clone()
  el('move-right').onpointerdown(pointer)
  el('flight-up').onpointerdown({...pointer,pointerId:13})
  frames(20)
  assert.ok(p.y>above.y+4&&Math.hypot(p.x-above.x,p.z-above.z)>5)
  events.dispatchEvent(new Event('blur'))
  const after=p.clone()
  frames(12)
  assert.ok(p.equals(after))
  el('move-left').onpointerdown(pointer)
  frames(15)
  assert.ok(p.distanceTo(above)<after.distanceTo(above))
  walker.spawn(0)
  frames(4)
  assert.ok(!walker.flying&&p.distanceTo(from)<.001)
})
