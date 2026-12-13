import {TERRAIN,newGame,resolveBatch,validateOrder} from '../src/game.js';

// The server, saved games, orders and tile names always use world coordinates.
// Only positions rotate. Text, buildings and counters stay upright.
export function layoutIsland(w,h,side,vertical) {
  const sign=side===1?-1:1;
  const points=TERRAIN.map(tile=>{
    const x=sign*tile.x*Math.sqrt(3)/2,y=sign*tile.y*1.5;
    return vertical?{x:y,y:-x}:{x,y};
  });
  const a=Math.sqrt(3)/2;
  const xMax=Math.max(...points.map(p=>Math.abs(p.x)))+(vertical?1:a);
  const yMax=Math.max(...points.map(p=>Math.abs(p.y)))+(vertical?a:1);
  const radius=Math.min(w/(2*xMax),h/(2*yMax));
  return {radius,centers:points.map(p=>({x:p.x*radius,y:p.y*radius}))};
}

// The opening examples use the same validation, combat and supply as online play.
export function examples() {
  const start=newGame();
  function example(before,from,to,title,explain) {
    const order=validateOrder(before,0,{from,to,kind:'march',amount:'all'});
    const {state:after}=resolveBatch(before,[{...order,side:0}]);
    return {before,after,from,to,title,amount:order.amount,explain};
  }
  const transfer=example(start,8,3,'Переброска',
    'Коснись своей соты, затем другой своей. Из семи бойцов шесть перейдут, один останется.');
  const attack=example(transfer.after,3,35,'Атака',
    'Атакуй соседнюю соту. Один боец останется, девять пойдут в бой. Четверо защитников падут, пятеро займут соту.');
  const barracks=resolveBatch(start,[],true).state;
  const feed={before:start,after:barracks,from:1,to:2,title:'Снабжение',amount:1,
    explain:'Поле снабжает казарму. Она получит одного бойца, только если есть путь по своим сотам к столице.'};
  const siege=newGame();
  Object.assign(siege.cells[30],{side:0,units:12});
  const win=example(siege,30,26,'Победа',
    'Захвати столицу с короной, чтобы победить. Одиннадцать бойцов одолеют семь защитников.');
  return [attack,transfer,feed,win];
}
