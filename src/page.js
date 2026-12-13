import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
export function makePage(){
  const scripts=['commands','presentation','share','motion','interface','client'].map(name=>read('web/'+name+'.js').replace(/^import .*?;\n/gm,'').replace(/^export /gm,'')).join('\n');
  const rules=read('src/game.js').replace(/^export /gm,'');
  return read('web/index.html').replace('/* GAME_STYLE */',()=>read('web/style.css'))
      .replace('/* GAME_SCRIPT */',()=>rules+'\n'+scripts);
}
