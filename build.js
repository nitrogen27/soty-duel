import {mkdirSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {makePage} from './src/page.js';
const images=['strait','strait-tall','sea'].map(name=>'web/art/'+name+'.webp');
const art=Object.fromEntries(images.map(path=>[path.slice(3),readFileSync(path).toString('base64')]));
const sourceFiles=[...images,'web/share.js','test/share.test.js','web/presentation.js','web/interface.js','test/presentation.test.js','README.md','package.json','server.js','src/game.js','src/bot.js','src/api.js','src/page.js','src/preview.js','drizzle/0000_games.sql','web/style.css','web/index.html','web/client.js','web/motion.js','web/commands.js','test/commands.test.js','test/game.test.js','test/bot.test.js','test/http.test.js','worker.js','build.js','.gitignore'];
const zip=execFileSync('python3',['-c',
  'import io,sys,zipfile; out=io.BytesIO(); z=zipfile.ZipFile(out,"w",zipfile.ZIP_DEFLATED); [z.write(p) for p in sys.argv[1:]]; z.close(); sys.stdout.buffer.write(out.getvalue())',...sourceFiles]);
const read=path=>readFileSync(path,'utf8');
const shared=file=>read(file).replace(/^import .*?;\n/gm,'').replace(/^export /gm,'');
const worker=read('worker.js').replace(/^import .*?;\n/gm,'');
mkdirSync('dist/server',{recursive:true});mkdirSync('dist/.openai',{recursive:true});
const code=[shared('src/preview.js'),shared('src/game.js'),shared('src/bot.js'),shared('src/api.js'),'const ART='+JSON.stringify(art)+';','const PAGE='+JSON.stringify(makePage())+';',
  'const SOURCE_ZIP='+JSON.stringify(zip.toString('base64'))+';',worker].join('\n');
writeFileSync('dist/server/index.js',code);
cpSync('.openai/hosting.json','dist/.openai/hosting.json');cpSync('drizzle','dist/.openai/drizzle',{recursive:true});
