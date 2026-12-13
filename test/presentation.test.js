import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutIsland,examples} from '../web/presentation.js';
import {NEIGHBORS} from '../src/game.js';
import {makePage} from '../src/page.js';

for(const [w,h,angle] of [[1370,680],[367,678],[815,290],[1200,710,-Math.PI/2],[815,290,0]]){
  test('Обе стороны видят симметричное поле '+w+'×'+h+' '+(angle??'по диагонали'),()=>{
    const a=layoutIsland(w,h,0,angle),b=layoutIsland(w,h,1,angle);
    assert.equal(a.radius,b.radius);
    a.centers.forEach(({x,y},i)=>{
      assert.equal(x,-b.centers[i].x);assert.equal(y,-b.centers[i].y);
      assert.ok(Math.abs(x)+a.radius<=w/2+.001);
      assert.ok(Math.abs(y)+a.radius<=h/2+.001);
      for(const j of NEIGHBORS[i])assert.ok(Math.abs(Math.hypot(x-a.centers[j].x,y-a.centers[j].y)-a.radius*Math.sqrt(3))<1e-6);
    });
    for(let i=0;i<18;i++){
      const own=a.centers[i],guest=b.centers[i+18];
      assert.ok(own.x===guest.x && own.y===guest.y);
    }
    const capital=a.centers[8];
    if(angle===undefined){
      assert.ok(capital.x<0 && capital.y>0);
      assert.ok(Math.abs(Math.atan2(-capital.y,-capital.x)+.55)<1e-8);
    }else{
      assert.ok(angle===0?capital.x<0:capital.y>0);
    }
  });
}
test('Демонстрация использует боевые правила, захват столицы заканчивает партию',()=>{
  const [attack,move,feed,win]=examples();
  assert.equal(move.after.cells[3].units,10);
  assert.equal(attack.before,move.after);
  assert.equal(attack.after.cells[35].side,0);assert.equal(attack.after.cells[35].units,5);
  assert.equal(feed.after.cells[2].units-feed.before.cells[2].units,1);
  assert.equal(win.after.winner,0);
});
test('Заставка, выбор настроек, обучение и карта доступны в собранном клиенте',()=>{
  const html=makePage();
  for(const name of ['splash','start','opponent','pace-picker','practice','battle','map','rotate'])
    assert.ok(html.includes('id="'+name+'"'));
  assert.doesNotThrow(()=>new Function(html.split('<script type="module">')[1].split('</script>')[0]));
});
