// Instant tap navigation; distance costs still count toward the weekly timer.
function visitPlace(id,confirmed=false){
 if(!D.shops.some(s=>s.id===id)&&id!=='home'&&id!=='shrine')return;
 if(game.failedAt!==null)return;
 if(id==='home'&&!confirmed){returnFrom=screen;screen='return-confirm';notice='';render();return;}
 game.shopRefunds={};
 const travelSeconds=game.move(id);returnMode=false;notice='とうちゃく！';
 if(id==='home')checkHome();
 else if(id==='shrine'){shrineReceipt={...game.shrine(),travelSeconds};screen='shrine';}
 else screen='shop';
 render();
}
