// Loopback-only preview of the built site. No package installation or Internet required.
import http from 'node:http'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {resolve,sep,extname} from 'node:path'

const root=fileURLToPath(new URL('../dist/',import.meta.url))
const types={'.css':'text/css','.html':'text/html; charset=utf-8','.js':'text/javascript','.ttf':'font/ttf','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.json':'application/json','.txt':'text/plain; charset=utf-8','.mp4':'video/mp4'}
const server=http.createServer(async(req,res)=>{
  try{
    const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
    if(path==='/demo'){res.writeHead(302,{Location:'/demo/'});res.end();return}
    const file=resolve(root,'.'+(path.endsWith('/')?path+'index.html':path))
    if(!file.startsWith(resolve(root)+sep)||!['HEAD','GET'].includes(req.method))throw Error()
    const body=await readFile(file)
    const headers={'Content-Type':types[extname(file)]||'application/octet-stream','Content-Length':body.length,'X-Content-Type-Options':'nosniff'}
    if(extname(file)==='.mp4'){
      headers['Accept-Ranges']='bytes'
      const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
      if(match && req.method==='GET'){
        const start=Number(match[1]),end=Math.min(Number(match[2]||body.length-1),body.length-1)
        if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+body.length});res.end();return}
        res.writeHead(206,{...headers,'Content-Range':`bytes ${start}-${end}/${body.length}`,'Content-Length':end-start+1})
        res.end(body.subarray(start,end+1))
        return
      }
    }
    res.writeHead(200,headers)
    res.end(req.method==='GET'?body:undefined)
  }catch{res.writeHead(404);res.end('Not found')}
})
server.listen(0,'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port+'/'+(process.argv.includes('--flight')?'?flight=1':'')
  console.log('鼋头渚三维云游  '+url+'\n按 Ctrl+C 停止预览。')
  if(process.platform==='win32' && !process.argv.includes('--no-open'))spawn('explorer.exe',[url],{windowsHide:true})
})
