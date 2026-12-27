import { createServer } from 'node:http'
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { resolve, extname, sep } from 'node:path'
const dir = resolve('output/jetpack')
const shots = dir+'/shots/'
await mkdir(shots,{recursive:true})
const encoders=new Map(),status={},history=[]
const types={'.js':'text/javascript','.ttf':'font/ttf','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.json':'application/json','.txt':'text/plain; charset=utf-8'}
const html = '<!DOCTYPE html><meta charset="utf-8"><title>Cloud Tour</title><script type="importmap">{"imports":{"three":"/vendor/build/three.module.js","three/addons/":"/vendor/examples/jsm/"}}</script><canvas style="width:100%"></canvas><pre></pre><script type="module" src="/film.js"></script>'
const report = s=>{console.log(new Date().toISOString(),s);history.push(s)}
const server = createServer(async(req,res)=>{
 try{
 const url=new URL(req.url,'http://localhost'),path=decodeURIComponent(url.pathname)
 if(path==='/'){res.writeHead(200,{'content-type':'text/html'});res.end(html);return}
 if(path==='/state'){res.end(JSON.stringify({status,history}));return}
 if(path==='/log'){report(url.searchParams.get('m'));res.end('ok');return}
 if(path==='/frames'&&req.method==='POST'&&req.headers['content-type']==='image/jpeg'&&Number(req.headers['content-length'])<7000000) {
   const p=url.searchParams,name=p.get('name'),idx=+p.get('idx'),total=+p.get('total'),fps=+p.get('fps')
   if(!/^[a-z0-9]+$/.test(name))throw Error('bad name')
   const data=[];for await(const b of req)data.push(b)
   const jpeg=Buffer.concat(data)
   if(total===0)await writeFile(shots+name+(idx<0?'':'-'+idx)+'.jpg',jpeg)
   else {
    if(!encoders.has(name)){
      const temp=shots+name+'.part.mp4',target=shots+name+'.mp4'
      const proc=spawn(process.argv[2],['-loglevel','warning','-nostdin','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0','-vf','scale=in_range=full:out_range=tv,format=yuv420p','-c:v','libx264','-crf','15','-preset','faster','-threads','5','-movflags','+faststart',temp],{windowsHide:true,stdio:['pipe','ignore','inherit']})
      const finished=new Promise(ok=>proc.once('exit',async(code)=>{if(code===0)await rename(temp,target);report(name+' exit '+code);ok(code)}))
      encoders.set(name,{proc,finished})
      status[name]={frames:0,total,start:Date.now()}
    }
    const {proc,finished}=encoders.get(name),s=status[name]
    if(s.frames!==idx)throw Error('out of sequence')
    if(idx===Math.floor(total*.5))await writeFile(shots+name+'.jpg',jpeg)
    await new Promise((ok,fail)=>proc.stdin.write(jpeg,e=>e?fail(e):ok()))
    s.frames++
    s.seconds=+( (Date.now()-s.start)/1000 ).toFixed(1)
    if(s.frames===total){proc.stdin.end();await finished;encoders.delete(name)}
   }
   res.end('ok');return
 }
 const [root,rel]=path==='/film.js'?[dir,path]:path.startsWith('/vendor/')?[resolve('node_modules/three'),path.slice(7)]:path.startsWith('/src/')?[resolve('src'),path.slice(4)]:[resolve('public'),path]
 const file=resolve(root,'.'+rel)
 if(!file.startsWith(root+sep)||req.method!=='GET')throw Error('bad path')
 let bytes=await readFile(file)
 if(path==='/src/world.js'){
   bytes=bytes.toString().split('  const walker=')[0]+
   '  return {renderer,scene,camera,chunks,boats,walkway,fade,wind,updateTrees,updatePetals,sun,light,water,avatar,gl,info}\n}\n'
 }
 if(path==='/src/walk.js')bytes="import * as T from 'three'\nexport "+'function footShadow()'+bytes.toString().split('function footShadow()')[1].split('function buildMiniMap')[0]+'\nexport function createWalker(){}'
 res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','cache-control':'no-store'})
 res.end(bytes)
 }catch(e){if(req.url!=='/favicon.ico')report(String(e));res.writeHead(404);res.end()}
})
server.listen(50938,'127.0.0.1',()=>report('ready'))



