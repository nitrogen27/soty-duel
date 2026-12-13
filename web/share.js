// Only the invitation may unlock the second seat. Never forward the current
// address, which can contain a room, a seat selector or an incoming invitation.
export function gameShare(origin){
  return {
    title:'Соты — Два перешейка',
    text:'Попробуй «Соты»! Захвати столицу соперника в дуэли с другом или ботом. Играть можно прямо в браузере.',
    url:new URL('/',origin).href
  };
}

export function inviteShare(origin,match,invite){
  if(match?.mode!=='duel'||match.ready!==false||match.side!==0||
     !/^[a-f0-9]{32}$/.test(match.id)||!/^[a-f0-9]{48}$/.test(invite))return null;
  const url=new URL('/',origin);
  url.searchParams.set('g',match.id);
  const turns=match.pace==='turns';
  url.hash='invite='+invite+(turns?'&pace=turns':'');
  return {
    title:'Приглашение в «Соты»',
    text:'Сыграем в «Соты»? '+(turns?'Ходим по очереди, по три приказа за ход.':'Играем в реальном времени.')+' Открой ссылку и нажми «Занять место».',
    url:url.href
  };
}

export function shareLinks({url,text}){
  // Encode the whole URL once, including the invitation fragment and pace.
  const link=encodeURIComponent(url),message=encodeURIComponent(text);
  return {
    telegram:'https://t.me/share/url?url='+link+'&text='+message,
    whatsapp:'https://wa.me/?text='+message+'%0A'+link,
    threads:'https://www.threads.com/intent/post?text='+message+'&url='+link
  };
}
