import {places,extra,clamp} from './geo.js'
import {createElement,MapPin} from 'lucide'
export function chart(canvas,pins,terrain,data,select) {
  const ctx=canvas.getContext('2d'), coords=new Map(), nodes=[]
  let x,z,s,fit,fix,visitor,selected=0,visible=false
  for(const [i,p] of [...places,...extra].entries()){
    const pin=i<places.length,el=document.createElement(pin?'button':'span')
    el.className=pin?'pin':'minor'
    if(pin) {
      const label=document.createElement('span')
      label.textContent=p.name;el.append(label,createElement(MapPin))
      el.onclick=()=>select(i)
    }else el.textContent=p.name
    pins.append(el);nodes.push({el,p,i,pin})
  }
  const paint=(g,ps,close=false)=>{
    if(!ps.length)return
    g.moveTo(...ps[0])
    for(let i=1;i<ps.length;i++)g.lineTo(...ps[i])
    if(close)g.closePath()
  }
  // Relief hillshade for the plan view, generated from the same local height field.
  const relief=document.createElement('canvas')
  relief.width=1600;relief.height=920
  const c=relief.getContext('2d'),raster=c.createImageData(1600,920)
  for(let j=0;j<920;j++)for(let i=0;i<1600;i++){
    const a=i*4-3200,b=j*4-1500,h=terrain.height(a,b)
    const shade=clamp((h-terrain.height(a-9,b-9))*3-h*.52,-60,20)
    raster.data.set([178+shade,207+shade*.62,154+shade*.72,255],4*(j*1600+i))
  }
  c.putImageData(raster,0,0)
  const land=new Path2D()
  for(const poly of data.shore)for(const ring of poly)paint(land,ring,true)
  function draw(){
    if(!visible)return
    const w=innerWidth,h=innerHeight,dpr=Math.min(devicePixelRatio,2)
    canvas.width=w*dpr;canvas.height=h*dpr
    const X=v=>(v-x)*s+w*.5,Z=v=>(v-z)*s+h*.5
    ctx.setTransform(dpr,0,0,dpr,0,0)
    ctx.save();ctx.translate(X(0),Z(0));ctx.scale(s,s)
    ctx.strokeStyle='#dcead5';ctx.lineWidth=6/s;ctx.stroke(land)
    ctx.fillStyle='#b2cf9a';ctx.fill(land,'evenodd')
    ctx.save();ctx.clip(land,'evenodd');ctx.drawImage(relief,-3200,-1500,6400,3680);ctx.restore()
    ctx.lineJoin=ctx.lineCap='round'
    for(const [width,p] of data.paths) {
      ctx.beginPath();paint(ctx,p);ctx.lineWidth=Math.max(width, (width>3?2.6:1.25)/s)
      ctx.strokeStyle=width>3?'#fff4cc':'#f6f5e4';ctx.stroke()
    }
    ctx.fillStyle='#70857c'
    for(const [,p] of data.houses){ctx.beginPath();paint(ctx,p,true);ctx.fill()}
    for(const p of data.piers){ctx.beginPath();paint(ctx,p);ctx.lineWidth=Math.max(2/s,4);ctx.strokeStyle='#ece2cb';ctx.stroke()}
    ctx.strokeStyle='#176987';ctx.setLineDash([7/s,6/s]);ctx.lineWidth=2/s;ctx.beginPath();paint(ctx,data.ferry);ctx.stroke()
    ctx.restore()
    // Fade the edges of the downloaded region without drawing a false shoreline.
    for(const [axis,p,dist] of [['x',X(-4600),480],['x',X(3600),-500],['y',Z(-2260),530],['y',Z(3460),-640]]) {
      const edge=axis==='x'?ctx.createLinearGradient(p,0,p+dist*s,0):ctx.createLinearGradient(0,p,0,p+dist*s)
      edge.addColorStop(0,'#a5d1da');edge.addColorStop(1,'rgba(165,209,218,0)')
      ctx.fillStyle=edge;ctx.fillRect(0,0,w,h)
    }
    const used=[]
    if(visitor)used.push([X(visitor.x),Z(visitor.z)+18])
    if(fix?.covered)used.push([X(fix.x),Z(fix.z)+20])
    for(const {el,p,i,pin} of nodes){
      const a=X(p.x),b=Z(p.z)
      const show=(i<6||s>(pin?1.1:.75))&&a>0&&a<w&&b>0&&b<h+25
      const crowded=used.some(([u,v])=>Math.abs(a-u)<(pin?77:60)&&Math.abs(b-v)<(pin?51:36))
      el.hidden=!show||(!pin&&crowded)
      if(el.hidden)continue
      el.classList.toggle('selected',i===selected)
      // Stagger close labels and draw a leader back to their actual coordinate.
      let u=a,v=b
      if(pin){
        const candidates=[[0,0],...(i===1?[[-80,35]]:[]),[-39,62],[42,-55],[0,-60],[0,61],[76,0],[-80,0],[70,-60],[-60,92],[25,112],[0,-118],[-114,-45],[114,55]]
        if(i<6 && s<.145 && !fix?.covered){
          const layouts=[[-41,-26],[-49,63],[1,-81],[10,67],[0,-127],[0,0]]
          candidates.unshift(layouts[i])
        }
        for(const [du,dv] of candidates){
          const xx=clamp(a+du,50,w-50),yy=b+dv
          if(yy<(w<760?174:132)||yy>h-42)continue
          if(used.some(([px,py])=>Math.abs(xx-px)<80&&Math.abs(yy-py)<54))continue
          u=xx;v=yy;break
        }
        const displaced=Math.hypot(a-u,b-v)>3
        el.classList.toggle('offset',displaced)
        if(displaced){
          ctx.strokeStyle='#2c675c';ctx.lineWidth=1.25
          ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(u,v-15);ctx.stroke()
          ctx.fillStyle='#17665d';ctx.beginPath();ctx.arc(a,b,4.5,0,Math.PI*2);ctx.fill()
          ctx.strokeStyle='white';ctx.lineWidth=1.8;ctx.stroke()
        }
      }
      used.push([u,v])
      el.style.left=u+'px';el.style.top=v+'px'
    }
    if(visitor) {
      const a=X(visitor.x),b=Z(visitor.z)
      ctx.beginPath();ctx.arc(a,b,7.5,0,Math.PI*2);ctx.fillStyle='#c14935';ctx.fill()
      ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke()
      ctx.font='bold 12px Microsoft YaHei';ctx.fillStyle='#853225';ctx.strokeStyle='#fff'
      ctx.strokeText('虚拟游客',a-24,b+24);ctx.fillText('虚拟游客',a-24,b+24)
    }
    if(fix?.covered){
      const a=X(fix.x),b=Z(fix.z)
      for(const [radius,fill,line] of [[fix.accuracy*s,'#147dfa35','#197aff70'],[8,'#187eff','white']]){
        ctx.beginPath();ctx.arc(a,b,radius,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill()
        ctx.strokeStyle=line;ctx.lineWidth=2;ctx.stroke()
      }
    }
    ctx.fillStyle='#246277';ctx.font='16px KaiTi';ctx.fillText('太  湖',X(-1270),Z(s<.15?1260:850))
    ctx.fillText('蠡  湖',X(1840),Z(-85))
    const meters=[5,10,20,50,100,200,500,1000,2000].find(q=>q*s>45)||2000
    const scale=document.querySelector('#scale')
    scale.style.width=meters*s+'px';scale.textContent=meters+' 米'
  }
  const reset=()=>{
    fit=Math.min((innerWidth-95)/4650,Math.max(130,innerHeight-220)/2050)
    s=Math.max(.046,fit);x=-260;z=innerWidth<760?-70:350;draw()
  }
  const zoom=(k,a=innerWidth/2,b=innerHeight/2)=>{
    const ns=clamp(s*k,Math.max(.046,Math.min(fit,.08)),9)
    x+=(a-innerWidth*.5)*(1/s-1/ns);z+=(b-innerHeight*.5)*(1/s-1/ns);s=ns;draw()
  }
  reset()
  canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0016),e.clientX,e.clientY)}
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);coords.set(e.pointerId,[e.clientX,e.clientY])}
  canvas.onpointermove=e=>{
    if(!coords.has(e.pointerId))return
    const [a,b]=coords.get(e.pointerId),u=e.clientX,v=e.clientY
    if(coords.size===1){
      x=clamp(x+(a-u)/s,-2710,2260);z=clamp(z+(b-v)/s,-660,1430);draw()
    }else{
      const [p,q]=[...coords.entries()].find(([id])=>id!==e.pointerId)[1]
      zoom(Math.hypot(p-u,q-v)/Math.max(1,Math.hypot(p-a,q-b)),(p+u)/2,(q+v)/2)
    }
    coords.set(e.pointerId,[u,v])
  }
  canvas.onlostpointercapture=e=>coords.delete(e.pointerId)
  window.addEventListener('resize',()=>{if(visible)reset()})
  return {reset,zoom,show(v,i){visible=v;selected=i;draw()},
    avatar(p){visitor=p},
    centerAvatar(){if(visitor){x=visitor.x;z=visitor.z;s=2.55;draw()}},
    update(location,center=false) {
      fix=location
      if(center&&fix?.covered){x=fix.x;z=fix.z;s=clamp(190/Math.max(95,fix.accuracy),.36,2)}
      draw()
    }}
}
