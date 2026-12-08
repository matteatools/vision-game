/* Online failure checks using the real game UI and a local transport double.
 * All non-local traffic is blocked, including WebSockets. No room is published.
 */
const fs=require('node:fs'), path=require('node:path'), http=require('node:http'), assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const arg=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.split('=').slice(1).join('=');
const output=path.resolve(arg('output')||path.join(root,'../vision-game-work/logs/online-checks',new Date().toISOString().replace(/[:.]/g,'-')));
if(output===root||output.startsWith(root+path.sep))throw Error('Keep output outside the publishing repository.');
fs.mkdirSync(output,{recursive:true});
const fixture=fs.readFileSync(path.join(__dirname,'tests/fixtures/firebase-transport.js'),'utf8');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.mp3':'audio/mpeg','.wav':'audio/wav'};
const server=http.createServer((req,res)=>{
    try{
        const url=new URL(req.url,'http://localhost');
        if(url.pathname==='/__firebase.js'){res.writeHead(200,{'Content-Type':mime['.js']});res.end(fixture);return;}
        let file=path.resolve(root,decodeURIComponent(url.pathname.replace(/^\/vision-game\//,'')));
        if(!file.startsWith(root+path.sep))throw Error('outside root');
        if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');
        let body=fs.readFileSync(file);
        if(file===path.join(root,'games/classroom-werewolf/game.js')){
            // This game bundles Firebase. Replace only its SDK bindings at the
            // initialization boundary, retaining the production room engine/UI.
            let source=body.toString();const start=source.indexOf('async function F6(){'),end=source.indexOf('var pN,hN=',start);
            assert.ok(start>0&&end>start,'Classroom SDK injection boundary moved');
            source=source.slice(0,start)+`async function F6(){const f=await import('/__firebase.js');({ref:$n,get:vs,set:ys,onValue:Jn,serverTimestamp:Js,onDisconnect:$R,runTransaction:j_,update:JR}=f);await f.getAuth().authStateReady();return{db:f.getDatabase(),uid:'test-user',now:Date.now}}`+source.slice(end);
            body=Buffer.from(source);
        }
        res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
    }catch(error){res.writeHead(404);res.end(String(error));}
});
const cases=[
    {slug:'magic-gems',open:'#gems-online',create:'#duel-create',prefix:'puzzleRooms/gems/',key:'puzzle-duel:gems'},
    {slug:'post-office',open:'#post-online',create:'#duel-create',prefix:'puzzleRooms/post/',key:'puzzle-duel:post'},
    {slug:'pyoko-harvest',open:'#online-button',create:'#harvest-create',prefix:'harvestRooms/',key:'pyoko-harvest:online'},
    {slug:'color-ghosts',open:'#coop-button',create:'#coop-create',prefix:'ghostRooms/'},
    {slug:'total-ten',open:'button[onclick*="slimeMatch.openRoom"]',create:'[data-create]',prefix:'slimeMatches/'},
    {slug:'anzan-hero',href:'anzan-hero/online/',create:'#create',prefix:'heroRooms/',key:'anzan-coop-session'},
    {slug:'kemono-karate',href:'kemono-karate/online/',create:'#enter',prefix:'karateMatches/',key:'kemono-karate:pending-room'},
    {slug:'classroom-werewolf',prefix:'classroomWolfV2/rooms/'}
].filter(c=>!arg('games')||arg('games').split(',').includes(c.slug));
const results=[];
async function actionAck(page,context,game,room,base) {
    let target;
    if(game.slug==='kemono-karate'){
        const seed=await page.evaluate(room=>{__fakeFirebase.write(room+'/players/1',{uid:'peer',token:'peer',fighter:'leon'});return __fakeFirebase.data;},room);
        await context.addInitScript(seed=>{globalThis.__firebaseSeed=seed;},seed);
        await page.goto(base+'kemono-karate/online/dojo.html?room='+room.split('/').at(-1));
        await page.locator('.p1 [data-action="charge"]:enabled').waitFor();
        target=room+'/turns/1/0';
        await page.evaluate(()=>{__fakeFirebase.holdWrites=true;});
        await page.locator('.p1 [data-action="charge"]').click();
    }else if(game.slug==='magic-gems'){
        await page.evaluate(room=>{
            const original=magicGemsOnline.mount;
            magicGemsOnline.mount=function(host,q,answer,locked){globalThis.__submit=answer;return original.call(this,host,q,answer,locked);};
            __fakeFirebase.write(room+'/guest',{uid:'peer',token:'peer',at:Date.now()-3100});
        },room);
        await page.waitForFunction(()=>typeof globalThis.__submit==='function');
        target=room+'/state';
        await page.evaluate(room=>{__fakeFirebase.holdWrites=true;__submit(__fakeFirebase.read(room+'/questions/0').answer);},room);
    }else if(game.slug==='post-office'){
        await page.evaluate(room=>{
            __fakeFirebase.write(room+'/questions/0',{board:JSON.stringify([['red','red','red'],['red','red']]),answer:'yes'});
            __fakeFirebase.write(room+'/guest',{uid:'peer',token:'peer',at:Date.now()-3100});
        },room);
        await page.locator('#whistle-button:enabled').waitFor();target=room+'/state';
        await page.evaluate(()=>{__fakeFirebase.holdWrites=true;});
        await page.locator('#whistle-button').click();
    }else if(game.slug==='pyoko-harvest'){
        await page.evaluate(room=>{
            __fakeFirebase.write(room+'/schedule',{'0':{at:0,until:20000,hole:0,type:'carrot'}});
            __fakeFirebase.write(room+'/guest',{uid:'peer',token:'peer',at:Date.now()-3100});
        },room);
        target=room+'/claims/0';await page.locator('.hole.active').waitFor();
        await page.evaluate(()=>{__fakeFirebase.holdWrites=true;});await page.locator('.hole.active').click();
    }else if(game.slug==='color-ghosts'){
        target=room+'/game';await page.evaluate(()=>{__fakeFirebase.holdWrites=true;});await page.locator('#coop-start').click();
    }else if(game.slug==='total-ten'){
        await page.evaluate(room=>__fakeFirebase.write(room+'/players/1',{uid:'peer',token:'peer',fighter:'slime'}),room);
        await page.waitForFunction(()=>slimeMatch.active);target=room+'/packet/0';
        await page.evaluate(()=>{__fakeFirebase.holdWrites=true;slimeMatch.send([{val:5},{val:5}],10);});
    }else if(game.slug==='anzan-hero'){
        await page.locator('#ready').click();
        await page.evaluate(room=>{
            const player=__fakeFirebase.read(room+'/public/players/0');
            __fakeFirebase.write(room+'/public/players/1',{...player,uid:'peer',token:'peer',nick:'ともだち',ready:true});
        },room);
        await page.locator('#start:enabled').click();
        await page.clock.fastForward(3200);
        await page.locator('#answers button:enabled').first().waitFor();
        const answer=await page.evaluate(room=>{
            const p=__fakeFirebase.read(room+'/public');return p.battles[p.active].rounds[1].question.answer;
        },room);
        target=room;await page.evaluate(()=>{__fakeFirebase.holdWrites=true;});
        await page.locator('#answers button[data-value="'+answer+'"]').click();
    }
    await page.waitForFunction(target=>__fakeFirebase.writes.some(w=>w.path===target),target);
    const count=await page.evaluate(target=>__fakeFirebase.count(target),target);
    await page.clock.fastForward(11000);
    await page.locator('#game-online-recovery[open]').waitFor();
    assert.equal(await page.evaluate(target=>__fakeFirebase.count(target),target),count,'Pending action must not be submitted twice');
    // Keyboard shortcuts must not reach the game while the recovery dialog has focus.
    await page.locator('#game-online-heading').evaluate(node=>{node.tabIndex=-1;node.focus();});
    await page.keyboard.press('a');await page.keyboard.press('Space');
    assert.equal(await page.evaluate(target=>__fakeFirebase.count(target),target),count);
    await page.evaluate(()=>{__fakeFirebase.holdWrites=false;__fakeFirebase.release();});
    await page.waitForFunction(()=>!GameOnline.state.visible);
    if(game.slug==='magic-gems'||game.slug==='post-office'){
        assert.equal(await page.evaluate(target=>__fakeFirebase.read(target).score0,target),1);
        assert.equal(await page.evaluate(target=>__fakeFirebase.writes.filter(w=>w.path===target&&w.value.action==='claim').length,target),1);
    }else if(game.slug==='anzan-hero'){
        assert.equal(await page.evaluate(room=>__fakeFirebase.writes.filter(w=>w.path===room&&Object.keys(w.value).some(k=>k.startsWith('private/test-user/'))).length,room),1);
    }else assert.equal(await page.evaluate(target=>__fakeFirebase.count(target),target),count);
}
async function main(){
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port, base=origin+'/vision-game/games/';
    const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
    try{
        for(const game of cases)for(const mode of (arg('modes')||('pending-entry,disconnect,late-ack,exit-pending-write,expired-room'+(game.slug==='classroom-werewolf'?'':',action-ack')+(['pyoko-harvest','color-ghosts'].includes(game.slug)?',module-preparation':''))).split(',')){
            const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
            const errors=[];const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
            let releaseModule;
            const moduleGate=new Promise(resolve=>{releaseModule=resolve;});
            await context.routeWebSocket('**/*',ws=>ws.close());
            await context.route('**/*',async route=>{
                const u=new URL(route.request().url());
                if(u.hostname==='www.gstatic.com'&&/\/firebase-[a-z]+\.js$/.test(u.pathname))return route.fulfill({contentType:mime['.js'],body:fixture});
                if(u.origin!==origin)return route.abort();
                if(mode==='module-preparation'&&u.pathname===`/vision-game/games/${game.slug}/${game.slug==='color-ghosts'?'coop':'online'}.js`)await moduleGate;
                return route.continue();
            });
            try{
                if(['pending-entry','late-ack','exit-pending-write','action-ack'].includes(mode))await page.clock.install();
                await page.goto(base+(game.href||game.slug+'/'),{waitUntil:'domcontentloaded'});
                await page.waitForFunction(()=>document.querySelector('#game-boot')?.dataset.state==='ready');
                await page.evaluate(async()=>{await import('/__firebase.js');});
                if(game.open)await page.locator(game.open).click();
                if(mode==='module-preparation'){
                    assert.equal(await page.locator(game.create).isDisabled(),true,'Entry cannot be used before its handler loads');
                    const back=game.slug==='color-ghosts'?'#coop-back':'#harvest-back';
                    await page.locator(back).click();releaseModule();
                    await page.waitForFunction(selector=>!!document.querySelector(selector)?.onclick,game.create);
                    assert.equal(await page.locator(game.create).isVisible(),false,'Finishing preparation must not reopen a dismissed dialog');
                    await page.locator(game.open).click();
                }
                if(game.slug==='classroom-werewolf'){
                    await page.getByRole('button',{name:/(?:部屋|へや)をつくる/}).click();
                    const input=page.locator('input').first();await input.fill('テスト');
                }
                if(mode==='pending-entry')await page.evaluate(()=>{__fakeFirebase.holdAuth=true;});
                if(['late-ack','exit-pending-write'].includes(mode))await page.evaluate(()=>{__fakeFirebase.holdWrites=true;});
                const create=game.create?page.locator(game.create):page.getByRole('button',{name:/(?:部屋|へや)をつくる/}).last();
                await create.click();
                if(['pending-entry','late-ack','exit-pending-write'].includes(mode)){
                    await page.waitForFunction(()=>GameOnline.state.pending>0);
                    if(mode!=='pending-entry')await page.waitForFunction(()=>__fakeFirebase.writes.length>0);
                    await page.clock.fastForward(11000);
                    await page.locator('#game-online-recovery[open]').waitFor();
                    if(mode!=='late-ack'){
                        await page.locator('#game-online-recovery [data-exit]').click();
                        await page.waitForURL(base+game.slug+'/index.html');
                        assert.equal(await page.evaluate(()=>globalThis.GameOnline?.state.active??false),false);
                        if(game.key)assert.equal(await page.evaluate(key=>GameStorage.session.getItem(key),game.key),null);
                    }else{
                        const room=await page.evaluate(()=>__fakeFirebase.writes[0].path);
                        if(game.slug!=='classroom-werewolf')await page.locator('#game-online-recovery [data-retry]').click();
                        assert.equal(await page.evaluate(()=>GameOnline.state.visible),true,'Retry must not unlock an unacknowledged write');
                        await page.evaluate(()=>{__fakeFirebase.holdWrites=false;__fakeFirebase.release();});
                        await page.waitForFunction(()=>!GameOnline.state.visible&&GameOnline.state.pending===0);
                        assert.equal(await page.evaluate(room=>__fakeFirebase.count(room),room),1,'Late acknowledgement must not repeat room creation');
                    }
                }else{
                    await page.waitForFunction(()=>GameOnline.state.active&&GameOnline.state.connected&&GameOnline.state.pending===0,null,{timeout:15000});
                    const room=await page.evaluate(prefix=>__fakeFirebase.writes.find(w=>w.path.startsWith(prefix)&&w.path.slice(prefix.length).split('/').length===1)?.path,game.prefix);
                    assert.ok(room,'Room creation must reach the actual game backend');
                    if(mode==='action-ack'){
                        await actionAck(page,context,game,room,base);
                    }else if(mode==='disconnect'){
                        await page.evaluate(()=>__fakeFirebase.connection(false));
                        await page.locator('#game-online-recovery[open]').waitFor();
                        assert.equal(await page.locator('#game-lifecycle-resume[open]').count(),0);
                        if(game.slug==='classroom-werewolf')await page.evaluate(()=>__fakeFirebase.connection(true));
                        else await page.locator('#game-online-recovery [data-retry]').click();
                        if(game.slug==='color-ghosts')await page.waitForFunction(()=>GameOnline.state.error.includes('入り直して'));
                        else await page.waitForFunction(()=>!GameOnline.state.visible);
                        assert.equal(await page.evaluate(room=>__fakeFirebase.count(room),room),1,'Reconnection must not create a second room');
                        await page.evaluate(()=>{__fakeFirebase.connection(false);dispatchEvent(new Event('offline'));});
                        await page.locator('#game-online-recovery [data-exit]').click();
                        await page.waitForURL(base+game.slug+'/index.html');
                        if(game.key)assert.equal(await page.evaluate(key=>GameStorage.session.getItem(key),game.key),null);
                    }else if(mode==='expired-room'){
                        await page.evaluate(room=>{__fakeFirebase.connection(false);__fakeFirebase.write(room,null);__fakeFirebase.connection(true);},room);
                        await page.locator('#game-online-recovery[open]').waitFor();
                        await page.locator('#game-online-recovery [data-exit]').click();
                        await page.waitForURL(base+game.slug+'/index.html');
                    }
                }
                assert.deepEqual(errors,[]);
                results.push({game:game.slug,mode,pass:true});
            }catch(error){
                results.push({game:game.slug,mode,pass:false,error:String(error),errors,buttons:await page.locator('button:visible').allTextContents()});
                await page.screenshot({path:path.join(output,game.slug+'-'+mode+'.png')}).catch(()=>{});
            }finally{releaseModule();await context.close();fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));}
            console.log(JSON.stringify(results.at(-1)));
        }
    }finally{await browser.close();server.close();}
    const failed=results.filter(r=>!r.pass);console.log(`Online checks: ${results.length-failed.length}/${results.length} passed. Transport is simulated; no live rooms used.`);
    if(failed.length)process.exitCode=1;
}
main().catch(error=>{console.error(error);server.close();process.exitCode=1;});
