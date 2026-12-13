import test from 'node:test';
import assert from 'node:assert/strict';
import {gameShare,inviteShare,shareLinks} from '../web/share.js';
import {withPreview} from '../src/preview.js';
import {makePage} from '../src/page.js';

const origin='https://game.example';
const id='1'.repeat(32),invite='a'.repeat(48),key='b'.repeat(48);
const waiting={id,side:0,ready:false,mode:'duel',key};

function checkProviders(payload){
  const links=shareLinks(payload);
  assert.deepEqual(Object.keys(links).sort(),['telegram','threads','whatsapp']);
  const tg=new URL(links.telegram),wa=new URL(links.whatsapp),threads=new URL(links.threads);
  assert.equal(tg.origin+tg.pathname,'https://t.me/share/url');
  assert.equal(tg.searchParams.get('url'),payload.url);
  assert.equal(tg.searchParams.get('text'),payload.text);
  assert.equal(wa.origin,'https://wa.me');
  assert.equal(wa.searchParams.get('text'),payload.text+'\n'+payload.url);
  assert.equal(threads.origin+threads.pathname,'https://www.threads.com/intent/post');
  assert.equal(threads.searchParams.get('url'),payload.url);
  assert.equal(threads.searchParams.get('text'),payload.text);
  for(const u of [tg,wa,threads])assert.equal(u.hash,'');
  assert.ok(!JSON.stringify(links).includes(key));
}

test('кнопка на заставке и в меню делится только игрой, без параметров партии',()=>{
  const data=gameShare(origin+'/?g='+id+'&seat=2#invite='+invite+'&pace=turns');
  assert.equal(data.url,origin+'/');
  assert.ok(!JSON.stringify(data).includes(invite));
  checkProviders(data);
});

for(const pace of ['turns','realtime']){
  test('сети сохраняют приглашение и режим '+pace,()=>{
    const data=inviteShare(origin,{...waiting,pace},invite);
    assert.equal(data.url,origin+'/?g='+id+'#invite='+invite+(pace==='turns'?'&pace=turns':''));
    assert.match(data.text,pace==='turns'?/по три приказа/:/реальном времени/);
    checkProviders(data);
  });
}

test('ссылка не создаётся для бота, гостя, полной или неизвестной комнаты',()=>{
  for(const change of [{side:1},{ready:true},{mode:'bot'},{id:'invalid'},{ready:undefined}]){
    assert.equal(inviteShare(origin,{...waiting,...change},invite),null);
  }
  assert.equal(inviteShare(origin,null,invite),null);
  assert.equal(inviteShare(origin,waiting,undefined),null);
});
test('превью содержит только публичный адрес обложки, а интерфейс встроен в страницу',()=>{
  const page=withPreview(makePage(),origin+'/?g='+id+'#invite='+invite);
  assert.ok(page.includes('property="og:image" content="https://game.example/art/strait.webp"'));
  assert.ok(!page.includes(invite));
  for(const name of ['share-home','share-dialog','share-copy','share-device','share-duel']){
    assert.ok(page.includes('id="'+name+'"'));
  }
  const networks=[...page.matchAll(/data-network="([^"]+)"/g)].map(m=>m[1]).sort();
  assert.deepEqual(networks,Object.keys(shareLinks(gameShare(origin))).sort());
  assert.ok(page.includes('function inviteShare('));
});
