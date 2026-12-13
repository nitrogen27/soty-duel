import {withPreview} from './src/preview.js';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {Readable} from 'node:stream';
import {fileURLToPath} from 'node:url';
import {gameAPI} from './src/api.js';
import {makePage} from './src/page.js';

export function makeServer(databasePath=process.env.SQLITE_PATH||'data/soty.sqlite',clock=Date.now,wait){
  if(databasePath!==':memory:')mkdirSync(dirname(resolve(databasePath)),{recursive:true});
  const sqlite=new DatabaseSync(databasePath);
  sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  sqlite.exec(readFileSync(new URL('./drizzle/0000_games.sql',import.meta.url),'utf8'));
  const storage={prepare(sql){
    const statement=sqlite.prepare(sql);
    return {bind(...values){return {
      first:()=>statement.get(...values),
      run:()=>({meta:{changes:statement.run(...values).changes}})
    }}};
  }};
  const page=makePage();
  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost');
      if(url.pathname.startsWith('/api/')){
        const options={method:req.method,headers:req.headers};
        if(!['GET','HEAD'].includes(req.method)){options.body=Readable.toWeb(req);options.duplex='half'}
        const answer=await gameAPI(new Request(url,options),storage,clock,wait);
        res.writeHead(answer.status,Object.fromEntries(answer.headers));
        res.end(await answer.text());return;
      }
      if(/^\/art\/(strait(-tall)?|sea)\.webp$/.test(url.pathname) && ['GET','HEAD'].includes(req.method)){
        const asset=readFileSync(new URL('./web'+url.pathname,import.meta.url));
        res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'public, max-age=86400'});
        res.end(req.method==='HEAD'?null:asset);return;
      }
      if(url.pathname==='/'&&['GET','HEAD'].includes(req.method)){
        const scheme=req.socket.encrypted?'https:':'http:';
        const origin=new URL(scheme+'//'+(req.headers.host||'localhost')).origin;
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer'});res.end(req.method==='HEAD'?null:withPreview(page,origin));return;
      }
      res.writeHead(404);res.end();
    }catch{if(!res.headersSent)res.writeHead(500);res.end()}
  });
  server.on('close',()=>sqlite.close());
  return server;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  const portArg=process.argv.indexOf('--port');
  const port=Number(process.env.PORT||(portArg>=0?process.argv[portArg+1]:3000));
  makeServer().listen(port,'0.0.0.0',()=>console.log('Соты · порт '+port));
}
