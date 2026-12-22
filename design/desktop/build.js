// Собирает design/desktop.html в один файл: node design/desktop/build.js
// three.bundle.js: esbuild three.entry.js --bundle --minify --format=iife --global-name=THREE (three@0.180.0)
import {readFileSync as read,writeFileSync as write} from 'node:fs';
const here=new URL('./',import.meta.url),text=f=>read(new URL(f,here),'utf8');
const plain=f=>text(f).replace(/^import .*$/gm,'').replace(/^export /gm,'');
const data=(f,type)=>`data:${type};base64,`+read(new URL(f,here)).toString('base64');
const font=f=>data(f+'-normal.woff2','font/woff2'),pic=f=>data(f+'.webp','image/webp');
const parts={PT_CYR:font('pt-serif-cyrillic-400'),PT_LAT:font('pt-serif-latin-400'),CORM_CYR:font('cormorant-sc-cyrillic-700'),
  GEM0:pic('ui-gem0'),GEM1:pic('ui-gem1'),WHEAT:pic('ui-wheat'),HELM:pic('ui-helm'),SWORDS:pic('ui-swords'),FLAG:pic('ui-flag'),SCROLL:pic('ui-scroll'),GROUND:pic('ground'),THREE:text('three.bundle.js'),
  GAME:['../../src/game.js','../../src/bot.js','models.js','game-view.js'].map(f=>`// ===== ${f.replace('../../','')}\n${plain(f)}`).join('\n')};
write(new URL('../desktop.html',here),text('page.html').replace(/\/\*([A-Z_]+\d?)\*\//g,(m,k)=>parts[k]??m));
