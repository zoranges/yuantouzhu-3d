import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {places,project,unproject,locate,readTerrain} from '../src/geo.js'

const raw=readFileSync(new URL('../public/data/relief.bin',import.meta.url))
const terrain=readTerrain(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength))
test('local projection is reversible across the park',()=>{
  for(const {x,z} of places) {
    const [a,b]=project(...unproject(x,z))
    assert.ok(Math.hypot(a-x,b-z)<.00001)
  }
})
test('bridge passage stays below water and both approaches are on land',()=>{
  assert.ok(terrain.height(0,0)<0)
  assert.ok(terrain.height(-2,10)>0)
  assert.ok(terrain.height(2,-10)>0)
})
test('all viewpoints are above the local surface',()=>{
  for(const p of places) {
    const [x,y,z]=p.eye
    assert.ok(y>terrain.height(x,z),p.name)
    assert.ok(y>0,p.name)
  }
})
test('WGS84 location picks the nearest point and keeps horizontal accuracy',()=>{
  const fix=locate({longitude:120.219566,latitude:31.527815,accuracy:12})
  assert.ok(fix.covered)
  assert.equal(fix.nearest.name,'樱花谷')
  assert.ok(fix.nearest.d<3)
  assert.equal(fix.accuracy,12)
})
test('distant locations never get snapped to a park landmark',()=>{
  assert.equal(locate({longitude:120.3,latitude:31.51,accuracy:8}).covered,false)
})
test('ferry and island are georeferenced consistently',()=>{
  const vector=JSON.parse(readFileSync(new URL('../public/data/park.json',import.meta.url)))
  const [x,z]=vector.ferry.at(-1)
  const [lng,lat]=unproject(x,z)
  assert.ok(Math.abs(lng-120.18841)<.002)
  assert.ok(Math.abs(lat-31.521726)<.001)
  assert.ok(terrain.height(-2257,1194)>15)
  assert.ok(terrain.height(-1150,380)<0)
})
