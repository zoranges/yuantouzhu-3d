async page=>{
 const origin=new URL(page.url()).origin
 const demo=origin+'/?demo=1'
 await page.setViewportSize({width:1920,height:1080})
 await page.addInitScript(()=>{
   // Omit lettering on in-world plaques for the silent cut.
   if(location.search.includes('demo=1'))CanvasRenderingContext2D.prototype.fillText=()=>{}
 })
 await page.goto(demo)
 await page.locator('#move-forward').waitFor({timeout:30000})
 await page.locator('#loading').waitFor({state:'hidden'})
 await page.addStyleTag({content:`
   header,.walk-locator,#walking-tip,.credits,#toolbar,#walk-hint,#portrait,#camera-mode,#notice,#walk-panel span{display:none!important}
   .walking .shade{background:linear-gradient(transparent 70%,#071e242f 100%)}
   #walk-panel{left:auto;right:3.65vw;bottom:86px;transform:none;gap:10px;padding:9px;border-radius:90px}
   #walk-panel button{width:74px;height:74px;border-radius:50%;padding:0;gap:0;font-size:0;transition:none}
   #walk-panel button svg{width:36px;height:36px}
   #walk-panel button.signal,#walk-panel button.held{background:#087366;color:white;box-shadow:inset 0 0 0 4px #9cf6db}
   #walk-panel button.signal{box-shadow:inset 0 0 0 5px #ffa95b}
   #walk-panel #follow[aria-pressed=false]{background:#e8f4ec;color:#145951}
   #joystick{--size:196px;bottom:50px}
   #joystick button{transition:none}
 `})
 await page.waitForTimeout(420)
 await page.evaluate(()=>{
   const frames=[]
   window.requestAnimationFrame=cb=>frames.push(cb)
   const begin=performance.now()+160
   window.nextFrame=i=>{
     const fire=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true}))
     const takeoff=document.getElementById('flight')
     takeoff.classList.toggle('signal',(i>=78&&i<93)||(i>=311&&i<326))
     if(i===9||i===147||i===380)fire('KeyW',true)
     if(i===69||i===206||i===425)fire('KeyW',false)
     if(i===81||i===314)takeoff.click()
     if(i===126||i===156)fire('KeyE',i===126)
     if(i===219||i===278)fire('KeyS',i===219)
     if(i===284||i===304)fire('KeyQ',i===284)
     for(const cb of frames.splice(0))cb(begin+(i*1000/24))
     return [document.querySelector('#flight-text').textContent,document.querySelector('#flight-height').textContent,document.querySelector('#walk-meter').textContent]
   }
 })
 await page.waitForTimeout(280)
 const stats=[],draft=false
 for(let i=0;i<432;i++){
   const value=await page.evaluate(i=>window.nextFrame(i),i)
   if(i%24===12)stats.push(value)
   if(!draft||i%24===12){
     const name=draft?'test-'+Math.floor(i/24):'frame-'+String(i).padStart(4,'0')
     await page.screenshot({path:'output/jetpack/controls/'+name+'.jpg',type:'jpeg',quality:95,timeout:5500})
   }
 }
 return stats
}
