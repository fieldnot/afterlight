/* Commercial beta storefront preview. No account writes or real checkout. */
(() => {
 const launch=document.createElement('button'); launch.type='button'; launch.textContent='◆ Shop'; launch.setAttribute('aria-label','Open commercial shop preview');
 const bar=document.getElementById('resources'); if(!bar)return;
 bar.insertAdjacentElement('afterend',launch);
 const dialog=document.createElement('dialog'); dialog.setAttribute('aria-label','Genesis shop preview');
 Object.assign(dialog.style,{width:'min(92vw,520px)',maxHeight:'85dvh',overflow:'auto',background:'#172328',color:'#f4f1df',border:'1px solid #8a7958',borderRadius:'12px',padding:'16px'});
 document.body.append(dialog);
 let catalog=null, active='passes';
 const groups={passes:'Monthly passes',diamonds:'Diamonds',dailyDeals:'Daily deals',resourceExchange:'Resources',speedups:'Speed-ups'};
 const el=(tag,text,parent)=>{const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;};
 const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
 function render(){
  dialog.replaceChildren();
  const close=el('button','Close ×',dialog);close.onclick=()=>dialog.close();
  el('h2','GENESIS • Supply Exchange',dialog);
  el('p','Commercial beta preview — no real purchases or balance changes.',dialog);
  const nav=el('div','',dialog); Object.assign(nav.style,{display:'flex',gap:'6px',flexWrap:'wrap'});
  for(const [key,label] of Object.entries(groups)){const b=el('button',label,nav);b.setAttribute('aria-pressed',String(active===key));b.onclick=()=>{active=key;render();};}
  if(!catalog){el('p','Catalog not available. Close and retry.',dialog);return;}
  el('h3',groups[active],dialog);
  for(const p of catalog[active]){
   const card=el('section','',dialog);Object.assign(card.style,{padding:'12px',margin:'8px 0',border:'1px solid #52636a',borderRadius:'8px'});
   let name='',desc='',price='';
   if(active==='passes'){name=p.id.split('.').pop()+' monthly pass';desc=p.immediate+' immediate + '+p.daily+' diamonds/day × '+p.days+' days; '+p.speedBonus+'% growth speed bonus';price=money(p.cents);}
   else if(active==='resourceExchange'){name=p.quantity.toLocaleString()+' '+p.resource;price=p.diamonds+' diamonds';}
   else if(active==='speedups'){name=p.type+' speed-up';desc=p.minutes+' minutes';price=p.diamonds+' diamonds';}
   else{name=p.quantity.toLocaleString()+' diamonds';desc=active==='dailyDeals'?'One per day (planned)':'Repeatable pack (planned)';price=money(p.cents);}
   el('h4',name,card);if(desc)el('p',desc,card);
   const b=el('button',price+' · Preview',card);b.onclick=()=>{const status=card.querySelector('[role=status]')||el('p','',card);status.setAttribute('role','status');status.textContent='Preview only. No items granted and no money charged.';};
  }
 }
 launch.onclick=async()=>{if(!dialog.open)dialog.showModal();render();try{if(!catalog){const r=await fetch('store/commercial-catalog.json',{cache:'no-cache'});if(!r.ok)throw Error('Catalog unavailable');const data=await r.json();if(data.checkoutEnabled!==false||!Object.keys(groups).every(k=>Array.isArray(data[k])))throw Error('Invalid preview catalog');catalog=data;}render();}catch(e){catalog=null;render();}};
})();
