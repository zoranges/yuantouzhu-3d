import * as T from 'three'

// All sculpt controls are millimetres from the ear midpoint, facing +Z.
// Cross sections are [height, half breadth, foremost point, back, widest plane].
// Nonuniform Hermite interpolation keeps the small sections under the lip smooth.
const skull=[
  [-96,.5,73,72,72.5],[-95,10,80,57,69],[-91,19,88,36,60],
  [-84,28,92,17,49],[-76,38,94,5,38],[-68,46,94,-5,29],
  [-56,54,98,-22,23],[-43,58,99,-51,17],[-26,63,96,-76,10],
  [-8,69,94,-91,5],[7,71,95,-97,3],[20,72,96,-99,2],
  [38,73,98,-97,1],[57,73,96,-92,0],[77,71,88,-83,0],
  [93,65,75,-73,-1],[109,55,58,-60,-2],[121,37,38,-42,-2],
  [129,14,14,-19,-2],[130,.1,-1.9,-2.1,-2]
]
const mane=[
  [-81,29,-30,-43,-37],[-69,50,-9,-59,-28],[-49,65,12,-85,-22],
  [-29,72,41,-97,-16],[-16,74,88,-105,-11],[-5,76,103,-109,-8],
  [14,84,112,-112,-4],[34,91,115,-115,0],[53,93,115,-113,2],
  [72,92,111,-108,3],[93,84,104,-99,4],[112,73,90,-86,4],
  [127,58,72,-70,3],[141,35,43,-45,2],[147,17,22,-22,1],[149,.1,.1,-.1,0]
]
function section(rows,y) {
  let i=0
  while(i<rows.length-2&&rows[i+1][0]<y)i++
  const a=rows[Math.max(0,i-1)],b=rows[i],c=rows[i+1],d=rows[Math.min(rows.length-1,i+2)]
  const span=c[0]-b[0],t=(y-b[0])/span,k=t*(1-t)
  const interp=j=>b[j]+(c[j]-b[j])*t*t*(3-2*t)+span*k*((1-t)*(c[j]-a[j])/(c[0]-a[0])-t*(d[j]-b[j])/(d[0]-b[0]))
  const out=[]
  for(let j=1;j<b.length;j++)out.push(interp(j))
  return out
}
const {smoothstep:smooth,lerp}=T.MathUtils
const bell=(x,y=0)=>Math.exp(-x*x-y*y)

// Add depth in the facial plane to the bridge, tip, alae, philtrum, lips,
// zygoma, brow, orbital rim and lids. The cheeks recede behind the eyes.
export function features(x,y) {
  x=Math.abs(x)
  const q=x-32.3,ey=y-12.8-.09*q
  const lip=y+54-2*(x/26)**2
  const bridge=bell(x/10,(y+6)/28)*11.5+bell(x/16,(y-12)/27)*2.6
  const tip=bell(x/10.3,(y+24)/10.7)*16.7+bell(x/5.6,(y+31)/6.4)*4.25
  const wings=bell((x-10.4)/4.9,(y+28)/6.1)*9.2-bell((x-8.2)/3.6,(y+32)/1.7)*3.7
  const eye=-8.6*bell(q/23,(ey-1)/12)+4.6*bell(q/14,ey/7.4)
    +.83*bell(q/15,(ey-4)/2.2)-.7*bell(q/16,(ey-6.5)/1.25)
    +.76*bell(q/14,(ey+5)/2.3)
  const brow=3.2*bell(q/24,(ey-13)/8)
  const cheeks=3.9*bell((x-40)/23,(y+6)/17)-2.8*bell((x-50)/14,(y+34)/16)
  const lips=bell(x/21)*(3.8*bell((lip-3.8+.8*bell(x/3))/3.65)+4.6*bell((lip+4.1)/4.1)-1.36*bell(lip/1.1))
    -1.7*bell((x-24)/4,lip/4)-1.7*bell(x/2.7,(y+41)/6)
  const chin=2.1*bell(x/18,(y+79)/11)-1.4*bell(x/19,(y+67)/5)
  return bridge+tip+wings+eye+brow+cheeks+lips+chin
}

