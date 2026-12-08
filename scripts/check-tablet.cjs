/* Touch and story-navigation regressions; isolated storage, no external writes. */
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const arg=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.split('=').slice(1).join('=');
const output=path.resolve(arg('output')||path.join(root,'../vision-game-work/logs/tablet-checks',new Date().toISOString().replace(/[:.]/g,'-')));
if(output===root||output.startsWith(root+path.sep))throw Error('Keep output outside the publishing repository.');
fs.mkdirSync(output,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.mp3':'audio/mpeg','.wav':'audio/wav'};
const server=http.createServer((req,res)=>{
    try{
        const url=new URL(req.url,'http://localhost');
        if(!url.pathname.startsWith('/vision-game/'))throw Error('Not found');
        let file=path.resolve(root,decodeURIComponent(url.pathname.slice('/vision-game/'.length)));
        if(!file.startsWith(root+path.sep))throw Error('Invalid path');
        if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');
        res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(fs.readFileSync(file));
    }catch{res.writeHead(404);res.end();}
});
const results=[];
async function main(){
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
    const selected=arg('games')?.split(',');
    const defaults='total-ten-multitouch,total-ten-cancel,total-ten-capture-loss,total-ten-blur,total-ten-pause,total-ten-interruption,total-ten-normal,total-ten-classic-multitouch,classroom-idle,classroom-held-key,classroom-space,classroom-touch,'+Array.from({length:10},(_,i)=>'classroom-choice-stage-'+(i+1)).join(',');
    const names=(arg('cases')||defaults).split(',')
        .filter(name=>!selected||selected.includes(name.startsWith('total-ten')?'total-ten':'classroom-werewolf'));
    try{for(const name of names){
        const context=await browser.newContext({viewport:{width:820,height:1180},isMobile:true,hasTouch:true,serviceWorkers:'block'});
        const page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await context.routeWebSocket('**/*',ws=>ws.close());
        await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
        try{
            await page.clock.install();
            if(name.startsWith('total-ten')){
                const classic=name.includes('classic');
                await page.goto(origin+'/vision-game/games/total-ten/'+(classic?'classic.html':''));
                await page.waitForFunction(()=>document.querySelector('#game-boot')?.dataset.state==='ready');
                await page.evaluate(classic=>classic?startGame():startPractice(),classic);
                await page.clock.runFor(100);
                const points=await page.locator('.block').evaluateAll(nodes=>nodes.slice(0,2).map((node,i)=>{const r=node.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,id:i+1};}));
                const cdp=await context.newCDPSession(page);
                await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[points[0]]});
                assert.equal(await page.evaluate(()=>selectedPath.length),1,'The first finger must begin a real selection');
                if(name.endsWith('multitouch')){
                    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
                    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[points[0]]});
                }else if(name==='total-ten-cancel'){
                    await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
                }else if(name==='total-ten-capture-loss'){
                    await page.evaluate(()=>boardEl.releasePointerCapture(selectionPointerId));
                    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[points[0]]});
                }else if(name==='total-ten-blur'){
                    await page.evaluate(()=>dispatchEvent(new Event('blur')));
                }else if(name==='total-ten-pause'){
                    await page.evaluate(()=>pauseGame());
                }else if(name==='total-ten-interruption'){
                    await page.evaluate(()=>GameLifecycle.pause());
                }else if(name==='total-ten-normal'){
                    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...points[1],id:points[0].id}]});
                    assert.equal(await page.evaluate(()=>currentSum),10,'A normal one-finger drag still connects 4 and 6');
                }
                if(name!=='total-ten-cancel')await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
                if(name==='total-ten-normal'){
                    await page.clock.runFor(400);
                    assert.equal(await page.evaluate(()=>score),20,'The answer is scored once');
                }
                const state=await page.evaluate(()=>({frames:document.querySelectorAll('.block.selected').length,dragging:isDragging,path:selectedPath.length,sum:currentSum}));
                assert.deepEqual(state,{frames:0,dragging:false,path:0,sum:0},'Lifting both fingers must clear every selection frame');
            }else{
                await context.addInitScript(()=>{
                    localStorage.setItem('kj-solo-welcome-seen-v1','true');
                    localStorage.setItem('kj-practice-unlocks-v1',JSON.stringify({version:1,unlockedThrough:10,cleared:[]}));
                });
                await page.goto(origin+'/vision-game/games/classroom-werewolf/?practice=1');
                const stage=Number(name.match(/choice-stage-(\d+)$/)?.[1]||3);
                if(stage>5)await page.locator('.chapter-page-button').click();
                await page.locator(`.solo-chapter-card[data-stage="${stage}"] .chapter-continue`).click();
                await page.locator('.practice-intro .button.primary').click();
                await page.locator('.table-next').waitFor();
                const saved=()=>page.evaluate(stage=>localStorage.getItem(Object.keys(localStorage).find(key=>key.startsWith('kj-practice-animal-stage-'+stage+'-'))),stage);
                const before=await saved();
                if(name.startsWith('classroom-choice-stage-')){
                    const choices=page.locator('.story-choice:visible');
                    for(let i=0;i<220&&!(await choices.count());i++){
                        const turn=page.locator('.solo-dialog[open] .role-back:visible');
                        const action=page.locator('.solo-dialog[open] .practice-story .button.primary:enabled:visible');
                        if(await turn.count())await turn.first().click();
                        else if(await action.count())await action.first().click();
                        else await page.locator('.table-next').click();
                    }
                    assert.ok(await choices.count()>1,'The chapter must reach a real story choice');
                    const atChoice=await saved();
                    const confirm=page.locator('.story-choice-confirm:visible');
                    assert.equal(await confirm.isDisabled(),true,'An answer must not be selected by default');
                    assert.equal(await page.locator('.story-choice[aria-pressed="true"]').count(),0);
                    await choices.first().focus();
                    await page.keyboard.down('Enter');
                    for(let i=0;i<16;i++)await page.keyboard.down('Enter');
                    await page.keyboard.up('Enter');
                    assert.equal(await saved(),atChoice,'Holding Enter on a choice must not submit it');
                    assert.equal(await confirm.isEnabled(),true,'Selecting an answer enables a separate confirmation');
                    assert.equal(await page.locator('.story-choice:focus').count(),1,'Selection must keep focus away from Confirm');
                    await page.clock.fastForward(120000);
                    await page.setViewportSize({width:1180,height:820});
                    await choices.nth(1).tap();
                    await choices.nth(1).dblclick();
                    assert.equal(await saved(),atChoice,'Waiting, rotation, tapping and double-clicking choices must not advance');
                    assert.equal(await choices.nth(1).getAttribute('aria-pressed'),'true','The answer can be changed');
                    if(stage===3)await page.screenshot({path:path.join(output,'classroom-choices-landscape.png')});
                    await page.locator('.solo-dialog[open] .solo-close').click();
                    await page.locator('.table-next').click();
                    assert.equal(await confirm.isDisabled(),true,'Reopening a choice must require a fresh selection');
                    assert.equal(await saved(),atChoice,'Closing a choice must not submit it');
                    await page.setViewportSize({width:820,height:1180});
                    await choices.first().tap();
                    if(stage===3)await page.screenshot({path:path.join(output,'classroom-choices-portrait.png')});
                    await confirm.tap();
                    assert.notEqual(await saved(),atChoice,'Only the separate confirmation commits the answer');
                    const confirmed=await saved();
                    await page.clock.fastForward(120000);
                    assert.equal(await saved(),confirmed,'Confirming must not start automatic story advancement');
                }else if(name==='classroom-idle'){
                    await page.clock.fastForward(120000);
                    await page.setViewportSize({width:1180,height:820});
                    await page.clock.fastForward(120000);
                    assert.equal(await saved(),before,'An idle or rotated story must not advance itself');
                }else if(name==='classroom-held-key'){
                    await page.locator('.table-next').focus();
                    await page.keyboard.down('Enter');
                    const first=await saved();
                    for(let i=0;i<16;i++)await page.keyboard.down('Enter');
                    await page.keyboard.up('Enter');
                    assert.equal(await saved(),first,'Holding Enter must not read ahead through successive lines');
                    await page.keyboard.press('Enter');
                    assert.notEqual(await saved(),first,'Releasing and pressing again must still advance normally');
                }else if(name==='classroom-space'){
                    await page.locator('.table-next').focus();
                    await page.keyboard.down('Space');
                    for(let i=0;i<12;i++)await page.keyboard.down('Space');
                    assert.equal(await saved(),before,'A held Space key must not advance before it is released');
                    await page.keyboard.up('Space');
                    const first=await saved();
                    assert.notEqual(first,before);
                    await page.clock.fastForward(120000);assert.equal(await saved(),first);
                }else if(name==='classroom-touch'){
                    await page.locator('.table-next').tap();
                    const first=await saved();assert.notEqual(first,before);
                    assert.equal(JSON.parse(first).line,JSON.parse(before).line+1,'A single tap advances a single line');
                    await page.clock.fastForward(120000);assert.equal(await saved(),first,'A tap must not start an automatic advance');
                    await page.setViewportSize({width:1180,height:820});
                    await page.locator('.table-next').tap();assert.notEqual(await saved(),first);
                }
            }
            assert.deepEqual(errors,[]);results.push({name,pass:true});
        }catch(error){results.push({name,pass:false,error:String(error),errors});await page.screenshot({path:path.join(output,name+'.png')}).catch(()=>{});}
        finally{await context.close();fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));}
        console.log(JSON.stringify(results.at(-1)));
    }}finally{await browser.close();server.close();}
    const failures=results.filter(r=>!r.pass);console.log(`Tablet input checks: ${results.length-failures.length}/${results.length} passed.`);if(failures.length)process.exitCode=1;
}
main().catch(error=>{console.error(error);server.close();process.exitCode=1;});
