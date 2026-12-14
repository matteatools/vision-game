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
  const {LEVELS,PRACTICE}=await import(pathToFileURL(path.join(gameRoot,'assets/repair-levels.js')));
  const {solve,rotate,shape}=await import(pathToFileURL(path.join(gameRoot,'assets/repair-core.js')));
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
    async function fill(level){
      const current=await masks(),target=solve(level,current).masks;assert.ok(target);
      if(level.canSwap){await action('swap').click();for(const a of level.editable)if(shape(current[a])!==shape(target[a])){
        const b=level.editable.find(b=>b!==a&&shape(current[b])===shape(target[a])&&shape(current[b])!==shape(target[b]));assert.notEqual(b,undefined);
        await cell(a).click();await cell(b).click();[current[a],current[b]]=[current[b],current[a]];
      }await action('rotate').click();}
      for(const index of level.editable)for(let count=0;current[index]!==target[index];count++){assert.ok(count<4);await cell(index).click();current[index]=rotate(current[index]);}
      assert.deepEqual(await masks(),target);
    }
    async function center(index){const b=await cell(index).boundingBox();return {x:b.x+b.width/2,y:b.y+b.height/2};}
    for(const [name,viewport] of Object.entries({desktop:{width:1366,height:900},mobile:{width:390,height:844},landscape:{width:844,height:390}})){
      await page.setViewportSize(viewport);await page.goto(base);await ready();await page.locator('.title-logo-image').evaluate(i=>i.decode());const after=await page.locator('.title-screen').screenshot({path:path.join(output,`title-${name}.png`)});
      await page.goto(base+'legacy-title.html');await ready();await page.locator('.title-logo-image').evaluate(i=>i.decode());const before=await page.locator('.title-screen').screenshot();
      const {PNG}=require('pngjs'),a=PNG.sync.read(before),b=PNG.sync.read(after);assert.equal(a.width,b.width);assert.equal(a.height,b.height);
      let delta=0;for(let i=0;i<a.data.length;i++)delta=Math.max(delta,Math.abs(a.data[i]-b.data[i]));assert.ok(delta<=1,`Title changed: ${name}, delta ${delta}`);record(`title unchanged: ${name}`);
    }
    await page.setViewportSize({width:1366,height:900});await page.goto(base);await ready();
    const oldDraft=[...LEVELS[5].initial];oldDraft[LEVELS[5].editable[0]]=rotate(oldDraft[LEVELS[5].editable[0]]);
    await page.evaluate(draft=>localStorage.setItem('beaver-waterworks-progress-v5',JSON.stringify({completed:{'forest-01':true,'mountain-01':true},drafts:{'forest-01':[0],'mountain-01':draft},sound:false})),oldDraft);
    await page.reload();await ready();assert.equal(await page.locator('.title-progress strong').innerText(),'1/25');await action('select').click();
    assert.equal(await page.locator('[data-level="forest-01"]').evaluate(e=>e.classList.contains('is-done')),false);await page.locator('[data-level="forest-01"]').click();assert.deepEqual(await masks(),LEVELS[0].initial);
    await action('back').click();await page.locator('[data-course="mountain"]').click();assert.equal(await page.locator('[data-level="mountain-01"]').evaluate(e=>e.classList.contains('is-done')),true);await page.locator('[data-level="mountain-01"]').click();assert.deepEqual(await masks(),oldDraft);assert.equal(await action('sound').getAttribute('aria-pressed'),'false');
    await action('back').click();const migrated=await page.evaluate(()=>JSON.parse(localStorage.getItem('beaver-waterworks-progress-v5')));assert.equal(migrated.revisions['forest-01'],2);assert.equal(migrated.completed['mountain-01'],true);assert.equal(migrated.completed['forest-01'],undefined);
    record('revised forest clears only stale forest progress; other courses, drafts and sound survive');
    await page.evaluate(()=>localStorage.removeItem('beaver-waterworks-progress-v5'));await page.reload();await ready();await action('practice').click();
    const initial=await masks(),editable=PRACTICE[0].editable[0],p=await center(editable);
    await action('water').click();assert.equal(await page.locator('[role="dialog"]').count(),0);assert.ok(await page.locator('.is-leaking').count());
    await cell(editable).click();assert.equal((await masks())[editable],rotate(initial[editable]));await action('undo').click();assert.deepEqual(await masks(),initial);
    await page.mouse.move(p.x,p.y);await page.mouse.down();await page.evaluate(()=>window.dispatchEvent(new Event('game-input-cancel')));await page.mouse.up();assert.deepEqual(await masks(),initial);
    await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+50,p.y);await page.mouse.move(p.x,p.y);await page.mouse.up();assert.deepEqual(await masks(),initial);
    await cell(editable).focus();await page.keyboard.down('Enter');await page.keyboard.down('Enter');await page.keyboard.up('Enter');assert.equal((await masks())[editable],rotate(initial[editable]));
    await action('reset').click();assert.deepEqual(await masks(),initial);await action('undo').click();assert.equal((await masks())[editable],rotate(initial[editable]));
    await action('water').click();await page.locator('[role="dialog"]').waitFor();await action('next').click();
    for(const level of PRACTICE.slice(1)){await fill(level);await action('water').click();await page.locator('[role="dialog"]').waitFor();await action('next').click();}
    await page.locator('.ww-select').waitFor();record('four practice stages, rotation, failure, undo, cancel, drag rejection and keyboard repeat');
    for(const level of LEVELS){
      await choose(level);if(level.id==='forest-01')await page.screenshot({path:path.join(output,'opening-desktop.png')});await action('hint').click();assert.ok(await page.locator('.is-hint').count());await fill(level);await action('water').click();await page.locator('[role="dialog"]').waitFor();
      if(level.id==='factory-05')await page.screenshot({path:path.join(output,'completed-desktop.png')});record(`complete ${level.id}`);
    }
    await action('select').click();assert.match(await page.locator('.ww-total').innerText(),/25/);await page.reload();await ready();assert.equal(await page.locator('.title-progress strong').innerText(),'25/25');record('all completions persist');
    await choose(LEVELS[5]);const beforeHint=await masks();await action('hint').click();assert.deepEqual(await masks(),beforeHint);assert.equal(await page.locator('.is-hint').count(),2);
    await action('swap').click();await cell(LEVELS[5].editable[0]).click();await cell(LEVELS[5].editable[1]).click();assert.equal(await action('swap').getAttribute('aria-pressed'),'true');
    const draft=await masks();await action('back').click();await page.locator('[data-level="mountain-01"]').click();assert.deepEqual(await masks(),draft);
    await page.reload();await ready();await action('select').click();await page.locator('[data-course="mountain"]').click();await page.locator('[data-level="mountain-01"]').click();assert.deepEqual(await masks(),draft);record('hints never solve, swap mode persists, drafts survive reload');
    await action('rotate').click();const a=LEVELS[5].editable[0],prePause=await masks(),pos=await center(a);await page.mouse.move(pos.x,pos.y);await page.mouse.down();
    await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});await page.mouse.up();assert.deepEqual(await masks(),prePause);await page.locator('#game-resume-dialog[open]').waitFor();
    await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'));});await page.locator('[data-game-resume]').click();await cell(a).click();assert.equal((await masks())[a],rotate(prePause[a]));record('pause cancels pending input and resumes explicitly');
    for(const [name,viewport] of Object.entries({desktop:{width:1366,height:900},phone:{width:390,height:844},small:{width:320,height:568},landscape:{width:844,height:390},tablet:{width:768,height:1024}})){
      await page.setViewportSize(viewport);await choose(LEVELS[24]);const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,broken:[...document.images].some(i=>i.complete&&!i.naturalWidth)}));assert.deepEqual(layout,{overflow:false,broken:false});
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
    await touch.locator('[data-action="swap"]').tap();
    for(const a of level.editable)if(shape(current[a])!==shape(target[a])){const b=level.editable.find(b=>b!==a&&shape(current[b])===shape(target[a])&&shape(current[b])!==shape(target[b]));await tc(a).tap();await tc(b).tap();[current[a],current[b]]=[current[b],current[a]];}
    assert.equal(await touch.locator('[data-action="swap"]').getAttribute('aria-pressed'),'true');await touch.locator('[data-action="rotate"]').tap();
    for(const index of level.editable)while(current[index]!==target[index]){await tc(index).tap();current[index]=rotate(current[index]);}
    assert.deepEqual(await tm(),target);await touch.locator('[data-action="water"]').tap();await touch.screenshot({path:path.join(output,'pipes-connected-phone.png'),fullPage:true});await touch.locator('[role="dialog"]').waitFor();record('touch exchange and rotation complete the final stage');await mobile.close();
  }finally{await browser.close();server.close();fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));}
  console.log(`${results.length} end-to-end checks passed. Screenshots: ${output}`);
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
