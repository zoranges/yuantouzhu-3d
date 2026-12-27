// Vite utility. Open /output/export-head.html to bake and inspect the GLB.
// Nothing from this module is included in the scenic viewer.
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { createFace } from '../src/face.js'

const pad=8

// Bounds include the neck down to the collar. Float32 positions may put
// a nominal 300 mm model a few nanometres above the limit on readback.
export function validateHeadSize(size) {
  if(!(size.y>.21&&size.y<=.30+1e-7)){
    throw new Error('含颈头模高度异常，请检查毫米换算，最大高度为 30 厘米。')
  }
}

// The source's UVs are projection coordinates, angles or strand parameters.
// Recover row length from either winding of faceShape.grid's first quad.
function unroll(geometry,width,height,strands) {
  const uv=geometry.attributes.uv
  const result=new T.BufferAttribute(new Float32Array(uv.count*2),2)
  const columns=Math.max(...geometry.index.array.subarray(0,6))-1
  const rows=uv.count/columns
  if(!strands&&(!Number.isInteger(rows)||geometry.index.count!==6*(columns-1)*(rows-1))){
    throw new Error('Unexpected head grid. Check faceShape.grid before baking.')
  }
  for(let i=0;i<uv.count;i++) {
    const u=strands?uv.getX(i):(i%columns)/(columns-1)
    const v=strands?uv.getY(i):1-Math.floor(i/columns)/(rows-1)
    result.setXY(i,(pad+u*(width-2*pad))/width,(pad+v*(height-2*pad))/height)
  }
  return result
}

function bakeMaterial(material) {
  // Replace just the raster coordinates and final colour. This retains the
  // actual source UV sampling, hair cutouts, skin edge treatment and eyelids.
  const vertexShader='attribute vec2 bakeUV;\n'+material.vertexShader.replace(
    /gl_Position\s*=\s*[^;]+;/,'gl_Position=vec4(bakeUV*2.-1.,0.,1.);')
  const alpha=material.defines.FRINGE?'alpha':'1.'
  const fragmentShader=material.fragmentShader.replace(
    /gl_FragColor\s*=\s*[^;]+;/,`gl_FragColor=sRGBTransferOETF(vec4(base,${alpha}));`)
    .replace('#include <colorspace_fragment>','')
  if(!vertexShader.includes('bakeUV*2.')||!fragmentShader.includes('sRGBTransferOETF(vec4(base')){
    throw new Error('Head shader changed. Check the albedo output in bakeMaterial.')
  }
  return new T.ShaderMaterial({
    uniforms:material.uniforms,defines:material.defines,vertexShader,fragmentShader,
    side:T.DoubleSide,blending:T.NoBlending,depthTest:false,depthWrite:false,toneMapped:false
  })
}

// Duplicate the boundary pixels under bilinear filtering and lower mips.
// Interior discarded texels stay transparent so the fringe remains cut out.
function gutter(data,w,h) {
  const rgba=new Uint32Array(data.buffer)
  for(let y=pad;y<h-pad;y++) {
    const a=y*w,b=a+w
    rgba.fill(rgba[a+pad],a,a+pad)
    rgba.fill(rgba[b-pad-1],b-pad,b)
  }
  for(let y=0;y<pad;y++) {
    rgba.copyWithin(y*w,pad*w,(pad+1)*w)
    rgba.copyWithin((h-1-y)*w,(h-pad-1)*w,(h-pad)*w)
  }
}

