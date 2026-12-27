import { AnimationMixer, Group, MathUtils } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { attachHead } from './neck.js'
import { flightPose } from './flightPose.js'
import { attachJetpack } from './jetpack.js'
import { bridgeFooting } from './footing.js'

// The source rig faces +Z. Keep the outer root free for the navigation heading.
const scale = 0.96
const walkStride = 1.4958644 * scale
const runStride = 2.3572972 * scale

/**
 * A 1.75 m visitor with feet at the origin. Forward is local -Z.
 * update takes seconds, ground speed (m/s), and an optional flight layer
 * { blend: 0..1, speed: m/s, climb: m/s, bank: radians, positive right }.
 */
export async function createAvatar(headFactory) {
  const [{ scene, animations }, face] = await Promise.all([
    new GLTFLoader().loadAsync('./avatar/visitor.glb'),
    headFactory?.()
  ])
  const root = new Group()
  root.name = 'Visitor'
  scene.traverse(object => {
    if (!object.isSkinnedMesh) return
    object.castShadow = object.receiveShadow = true
    object.frustumCulled = false
    object.material.map.anisotropy = 4
  })
  const fitNeck=face && attachHead(scene,face,scale)
  const flightMotion=flightPose(scene)
  const jetpack=attachJetpack(scene)
  scene.scale.setScalar(scale)
  scene.position.y = -0.002
  scene.rotation.y = Math.PI
  root.add(scene)
  const feet=bridgeFooting(root,scene)

  const mixer = new AnimationMixer(scene)
  const action = name => mixer.clipAction(animations.find(c => c.name === name)).play()
  const idle = action('idle')
  const walk = action('walk').setEffectiveWeight(0)
  const run = action('run').setEffectiveWeight(0)
  mixer.update(0)
  fitNeck?.()
  let moving = 0, running = 0, phase = 0

  function update(dt, speed = 0, flight) {
    feet.restore()
    flightMotion.restore()
    dt = MathUtils.clamp(dt, 0, 0.1)
    speed = Math.abs(speed)
    const strideWeight = MathUtils.smoothstep(speed, 1.9, 2.6)
    running = MathUtils.damp(running, strideWeight, 16, dt)
    moving = MathUtils.damp(moving, MathUtils.smoothstep(speed, 0.02, 0.49), 21, dt)
    idle.setEffectiveWeight(1 - moving)
    walk.setEffectiveWeight(moving * (1 - running))
    run.setEffectiveWeight(moving * running)
    // Both clips begin at right-foot support. Use one phase for continuous foot
    // contact through a gait change. The controller alone moves the root.
    const stride = MathUtils.lerp(walkStride, runStride, running)
    phase = (phase + dt * Math.min(speed / stride, 1.95)) % 1
    walk.paused = run.paused = true
    walk.time = phase * walk.getClip().duration
    run.time = phase * run.getClip().duration
    mixer.update(dt)
    if(!flight?.blend)feet.apply()
    flightMotion.apply(dt,flight)
    jetpack.update(dt,flight)
    face?.update?.(dt,speed)
    fitNeck?.()
  }

  function dispose() {
    mixer.stopAllAction()
    mixer.uncacheRoot(scene)
    jetpack.dispose()
    root.removeFromParent()
    face?.root.removeFromParent()
    face?.dispose?.()
    const resources = new Set()
    scene.traverse(node => {
      if (!node.isSkinnedMesh) return
      for (const item of [node.geometry, node.skeleton, node.material, node.material.map, node.material.normalMap]) {
        if (item) resources.add(item)
      }
    })
    for (const item of resources) item.dispose()
  }
  return { root, update, dispose, head:face?.root ?? null }
}
