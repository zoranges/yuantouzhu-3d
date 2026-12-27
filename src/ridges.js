import * as T from 'three'

// Outer skyline only. It does not extend the navigation/collision domain.
export function distantHills(data){
  const h=new Uint16Array(data),n=401,coords=new Float32Array(n*n*3),index=[]
  if(h.length!==n*n)throw new Error('Invalid ridgeline grid')
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*n+i
    coords.set([(i-200)*50,h[k]?h[k]*.25:-1.5,(j-200)*50],3*k)
    if(i&&j&&(h[k]||h[k-1]||h[k-n]||h[k-n-1]))
      index.push(k-n-1,k-1,k-n,k-n,k-1,k)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(coords,3))
  geo.setIndex(index);geo.computeVertexNormals()
  const mat=new T.ShaderMaterial({
    vertexShader:`
      varying vec3 world;
      varying float slope;
      void main(){
        world=position;
        slope=dot(normal,normalize(vec3(.91,1.23,-.65)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 world;
      varying float slope;
      void main(){
        float d=length(cameraPosition-world);
        float veil=exp(-d*.000268)*(1.-smoothstep(7700.,9700.,d));
        vec3 blue=vec3(.13,.214,.297)+.063*slope;
        vec3 haze=vec3(1.03,1.13,1.21);
        vec3 ridge=mix(haze,blue,clamp(2.36*veil,0.,1.));
        gl_FragColor=vec4(ridge,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const hills=new T.Mesh(geo,mat)
  hills.name='太湖远山 · Copernicus GLO-30'
  return hills
}
