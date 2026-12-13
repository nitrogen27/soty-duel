import {withPreview} from './src/preview.js';
import {gameAPI} from './src/api.js';
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path.startsWith('/api/'))return gameAPI(request,env.DB);
    if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405});
    if(Object.hasOwn(ART,path))return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(ART[path]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/webp','Cache-Control':'public, max-age=86400'}});
    if(path==='/')return new Response(request.method==='HEAD'?null:withPreview(PAGE,request.url),{headers:{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer','Cache-Control':'no-cache'}});
    if(path==='/soty-node.zip')return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(SOURCE_ZIP),c=>c.charCodeAt(0)),{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="soty-node.zip"'}});
    return new Response('Не найдено',{status:404});
  }
};
