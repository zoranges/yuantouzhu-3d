import {
  BufferGeometry, Color, Float32BufferAttribute, Group, MathUtils,
  MeshStandardMaterial, SkinnedMesh, Uint16BufferAttribute, Vector3, Matrix4, DynamicDrawUsage
} from 'three'

// The GLB is Y-up, but its original Rocketbox mesh vertices and inverse binds
// are Z-up. The source head and the jacket have an identical collar boundary.
function collarLoop(body, oldHead) {
  const key = (p,i) => p.getX(i)+','+p.getY(i)+','+p.getZ(i)
  const p = body.geometry.attributes.position, h = oldHead.geometry.attributes.position
  const neck = new Set(), shared = new Map()
  for (let i=0;i<h.count;i++) if (h.getZ(i)<1.59) neck.add(key(h,i))
  for (let i=0;i<p.count;i++) if (p.getZ(i)>1.49 && neck.has(key(p,i))) shared.set(key(p,i),i)
  const angle = i => Math.atan2(p.getX(i), -p.getY(i))
  const loop = [...shared.values()].sort((i,j)=>angle(i)-angle(j))
  if (loop.length!==22) throw new Error('Unexpected visitor collar topology')
  return loop
}

function buildCollar(body, rim) {
  const {position,skinIndex,skinWeight} = body.geometry.attributes
  const {bones} = body.skeleton
  const joints = ['Bip01_Spine2','Bip01_Neck','Bip01_Head'].map(name=>bones.findIndex(b=>b.name===name))
  const vertices=[],colors=[],indices=[],weights=[],faces=[],collarHeight=[]
  // Ring height fraction, transverse and sagittal radii, forward offset.
  // The upper ring is shared with the bottom edge of the skin.
  const profile = [
    [0,0,0,0],[.04,.061,.056,.001],[.10,.057,.055,.001],
    [.18,.057,.055,.001],[.25,.056,.055,.0015],[.32,.055,.054,.002],
    [.34,.0545,.0535,.002],[.348,.0535,.0525,.002],[.352,.051,.051,.002],
    [.355,.0485,.049,.002]
  ]
  const n = rim.length
  for (let row=0;row<profile.length;row++) {
    const [t,width,depth,offset] = profile[row]
    for (let i=0;i<n;i++) {
      const at = rim[i]
      const x = position.getX(at), y = position.getY(at), h = position.getZ(at)
      const azimuth = Math.atan2(x,-y), side = Math.sin(azimuth), front = Math.cos(azimuth)
      collarHeight.push(t)
      if (!row) {
        // Copy all four influences exactly, including the small head weight
        // along the back of the collar, so no seam opens while looking around.
        vertices.push(x,y,h)
        for (let j=0;j<4;j++) {
          indices.push(skinIndex.getComponent(at,j))
          weights.push(skinWeight.getComponent(at,j))
        }
      } else {
        const blend = MathUtils.smoothstep(t,0,.33)
        const tendon=.0033*Math.exp(-(((Math.abs(azimuth)-.21-t*1.6)*3.8)**2))*Math.sin(t*Math.PI)
        const throat = .0035 * Math.exp(-(((t-.39)*8)**2)) * Math.max(front,0)**12
        const fold=Math.exp(-(((t-.32)*8)**2))*(.0012*Math.sin(azimuth*4)+.0014*Math.cos(azimuth*3))
        vertices.push(MathUtils.lerp(x,side*(width+tendon),blend),
          MathUtils.lerp(y,-front*(depth+tendon)-offset-throat,blend),MathUtils.lerp(h,1.641,t)+fold)
        const upper = MathUtils.smoothstep(t,.18,.91)
        const chest = (1-upper) * (1-MathUtils.smoothstep(t,0,.6))
        indices.push(...joints,0)
        weights.push(chest,1-upper-chest,upper,0)
        const a=(row-1)*n+i,b=(row-1)*n+(i+1)%n
        faces.push(a,b,a+n,b,b+n,a+n)
      }
      const shade=.81+.19*front
      colors.push(shade,shade,shade)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geo.setAttribute('color',new Float32BufferAttribute(colors,3))
  geo.setAttribute('collarHeight',new Float32BufferAttribute(collarHeight,1))
  geo.setAttribute('skinIndex',new Uint16BufferAttribute(indices,4))
  geo.setAttribute('skinWeight',new Float32BufferAttribute(weights,4))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  const material=new MeshStandardMaterial({color:0xe4d8c0,roughness:.88,vertexColors:true})
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float collarHeight; varying float heightT; varying vec3 rest;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n rest=position; heightT=collarHeight;')
    shader.fragmentShader='varying float heightT; varying vec3 rest;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float pores=fract(sin(dot(floor(rest*2400.),vec3(12.99,49.26,79.76)))*41136.);
      // A fine folded rib on the light undershirt follows the same weights
      // as the neck, fading detailed stitches out at normal walking distance.
      float arc=atan(rest.x,-rest.y)*98.+.4*cos(9.*heightT+rest.x*31.);
      float knit=1.-smoothstep(.8,4.,fwidth(arc));
      float rib=cos(arc)+.42*sin(2.*arc);
      float stitch=cos(rest.z*3100.+2.*sin(arc));
      float fibre=1.+knit*(.185*rib+.075*stitch+.31*(pores-.5));
      float hem=.55+.23*smoothstep(0.,.21,heightT)-.33*smoothstep(.345,.355,heightT);
      diffuseColor.rgb*=hem*fibre;
    `)
  }
  const neck = new SkinnedMesh(geo,material)
  neck.name='VisitorCollar'
  neck.bind(body.skeleton,body.bindMatrix)
  neck.castShadow=neck.receiveShadow=true
  neck.frustumCulled=false
  body.parent.add(neck)
  return neck
}

// Match all 22 corners exactly on both LODs. Intervening vertices lie on the
// same line segments as the collar, even during a rapid head turn. Only the
// first few rows move relative to the skull, with a smooth falloff to the jaw.
function attachSkin(geometry,collar,ring) {
  const {across,steps,angles}=geometry.userData.neck
  const {position,normal}=geometry.attributes
  for(const b of [position,normal])b.setUsage(DynamicDrawUsage)
  const width=across+1,rows=Math.floor(4.5*steps)
  const rest=position.array.slice(0,width*rows*3)
  const top=collar.geometry.attributes.position,start=top.count-ring.length
  const keys=[0]
  for(let j=0;j<ring.length-1;j++){
    const a=Math.atan2(top.getX(start+j),-top.getY(start+j)-.002)
    let i=keys.at(-1)+1
    while(i<across-1&&Math.abs(angles[i+1]-a)<Math.abs(angles[i]-a))i++
    keys.push(i)
  }
  keys.push(across)
  const spans=angles.map((a,i)=>{
    let j=0
    while(j<ring.length-1&&i>keys[j+1])j++
    return [(j+ring.length-1)%ring.length,j,(i-keys[j])/(keys[j+1]-keys[j])]
  })
  const weights=Array.from({length:rows},(_,j)=>1-MathUtils.smoothstep(j,0,rows))
  const delta=new Vector3(),side=new Vector3(),up=new Vector3(),tmp=new Vector3()
  const read=(out,i)=>out.fromBufferAttribute(position,i)
  const refresh=(b,count)=>{
    b.clearUpdateRanges()
    b.addUpdateRange(0,count*3)
    b.needsUpdate=true
  }
  return ()=>{
    for(let i=0;i<width;i++){
      const [a,b,t]=spans[i]
      delta.lerpVectors(ring[a],ring[b],t).sub(tmp.fromArray(rest,3*i))
      for(let j=0;j<rows;j++){
        const k=i+j*width
        tmp.fromArray(rest,k*3).addScaledVector(delta,weights[j])
        position.setXYZ(k,tmp.x,tmp.y,tmp.z)
      }
    }
    // Smooth over the coarse garment corners without softening the jaw.
    for(let j=0;j<=rows;j++){
      const span=1+Math.round(across*.029*(weights[j]??0))
      for(let i=0;i<width;i++){
        const k=j*width+i
        read(side,j*width+(i+span)%across).sub(read(tmp,j*width+(i+across-span)%across))
        read(up,k+width).sub(read(tmp,j?k-width:k))
        side.cross(up).normalize()
        normal.setXYZ(k,side.x,side.y,side.z)
      }
    }
    refresh(position,rows*width)
    refresh(normal,(rows+1)*width)
  }
}

function drapeNeck(head,collar,count){
  const ring=Array.from({length:count},()=>new Vector3())
  const bridges=[]
  head.traverse(node=>{
    if(node.geometry?.userData.neck)bridges.push(attachSkin(node.geometry,collar,ring))
  })
  const first=collar.geometry.attributes.position.count-count
  const toHead=new Matrix4()
  return ()=>{
    head.updateWorldMatrix(true,false)
    // SkinnedMesh updates its inverse bind only via updateMatrixWorld.
    // Keep it in the same frame as the skeleton before CPU skin sampling.
    collar.parent.updateWorldMatrix(true,false)
    collar.updateMatrixWorld(true)
    toHead.copy(head.matrixWorld).invert().multiply(collar.matrixWorld)
    for(let i=0;i<count;i++){
      collar.getVertexPosition(first+i,ring[i]).applyMatrix4(toHead).multiplyScalar(1000)
    }
    for(const update of bridges)update()
  }
}

function matchHands(body,skin) {
  const {position,uv} = body.geometry.attributes
  const tint = new Float32BufferAttribute(new Float32Array(position.count*3).fill(1),3)
  // Only the palms and fingers use the two UV islands below the sleeve cuffs.
  // Keep the original maps (skin creases, nails and normals) and all garment colours.
  const source = new Color(0xd89969)
  for (let i=0;i<position.count;i++) {
    if (Math.abs(position.getX(i))>.54 && uv.getY(i)>.827) {
      tint.setXYZ(i,skin.r/source.r,skin.g/source.g,skin.b/source.b)
    }
  }
  body.geometry.setAttribute('color',tint)
  body.material.vertexColors=true
}

// Call before applying the visitor's global scale, heading and animated pose.
export function attachHead(scene,face,avatarScale) {
  const parts = {}
  scene.traverse(o=>{ if (o.isSkinnedMesh) parts[o.material.name]=o })
  const {m024_body:body,m024_head:oldHead,m024_opacity:hair}=parts
  const skull = scene.getObjectByName('Bip01_Head')
  const skin = new Color(face.skinColor ?? 0xefb9a4)
  const rim=collarLoop(body,oldHead)
  const collar=buildCollar(body,rim)
  matchHands(body,skin)
  // Keep the original skeleton and animation targets; remove both old surfaces.
  for (const part of [oldHead,hair]) {
    part.removeFromParent()
    part.geometry.dispose()
    part.material.map?.dispose()
    part.material.normalMap?.dispose()
    part.material.dispose()
  }
  skull.updateWorldMatrix(true,false)
  const mount = new Group()
  mount.name='VisitorHeadMount'
  // In the unscaled model this places the ears 9.5 cm above the skull joint.
  // With the idle pose's slight downward pitch the eyes reach about 1.62 m.
  mount.position.copy(skull.worldToLocal(new Vector3(0,1.682,.012)))
  skull.getWorldQuaternion(mount.quaternion).invert()
  mount.scale.setScalar(1/avatarScale)
  skull.add(mount)
  mount.add(face.root)
  return drapeNeck(face.root,collar,rim.length)
}
