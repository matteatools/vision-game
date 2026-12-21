/* Real controls and an installed Playwright. Never contacts production. */
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const gameRoot=path.resolve(__dirname,'..'),siteRoot=path.resolve(gameRoot,'../..');
const output=process.env.WATERWORKS_TEST_OUTPUT||path.join(require('node:os').tmpdir(),'waterworks-checks');fs.mkdirSync(output,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.webp':'image/webp'};
const server=http.createServer((req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost'),legacy=url.pathname.endsWith('/legacy-title.html');
    let file=path.resolve(siteRoot,'.'+url.pathname);if(!file.startsWith(siteRoot+path.sep))throw Error('Invalid path');
    if(url.pathname==='/title-logo-waterworks-v1.png')file=path.join(gameRoot,'title-logo-waterworks-v1.png');
    if(legacy)file=path.join(gameRoot,'index.html');if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');
    let body=fs.readFileSync(file);
    if(legacy)body=Buffer.from(body.toString().replace(/\.\/assets\/repair\.js\?v=[\d.]+/,'./assets/index-D0Rb-uP0.js?v=1be2788129f4').replace(/\s*<link[^>]+waterworks\.css[^>]+>/,''));
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
  }catch{res.writeHead(404);res.end('Not found');}
});
const results=[];function record(name,details={}){results.push({name,pass:true,...details});console.log('PASS',name);}
(async()=>{
  const {LEVELS,PRACTICE}=await import(pathToFileURL(path.join(gameRoot,'assets/network-levels.js')));
  const {solve,rotate}=await import(pathToFileURL(path.join(gameRoot,'assets/network-core.js')));
  const {exchangePlans,shapeKey}=await import('./exchanges.mjs');
  async function arrange(level,current,target,press){
    const {plan}=exchangePlans(level,current).get(shapeKey(level,target));
    for(const [a,b] of plan){
      await press('swap');await press(a);await press(b);
      [current[a],current[b]]=[current[b],current[a]];
    }
    for(const index of level.editable)for(let count=0;current[index]!==target[index];count++){
      assert.ok(count<4);await press(index);current[index]=rotate(current[index]);
    }
  }
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}/games/waterworks/`;
  const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});
  try{
    if(!process.env.WATERWORKS_TOUCH_ONLY){
    const context=await browser.newContext({viewport:{width:1366,height:900}}),page=await context.newPage(),errors=[],missing=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)missing.push(r.url());});
    await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
    const action=name=>page.locator(`[data-action="${name}"]`),cell=index=>page.locator(`[data-cell="${index}"]`);
    const masks=()=>page.locator('[data-cell]').evaluateAll(cells=>cells.map(c=>Number(c.dataset.mask)));
    const ready=()=>page.locator('#game-boot').waitFor({state:'hidden'});
    async function choose(level){await page.goto(base);await ready();await action('select').click();await page.locator(`[data-course="${level.course}"]`).click();await page.locator(`[data-level="${level.id}"]`).click();}
    async function fill(level,desired){
      const current=await masks(),target=desired||solve(level,current).masks;assert.ok(target);
      await arrange(level,current,target,key=>(key==='swap'?action(key):cell(key)).click());
      assert.deepEqual(await masks(),target);
    }
    async function center(index){const b=await cell(index).boundingBox();return {x:b.x+b.width/2,y:b.y+b.height/2};}
    if(!process.env.WATERWORKS_UI_ONLY){
    for(const [name,viewport] of Object.entries({desktop:{width:1366,height:900},mobile:{width:390,height:844},landscape:{width:844,height:390}})){
      await page.setViewportSize(viewport);await page.goto(base);await ready();await page.locator('.title-logo-image').evaluate(i=>i.decode());const after=await page.locator('.title-screen').screenshot({path:path.join(output,`title-${name}.png`)});
      await page.goto(base+'legacy-title.html');await ready();await page.locator('.title-logo-image').evaluate(i=>i.decode());const before=await page.locator('.title-screen').screenshot();
      const {PNG}=require('pngjs'),a=PNG.sync.read(before),b=PNG.sync.read(after);assert.equal(a.width,b.width);assert.equal(a.height,b.height);
      let delta=0;for(let i=0;i<a.data.length;i++)delta=Math.max(delta,Math.abs(a.data[i]-b.data[i]));assert.ok(delta<=1,`Title changed: ${name}, delta ${delta}`);record(`title unchanged: ${name}`);
    }
    await page.setViewportSize({width:1366,height:900});await page.goto(base);await ready();
    const oldDraft=[...LEVELS[5].initial];oldDraft[LEVELS[5].editable[0]]=rotate(oldDraft[LEVELS[5].editable[0]]);
    await page.evaluate(draft=>localStorage.setItem('beaver-waterworks-progress-v5',JSON.stringify({completed:{'forest-01':true,'mountain-01':true},drafts:{'forest-01':[0],'mountain-01':draft},sound:false})),oldDraft);
    const legacy=await page.evaluate(()=>localStorage.getItem('beaver-waterworks-progress-v5'));
    await page.reload();await ready();assert.equal(await page.locator('.title-progress strong').innerText(),'0/25');await action('select').click();
    assert.equal(await page.locator('[data-level="forest-01"]').evaluate(e=>e.classList.contains('is-done')),false);await page.locator('[data-level="forest-01"]').click();assert.deepEqual(await masks(),LEVELS[0].initial);
    await action('back').click();await page.locator('[data-course="mountain"]').click();assert.equal(await page.locator('[data-level="mountain-01"]').evaluate(e=>e.classList.contains('is-done')),false);await page.locator('[data-level="mountain-01"]').click();assert.deepEqual(await masks(),LEVELS[5].initial);assert.equal(await action('sound').getAttribute('aria-pressed'),'false');
    await action('back').click();assert.equal(await page.evaluate(()=>localStorage.getItem('beaver-waterworks-progress-v5')),legacy);record('new puzzles use separate progress, retain sound preference and preserve old records');
    const previous=JSON.stringify({completed:{'forest-01':true,'town-01':true,'factory-03':true},drafts:{'mountain-01':{masks:oldDraft,locks:[]},'town-01':{masks:LEVELS[15].solution,locks:[]}},sound:false});
    await page.evaluate(v=>{localStorage.removeItem('beaver-waterworks-progress-v7');localStorage.setItem('beaver-waterworks-progress-v6',v);},previous);
    await page.reload();await ready();assert.equal(await page.locator('.title-progress strong').innerText(),'1/25');
    await choose(LEVELS[5]);assert.deepEqual(await masks(),oldDraft);assert.equal(await action('swap').count(),0);
    await choose(LEVELS[15]);assert.deepEqual(await masks(),LEVELS[15].initial);assert.equal(await action('sound').getAttribute('aria-pressed'),'false');
    assert.equal(await page.evaluate(()=>localStorage.getItem('beaver-waterworks-progress-v6')),previous);
    record('carry over unchanged stages only, preserving the previous save');
    await page.evaluate(()=>{for(const n of [5,6,7])localStorage.removeItem('beaver-waterworks-progress-v'+n);});await page.reload();await ready();await action('practice').click();
    const initial=await masks(),editable=PRACTICE[0].editable[0],p=await center(editable);
    await action('water').click();assert.equal(await page.locator('[role="dialog"]').count(),0);assert.ok(await page.locator('.is-leaking').count());
    await cell(editable).click();assert.equal((await masks())[editable],rotate(initial[editable]));await action('undo').click();assert.deepEqual(await masks(),initial);
    await page.mouse.move(p.x,p.y);await page.mouse.down();await page.evaluate(()=>window.dispatchEvent(new Event('game-input-cancel')));await page.mouse.up();assert.deepEqual(await masks(),initial);
    await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+50,p.y);await page.mouse.move(p.x,p.y);await page.mouse.up();assert.deepEqual(await masks(),initial);
    await cell(editable).focus();await page.keyboard.down('Enter');await page.keyboard.down('Enter');await page.keyboard.up('Enter');assert.equal((await masks())[editable],rotate(initial[editable]));
    await action('reset').click();assert.deepEqual(await masks(),initial);await action('undo').click();assert.equal((await masks())[editable],rotate(initial[editable]));
    await action('water').click();await page.locator('[role="dialog"]').waitFor();await action('next').click();
    for(const level of PRACTICE.slice(1)){await fill(level);await action('water').click();await page.locator('[role="dialog"]').waitFor();await action('next').click();}
    await page.locator('.ww-select').waitFor();record('five practice stages, rotation, exchange, failure, undo, cancel, drag rejection and keyboard repeat');
    for(const level of LEVELS){
      await choose(level);if(level.id==='forest-01')await page.screenshot({path:path.join(output,'opening-desktop.png')});
      assert.equal(await action('swap').count(),Number(!!level.swapCells.length));
      assert.equal(await page.locator('.is-swappable').count(),level.swapCells.length);
      if(['forest-01','park-01','town-01','factory-01'].includes(level.id)){await fill(level,level.proof.witness);await action('water').click();assert.equal(await page.locator('.is-leaking').count(),0);assert.equal(await page.locator('[role="dialog"]').count(),0);assert.ok(await page.locator('.is-loop,.is-mixed,.is-dry,.is-wrong-home').count());await page.screenshot({path:path.join(output,`global-error-${level.course}.png`)});record(`${level.id}: matching every neighboring mouth still fails`);}
      await action('hint').click();assert.ok(await page.locator('.is-hint').count());await fill(level);await action('water').click();await page.locator('[role="dialog"]').waitFor();
      if(level.id==='factory-05')await page.screenshot({path:path.join(output,'completed-desktop.png')});record(`complete ${level.id}`);
    }
    await action('select').click();assert.match(await page.locator('.ww-total').innerText(),/25/);await page.reload();await ready();assert.equal(await page.locator('.title-progress strong').innerText(),'25/25');record('all completions persist');
    }
    const town=LEVELS[15], [first,second]=town.swapCells;
    await choose(town);const originalTown=await masks();
    await page.screenshot({path:path.join(output,'town-opening.png')});
    await action('lock').click();await cell(first).click();await action('swap').click();await cell(first).click();
    assert.equal(await page.locator('.is-selected').count(),0);await action('lock').click();await cell(first).click();
    await action('swap').click();await cell(first).click();await cell(town.homes[0]).click();
    assert.deepEqual(await masks(),originalTown);assert.equal(await cell(first).getAttribute('aria-pressed'),'true');
    await cell(first).click();assert.equal(await page.locator('.is-selected').count(),0);
    await cell(first).click();await page.keyboard.press('Escape');assert.equal(await page.locator('.is-selected').count(),0);
    await action('swap').click();await cell(first).click();await page.evaluate(()=>window.dispatchEvent(new Event('game-input-cancel')));
    assert.equal(await page.locator('.is-selected').count(),0);assert.deepEqual(await masks(),originalTown);
    await action('swap').click();await cell(first).click();await page.screenshot({path:path.join(output,'town-selected.png')});
    await cell(second).click();const exchanged=[...originalTown];[exchanged[first],exchanged[second]]=[exchanged[second],exchanged[first]];
    assert.deepEqual(await masks(),exchanged);assert.equal(await action('rotate').getAttribute('aria-pressed'),'true');
    await cell(second).click();assert.equal((await masks())[second],rotate(originalTown[first]));
    await action('undo').click();assert.deepEqual(await masks(),exchanged);await action('undo').click();assert.deepEqual(await masks(),originalTown);
    await action('swap').click();await cell(second).focus();await page.keyboard.press('Enter');await cell(first).focus();await page.keyboard.press('Space');
    await choose(town);assert.deepEqual(await masks(),exchanged);assert.equal(await page.locator('.is-selected').count(),0);
    await action('reset').click();assert.deepEqual(await masks(),originalTown);await action('undo').click();assert.deepEqual(await masks(),exchanged);
    record('exchange selection, locks, cancellation, keyboard, quick rotation, history and saved placement');
    await choose(LEVELS[5]);const beforeHint=await masks();await action('hint').click();assert.deepEqual(await masks(),beforeHint);assert.equal(await page.locator('.is-hint').count(),1);
    const lockedCell=LEVELS[5].editable.find(i=>beforeHint[i]!==LEVELS[5].solution[i]);await action('lock').click();await cell(lockedCell).click();assert.equal(await action('lock').getAttribute('aria-pressed'),'true');await action('rotate').click();await cell(lockedCell).click();assert.deepEqual(await masks(),beforeHint);await action('hint').click();assert.match(await page.locator('#ww-message').innerText(),/かりどめを はずして/);
    const draft=await masks();await action('back').click();await page.locator('[data-level="mountain-01"]').click();assert.deepEqual(await masks(),draft);
    await page.reload();await ready();await action('select').click();await page.locator('[data-course="mountain"]').click();await page.locator('[data-level="mountain-01"]').click();assert.deepEqual(await masks(),draft);assert.equal(await cell(lockedCell).getAttribute('aria-pressed'),'true');record('hints never solve, locks prevent accidental rotation, drafts and locks survive reload');
    await action('rotate').click();const a=LEVELS[5].editable.find(i=>i!==lockedCell),prePause=await masks(),pos=await center(a);await page.mouse.move(pos.x,pos.y);await page.mouse.down();
    await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});await page.mouse.up();assert.deepEqual(await masks(),prePause);await page.locator('#game-resume-dialog[open]').waitFor();
    await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'));});await page.locator('[data-game-resume]').click();await cell(a).click();assert.equal((await masks())[a],rotate(prePause[a]));record('pause cancels pending input and resumes explicitly');
    for(const [name,viewport] of Object.entries({desktop:{width:1366,height:900},phone:{width:390,height:844},small:{width:320,height:568},landscape:{width:844,height:390},tablet:{width:768,height:1024}})){
      await page.setViewportSize(viewport);await choose(LEVELS[24]);const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,broken:[...document.images].some(i=>i.complete&&!i.naturalWidth)}));assert.deepEqual(layout,{overflow:false,broken:false});
      const wrapped=await page.locator('.ww-game-header button,.ww-tools button,.ww-modes button').evaluateAll(buttons=>buttons.filter(button=>{
        const label=button.lastChild,range=document.createRange();range.selectNodeContents(label);
        return range.getClientRects().length>1||button.scrollWidth>button.clientWidth+1;
      }).map(button=>button.dataset.action));
      assert.deepEqual(wrapped,[],`${name}: control labels should fit`);
      if(name==='landscape')assert.ok(await action('water').evaluate(button=>button.getBoundingClientRect().bottom<=innerHeight),'Water control must fit landscape');
      await page.screenshot({path:path.join(output,`game-${name}.png`),fullPage:true});const size=await cell(0).boundingBox();assert.ok(size.width>=42,`${name}: touch targets too small`);record(`layout ${name}`,{cellWidth:size.width});
    }
    await page.setViewportSize({width:1366,height:900});await choose(LEVELS[14]);await fill(LEVELS[14]);await action('water').click();await page.screenshot({path:path.join(output,'pipes-connected.png')});
    assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);await context.close();
    }
    const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await mobile.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
    const touch=await mobile.newPage();await touch.goto(base);await touch.locator('#game-boot').waitFor({state:'hidden'});await touch.locator('[data-action="practice"]').tap();
    const tc=i=>touch.locator(`[data-cell="${i}"]`),tm=()=>touch.locator('[data-cell]').evaluateAll(c=>c.map(e=>Number(e.dataset.mask)));
    const original=await tm(),index=PRACTICE[0].editable[0];await tc(index).tap();assert.equal((await tm())[index],rotate(original[index]));await touch.locator('[data-action="undo"]').tap();assert.deepEqual(await tm(),original);
    const cdp=await mobile.newCDPSession(touch),box=await tc(index).boundingBox(),point={x:box.x+box.width/2,y:box.y+box.height/2,id:1};
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});assert.deepEqual(await tm(),original);
    const other=await touch.locator('[data-action="hint"]').boundingBox(),second={x:other.x+other.width/2,y:other.y+other.height/2,id:2};
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point,second]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[point]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.equal((await tm())[index],rotate(original[index]));assert.equal(await touch.locator('.is-hint').count(),0);
    await touch.locator('[data-action="water"]').tap();await touch.locator('[role="dialog"]').waitFor();await touch.locator('[data-action="next"]').tap();assert.equal(await touch.locator('.ww-game').getAttribute('data-level'),'practice-2');record('real touch: tap, undo, cancellation, second finger ignored and single next');
    await touch.locator('[data-action="back"]').tap();await touch.locator('[data-action="select"]').tap();await touch.locator('[data-course="factory"]').tap();await touch.locator('[data-level="factory-05"]').tap();
    await touch.screenshot({path:path.join(output,'game-phone.png'),fullPage:true});await touch.setViewportSize({width:320,height:568});
    const scrollBefore=await tm(),scrollBox=await tc(13).boundingBox(),scrollPoint={x:scrollBox.x+scrollBox.width/2,y:scrollBox.y+scrollBox.height/2,id:3};
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[scrollPoint]});
    for(let distance=20;distance<=160;distance+=20)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...scrollPoint,y:scrollPoint.y-distance}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await touch.waitForFunction(()=>scrollY>20);assert.deepEqual(await tm(),scrollBefore);record('scrolling from a pipe on a small phone never turns it');
    await touch.setViewportSize({width:390,height:844});await touch.evaluate(()=>scrollTo(0,0));
    const level=LEVELS[24],current=await tm(),target=solve(level,current).masks;
    await touch.locator('[data-action="lock"]').tap();await tc(level.editable[0]).tap();assert.equal(await tc(level.editable[0]).getAttribute('aria-pressed'),'true');await tc(level.editable[0]).tap();await touch.locator('[data-action="rotate"]').tap();
    const swap=touch.locator('[data-action="swap"]'),first=level.swapCells[0];
    await swap.tap();await tc(first).tap();await touch.screenshot({path:path.join(output,'factory-selected-phone.png'),fullPage:true});
    await tc(first).tap();assert.equal(await touch.locator('.is-selected').count(),0);assert.deepEqual(await tm(),current);
    await tc(first).tap();const secondBox=await tc(level.swapCells[1]).boundingBox();
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:secondBox.x+secondBox.width/2,y:secondBox.y+secondBox.height/2,id:4}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    assert.equal(await touch.locator('.is-selected').count(),0);assert.deepEqual(await tm(),current);
    await arrange(level,current,target,key=>(key==='swap'?swap:tc(key)).tap());
    assert.deepEqual(await tm(),target);await touch.locator('[data-action="water"]').tap();await touch.screenshot({path:path.join(output,'pipes-connected-phone.png'),fullPage:true});await touch.locator('[role="dialog"]').waitFor();record('touch exchanges, rotation, house inlets and notes complete the final stage');await mobile.close();
  }catch(error){
    for(const [index,page] of browser.contexts().flatMap(context=>context.pages()).entries()){
      try{fs.writeFileSync(path.join(output,`failure-${index}.json`),JSON.stringify(await page.evaluate(()=>({url:location.href,hidden:document.hidden,visibility:document.visibilityState,suspended:window.GameLifecycle?.suspended,viewport:[innerWidth,innerHeight],body:document.body.innerText,buttons:[...document.querySelectorAll('button')].map(button=>({text:button.innerText,rect:button.getBoundingClientRect().toJSON(),display:getComputedStyle(button).display,visibility:getComputedStyle(button).visibility,inert:!!button.closest('[inert]')}))})),null,2));}catch{}
      try{await page.screenshot({path:path.join(output,`failure-${index}.png`),timeout:5000});}catch{}
    }
    throw error;
  }finally{await browser.close();server.close();fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));}
  console.log(`${results.length} end-to-end checks passed. Screenshots: ${output}`);
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