function bakePart(renderer,source,report) {
  const {geometry,material,name}=source
  const skin=!!material.defines.FACIAL,fringe=!!material.defines.FRINGE
  const strands=name==='Loose strands'
  const hair=fringe||strands
  const [w,h]=(skin?[2048,1536]:fringe?[3072,1024]:strands?[512,32]:[512,512])
    .map(n=>Math.min(n,renderer.capabilities.maxTextureSize))
  const uv=unroll(geometry,w,h,strands)

  // A strand has a single fibre tone along its length. Bake the original
  // shader over its full parameter domain, retaining all 520 swept ribbons.
  const surface=strands?new T.PlaneGeometry(2,2):geometry.clone()
  surface.setAttribute('bakeUV',strands?unroll(surface,w,h,true):uv)
  const pass=new T.Mesh(surface,bakeMaterial(material))
  pass.frustumCulled=false
  const target=new T.WebGLRenderTarget(w,h,{depthBuffer:false,colorSpace:T.NoColorSpace})
  const pixels=new Uint8Array(w*h*4)
  const previous=renderer.getRenderTarget()
  const clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
  try{
    renderer.setRenderTarget(target)
    renderer.setClearColor(0,0)
    renderer.clear()
    renderer.render(pass,new T.OrthographicCamera(-1,1,1,-1,0,1))
    // Readback row 0 is UV v=0. glTF and an unflipped DataTexture both
    // interpret that row as the top of the image, with no second inversion.
    renderer.readRenderTargetPixels(target,0,0,w,h,pixels)
  } finally {
    renderer.setRenderTarget(previous)
    renderer.setClearColor(clear,alpha)
    target.dispose()
    pass.material.dispose()
    surface.dispose()
  }
  gutter(pixels,w,h)
  let cut=0,feathered=0
  for(let i=3;i<pixels.length;i+=4){
    if(pixels[i]===0)cut++
    if(pixels[i]>0&&pixels[i]<255)feathered++
  }
  if((fringe&&(cut===0||cut===w*h||!feathered))||(!fringe&&(cut||feathered))){
    throw new Error(name+' has unexpected alpha coverage ('+cut+' transparent texels).')
  }
  const texture=new T.DataTexture(pixels,w,h,T.RGBAFormat)
  texture.name=name+' · albedo'
  texture.flipY=false
  texture.colorSpace=T.SRGBColorSpace
  texture.generateMipmaps=true
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  const pbr=new T.MeshStandardMaterial({
    name,map:texture,side:material.side,metalness:0,roughness:hair?.57:.73,
    transparent:fringe,depthWrite:!fringe
  })
  // Bake the detail group's millimetre-to-metre transform into positions.
  const out=geometry.clone().applyMatrix4(source.matrixWorld)
  out.setAttribute('uv',uv)
  // At ear poles and tapered ribbon tips one endpoint belongs only to a
  // collapsed triangle. Reuse its coincident partner's normal for glTF.
  const normal=out.attributes.normal,vector=new T.Vector3()
  for(let i=0;i<normal.count;i++){
    if(vector.fromBufferAttribute(normal,i).lengthSq()<1e-8)normal.copyAt(i,normal,i===0?1:i-1)
  }
  const mesh=new T.Mesh(out,pbr)
  mesh.name=name
  report.push({name,width:w,height:h,triangles:out.index.count/3,transparent:cut,feathered})
  return mesh
}

export async function exportHead(renderer) {
  const face=await createFace()
  const model=new T.Group(),parts=[]
  model.name='Visitor head'
  try{
    // createFace() starts with open eyes, zero gaze shift and no animation.
    face.root.updateMatrixWorld(true)
    const detail=face.root.getObjectByProperty('isLOD',true)?.levels[0]?.object
    if(!detail)throw new Error('The high-detail head was not found.')
    for(const source of detail.children) {
      if(source.isMesh)model.add(bakePart(renderer,source,parts))
    }
    validateHeadSize(new T.Box3().setFromObject(model).getSize(new T.Vector3()))
    const buffer=await new GLTFExporter().parseAsync(model,{binary:true,onlyVisible:false})
    return {buffer,parts}
  } finally {
    face.dispose()
    for(const mesh of model.children) {
      mesh.geometry.dispose()
      mesh.material.map.dispose()
      mesh.material.dispose()
    }
  }
}
