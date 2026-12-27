import * as T from 'three'
import { random, tau } from './geometry.js'

// Local crown centres, horizontal spread, and number of falling / resting petals.
// Separate sources let a gust pass down the causeway instead of filling the sky.
const crowns = [
  [-4.2, 2, 4.3, 3.6, 54], [-3.15, -2.35, 3.2, 1.73, 26], [1.81, 5.3, 3.1, 3, 33],
  [-2.7, 10, 3.6, 3.8, 54], [.5, -9.2, 3.5, 3.8, 64],
  [-3, 20, 3, 5, 29], [2, 28, 3, 4, 20], [3, -18, 4, 5, 25],
  [6, -28, 3, 6, 24], [9, -37, 3, 4, 18], [27, -6, 3, 8, 14],
  [20, -53, 4, 4, 36], [31, -50, 3, 4, 26],
  [-8, 68, 4, 4, 32], [4, 63, 3, 5, 33], [-34, 72, 6, 5, 27],
  [-124, 80, 4, 4, 16], [-106, 65, 3, 4, 15],
  [730, 105, 4, 7, 53], [746, 100, 4, 6, 37],
  [720, 81, 4, 11, 42], [737, 64, 12, 4, 43], [756, 81, 5, 12, 34],
  [697, 109, 7, 5, 19], [709, 98, 6, 8, 26]
]

