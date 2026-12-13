import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
export function makePage(){
  const commands=read('web/commands.js').replace(/^import .*?;\n/gm,'').replace(/^export /gm,'');
  const rules=read('src/game.js').replace(/^export /gm,'');
  return read('web/index.html').replace('/* GAME_STYLE */',()=>read('web/style.css'))
      .replace('/* GAME_SCRIPT */',()=>rules+'\n'+commands+'\n'+read('web/motion.js')+'\n'+read('web/client.js'));
}