function grid(w,h,point,reverse=false) {
  const position=[],uv=[],indices=[]
  for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
    const [x,y,z,u,v]=point(i/w,j/h)
    position.push(x,y,z);uv.push(u,v)
    if(!i||!j)continue
    const a=j*(w+1)+i,b=a-w-1
    if(reverse)indices.push(b-1,a-1,b,b,a-1,a)
    else indices.push(b-1,b,a-1,b,a,a-1)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
const angle=u=>{const a=(u-.5)*2;return Math.PI*a*(.59+.41*a*a)}
// One open-ended skin surface, from the collar up to the crown. Each row is
// [parameter, breadth radius, height at throat/side/nape, depth at those same
// points, roundness]. The rows turn under the chin before reaching the lips.
// The back of the neck rises almost vertically into the occipital curve.
const throat=[
  [0,46,-124,-106,-82,41,-7,-56,1],
  [1,44,-117,-96,-75,40,-6.8,-57,1],
  [2,42,-108,-87,-69,39,-5.6,-58,1],
  [3,42.2,-102,-78,-64,42,-4,-60,1],
  [4,44,-98.5,-71,-59,52,-.6,-63,1.05],
  [5,48.6,-96,-66,-55,68,4,-67,1.24],
  [6,51.8,-93,-61,-52,82,9,-69,1.16],
  [7,53.1,-85,-57,-49,92,13,-71,.97],
  [8,54,-73,-54,-46,94,16,-72,.82],
  [9,56,-56,-49,-42,98,17,-73,.74],
  [10,58.5,-43,-42,-38,99,16,-75,.7],
  [11,63,-26,-26,-26,96,10,-76,.7],
  [12,69,-8,-8,-8,94,5,-91,.7]
]
function jawSample(a,t) {
  const c=Math.cos(a),s=Math.sin(a),f=Math.max(c,0)
  const [w,yf,ys,yb,zf,zs,zb,round]=section(throat,t)
  const y=ys+(yf-ys)*f**2.65+(yb-ys)*Math.min(0,c)**2
  const muscle=bell((Math.abs(a)-1.06-t*.12)/.26)*bell((t-2.4)/2.7)*2.1
  const x=s*(w+muscle)
  const z=zs+(zf-zs)*f**round+(zs-zb)*Math.min(0,c)+c*muscle
    +1.5*bell(x/8,(y+113)/5)*f
    +features(x,y)*smooth(c,.1,.53)*smooth(t,5,8.5)
  const rear=1-smooth(z,-21,22)
  const mastoid=smooth(t,0,5)*(1-smooth(t,5,11))*rear
  // Behind the ear the jaw ridge dies out into the nape. Let cross-section
  // breadth follow height here rather than carrying the bony ridge around.
  const height=y+5*mastoid
  const neckWidth=43+20*smooth(height,-86,-19)
  const taper=rear*smooth(t,0,3)*(1-smooth(t,8,11))
  return [lerp(x-2*s*mastoid,neckWidth*s,.86*taper),height,z]
}

export function faceSurface(low=false) {
  const across=low?58:208,steps=low?2:5,join=11*steps,rows=join+(low?35:117)
  const g=grid(across,rows,(u,v)=>{
    const a=angle(u),c=Math.cos(a),j=Math.round(v*rows)
    let x,y,z
    if(j<join) {
      [x,y,z]=jawSample(a,j/steps)
    }else{
      y=-26+156*(j-join)/(rows-join)
      const [w,front,back,center]=section(skull,y)
      x=w*Math.sin(a)
      const depth=lerp(.70,1,smooth(y,42,98))
      z=c<0?center+(center-back)*c:
        center+(front-center)*Math.pow(c,depth)+features(x,y)*smooth(c,.1,.53)
    }
    // Turn the texture inward near the mandible. The atlas outside the
    // silhouette contains the reference background, not side-of-neck skin.
    const guide=section(skull,Math.max(-93,y))[0]
    const tuck=1-.19*smooth(Math.abs(x/guide),.57,1)*(1-smooth(y,-48,-22))
    const projected=lerp(Math.min(Math.abs(x)*tuck,guide*.85),Math.abs(x),smooth(y,-55,-29))
    return [x,y,z,(632+Math.sign(x)*projected*4.77)/1254,1-(725-y*4.77)/1254]
  })
  const band=new Float32Array(g.attributes.position.count)
  for(let i=0;i<band.length;i++)band[i]=Math.floor(i/(across+1))/steps
  g.setAttribute('contour',new T.BufferAttribute(band,1))
  g.userData.neck={across,steps,angles:Array.from({length:across+1},(_,i)=>angle(i/across))}
  return g
}

// A cupped outer helix, recess, antihelix and lobe. Map the small ear
// region to the outside, independent of the frontal projection on the jaw.
export function earSurface(side,low=false) {
  return grid(low?24:64,low?9:25,(u,t)=>{
    const a=u*Math.PI*2,r=Math.sin(t*Math.PI),f=Math.cos(t*Math.PI)
    const p=Math.cos(a)*r,q=Math.sin(a)*r
    const x=p*(11.7+1.9*q)+2.75*q
    const y=27*q-6.7
    const lobe=bell(p/.6,(q+.69)/.28)
    const ridge=4.3*bell((r-.81)/.132)+2.8*bell((p-.11)/.26,(q-.02)/.54)
    const hollow=4*bell((p+.18)/.4,(q-.04)/.49)
    const z=-x*1.24-y*.17+f*(6.2+2.8*lobe)+(ridge-hollow)*smooth(f,0,.45)
    return [side*(73+x),y,z,(631+side*(343+40*p+24*q))/1254,1-(768-105*q)/1254]
  },side>0)
}

function hairPoint(a,t) {
  const c=Math.cos(a),s=Math.sin(a)
  const n=Math.sin(a*23+1.2)+.44*Math.sin(a*39)+.3*Math.sin(a*71)
  const bottom=-4-3.25*n-6*smooth(c,.5,.72)-62*smooth(-c,.015,.59)
    +21*bell((c-.012)/.18)-12*bell((c-.365)/.127)
  const y=lerp(bottom,149,t)
  const [w,front,back,center]=section(mane,y)
  const groove=bell((w*s-44)/8.7,(y-118)/32)*smooth(c,-.75,.1)
  const ripple=Math.sin(25*a-2.3*t+Math.sin(t*7))+.44*Math.sin(47*a+4*t)
  const fuzz=lerp(1.65,.16,smooth(t,0,1))*ripple
  const x=(w+fuzz)*s-6.5*smooth(y,90,148)-1.6*smooth(y,-5,27)
  const forelock=bell(x/14,(y-13)/19)*8.2
  const z=center+(c>0?front-center:center-back)*c+(fuzz-7*groove)*c
    +smooth(c,.5,1)*(forelock-11*(1-smooth(y,15,58)))
  return [x,y-6*groove,z,a,t]
}
export function hairSurface(low=false) {
  return grid(low?68:182,low?26:72,(u,t)=>hairPoint((u-.5)*2*Math.PI,t))
}

// Secondary strands break up the silhouette at the temples, crown and nape.
// Each is a tapered, swept ribbon on the skull, batched into one draw call.
export function flyaways() {
  const pos=[],uv=[],index=[]
  let seed=29
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  for(let j=0;j<520;j++){
    const side=rand()>.5?1:-1
    const top=j<120
    const end=side*(top?.9+rand()*2.1:1.17+rand()*1.97)
    const sway=top?.64:rand()*.36-.17
    const width=.08+rand()**3*.55
    const hi=top?.90+rand()*.09:.23+rand()*.59
    const lo=top?hi-.15-rand()*.27:rand()*.12-.02
    const lift=1.1+rand()*2.3,light=rand(),len=rand()*6
    for(let i=0;i<=14;i++){
      const p=i/14,t=lerp(hi,lo,p),a=end-side*sway*(1-p)**2
      const [x,y,z]=hairPoint(a,t)
      const rise=-3+(lift+2)*Math.sin(p*2.31),r=rise*(1-t*t)
      const k=pos.length/3,b=width*(1-p*p)
      for(const sign of [-1,1]){
        pos.push(x+Math.sin(a)*r+sign*b*Math.cos(a),y+rise*t*t-len*p**6,z+Math.cos(a)*r-sign*b*Math.sin(a))
        uv.push(light,p)
      }
      if(i)index.push(k-2,k-1,k,k-1,k+1,k)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