function petalGeometry() {
  // Five cross-sections of a shallow cup. The central notch splits the lip.
  const points = [], colours = [], indices = []
  for (const [row, [z, width, rise, curl]] of [
    [-.50,.028,.025,.005], [-.25,.23,0,.045], [.08,.36,-.028,.087],
    [.34,.32,.005,.09], [.51,.19,.053,.037]
  ].entries()) {
    for (let j = 0; j < 5; j++) {
      const x = j * .5 - 1
      const tip = row === 4 ? (j === 2 ? -.127 : -.065 * x * x) : 0
      points.push(x * width, rise + curl * x * x + .028 * x * z, z + tip)
      colours.push(.97 + .055 * row, .196 + .139 * row + .061 * x * x, .47 + .093 * row)
      if (row && j) {
        const k = row * 5 + j
        indices.push(k-6,k-1,k,k-6,k,k-5)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colours, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

export function addPetalWind(scene, terrain, walkway, { mobile, slow, reduced } = {}) {
  if (reduced) return () => {}
  const rng = random(46024), smooth = T.MathUtils.smoothstep
  const surface = terrain.surface ?? terrain.height
  const zones = crowns.map(([x,z,rx,rz,n]) => ({
    x,z,rx,rz,y:Math.max(1.45,surface(x,z)), last:-Infinity,
    petals:Array.from({length:Math.ceil(n * (slow ? .42 : mobile ? .67 : 1))}, () => ({}))
  }))
  const capacity = zones.reduce((sum,z) => sum + z.petals.length, 0)
  const state = new T.InstancedBufferAttribute(new Float32Array(capacity * 2), 2)
  state.setUsage(T.DynamicDrawUsage)
  const geo = petalGeometry()
  geo.setAttribute('petalState', state)
  const material = new T.ShaderMaterial({
    side:T.DoubleSide, transparent:true, depthWrite:false, forceSinglePass:true, vertexColors:true,
    vertexShader:`
      attribute vec2 petalState;
      varying vec4 rgba;
      void main() {
        vec3 n = normalize(mat3(instanceMatrix) * normal);
        float sunlight = abs(dot(n, normalize(vec3(.91, 1.23, -.65))));
        vec3 tint = mix(color, vec3(1.15,1.04,1.03), petalState.y);
        rgba = vec4(tint * (.76 + .52 * sunlight), petalState.x);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader:`
      varying vec4 rgba;
      void main() {
        gl_FragColor = rgba;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const mesh = new T.InstancedMesh(geo,material,capacity)
  mesh.name = '樱花随风'
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.count = 0
  scene.add(mesh)
  const matrix = new T.Matrix4(), angle = new T.Euler(0,0,0,'YXZ'), scale = new T.Vector3()

  function release(p, zone, t, initial) {
    p.x = zone.x + (rng()*2-1) * zone.rx
    p.z = zone.z + (rng()*2-1) * zone.rz
    const h = 3.9 + rng()*3.5
    p.y = Math.max(zone.y - 1.2, surface(p.x,p.z), 1.45) + h
    p.fall = .59 + rng()*.54
    p.speed = .64 + rng()*.65
    p.phase = rng()*tau
    p.spin = (1.7 + rng()*3.2) * (rng()<.5 ? -1 : 1)
    p.size = .03 + rng()*.023
    p.tint = rng()*.73
    p.rest = -1
    if (initial) {
      // Pre-roll each newly visible cluster at different points in its fall.
      p.age = rng() * h / p.fall
      p.x += p.age * p.speed
      p.z += p.age * .27
      p.y -= p.age * p.fall
    } else {
      // Most releases occur on the rising gust, with a few strays in between.
      const next = (.82 + rng()*1.13 - (t*.85 - p.x*.12 - p.z*.09)) % tau
      p.age = -(rng() < .68 ? (next + tau) % tau / .85 : rng()*2.5)
    }
  }
  return function updatePetals(t, camera) {
    const eye = camera.position
    let count = 0
    for (const zone of zones) {
      const d2 = (eye.x-zone.x)**2 + (eye.z-zone.z)**2 + (eye.y-zone.y-4)**2
      if (d2 > 105*105) continue
      const dt = Math.max(0, t-zone.last)
      zone.last = t
      for (const p of zone.petals) {
        if (dt > .65) release(p,zone,t,true)
        else p.age += dt
        if (p.age < 0) continue
        const step = dt > .65 ? 0 : Math.min(dt,p.age)
        const gust = .5+.5*Math.sin(t*.85-p.x*.12-p.z*.09)
        const wave = p.phase + p.age*(2.3+.24*p.spin)
        let fade = smooth(p.age,0,.55), pitch, roll, yaw
        if (p.rest < 0) {
          p.x += step*(p.speed*(.48+gust) + .43*Math.sin(wave))
          p.z += step*(.15+.29*gust + .59*Math.cos(wave*.92))
          p.y -= step*(p.fall - .27*Math.sin(wave*1.43) - .17*gust)
          const land = surface(p.x,p.z)
          if (p.y < Math.max(4.42,land+.8)) {
            const floor = Math.max(0,walkway.surface(p.x,p.z) ?? land)
            if (p.y < floor+.009) {
              p.y = floor+.009
              p.rest = p.age
              p.life = floor === 0 ? 3.5+rng()*3 : 1.4+rng()*1.9
              p.floating = floor === 0
            }
          }
        }
        const resting = p.rest >= 0
        const contact = resting ? p.age-p.rest : 0
        const flutter = 1-smooth(contact,0,.23)
        pitch = flutter*(.5+1.14*Math.sin(wave))
        roll = flutter*1.25*Math.cos(wave*1.37)
        yaw = p.phase + (p.age-contact)*p.spin
        if (resting) {
          if (contact >= p.life) { release(p,zone,t,false); continue }
          fade *= 1-smooth(contact,p.life*.57,p.life)
          if (p.floating) {
            p.x += step*(.06+.065*gust)
            p.z += step*.027
            p.y = .011 + .003*Math.sin(wave)
            yaw += contact*.27
            pitch += .095*Math.cos(wave)
          }
        }
        const dist = Math.sqrt((p.x-eye.x)**2+(p.y-eye.y)**2+(p.z-eye.z)**2)
        fade *= smooth(dist,.48,1.4)*(1-smooth(dist,58,85))
        if (fade < .012) continue
        // Preserve silhouette beyond the near field without enlarging the petals at eye level.
        const size = p.size * (1+Math.min(2.8,Math.max(0,dist-4)*.074))
        angle.set(pitch,yaw,roll)
        matrix.makeRotationFromEuler(angle).scale(scale.setScalar(size)).setPosition(p.x,p.y,p.z)
        mesh.setMatrixAt(count, matrix)
        state.setXY(count++,fade*.89,p.tint)
      }
    }
    mesh.count = count
    mesh.visible = count > 0
    if (count) mesh.instanceMatrix.needsUpdate = state.needsUpdate = true
  }
}
