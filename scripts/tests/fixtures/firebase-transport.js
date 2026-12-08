// Browser fault-injection transport. Only check-online.cjs serves this module.
// No Firebase project, credentials, external requests, or real rooms are used.
const f = globalThis.__fakeFirebase ||= (() => {
    const listeners=new Set(), disconnects=new Map(), waiters=[];
    let data=globalThis.__firebaseSeed||{}, connected=true;
    const clone=x=>x==null?null:structuredClone(x);
    const read=path=>path==='.info/connected'?connected:path==='.info/serverTimeOffset'?0:path.split('/').filter(Boolean).reduce((v,k)=>v?.[k],data)??null;
    const snap=path=>{const value=clone(read(path));return {val:()=>clone(value),exists:()=>value!==null};};
    const materialize=(value,old)=>value?.['.sv']==='timestamp'?Date.now():value?.['.sv']?.increment!=null?(old||0)+value['.sv'].increment:
        value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,materialize(v,old?.[k])])):value;
    function notify(path='') {
        for(const l of listeners) if((connected||l.path.startsWith('.info/'))&&(!path||l.path===path||l.path.startsWith(path+'/')||path.startsWith(l.path+'/'))){
            const snapshot=snap(l.path);queueMicrotask(()=>{if(listeners.has(l))l.callback(snapshot);});
        }
    }
    function write(path,value) {
        const parts=path.split('/').filter(Boolean),last=parts.pop();let node=data;
        for(const key of parts)node=node[key]??={};
        if(value===null)delete node[last];else node[last]=materialize(value,node[last]);
        notify(path);
    }
    function gate(kind) {
        if((kind==='auth'&&api.holdAuth)||(kind==='ack'&&api.holdWrites)||(kind==='read'&&api.holdReads)||!connected)
            return new Promise(resolve=>waiters.push({kind,resolve}));
        return Promise.resolve();
    }
    function release() {
        for(let i=waiters.length-1;i>=0;i--){const w=waiters[i];if(connected&&!(w.kind==='auth'&&api.holdAuth)&&!(w.kind==='ack'&&api.holdWrites)&&!(w.kind==='read'&&api.holdReads)){waiters.splice(i,1);w.resolve();}}
    }
    const api={holdAuth:false,holdWrites:false,holdReads:false,writes:[],reconnects:0,db:{},gate,read,snap,write,notify,
        listeners,disconnects,release,
        connection(value){connected=value;if(!value){for(const [path,v] of disconnects)write(path,v);disconnects.clear();}notify('.info/connected');if(value){notify();release();}},
        deny(path){for(const l of listeners)if(l.path===path)l.error?.(Object.assign(Error('denied'),{code:'PERMISSION_DENIED'}));},
        count(path){return api.writes.filter(w=>w.path===path).length;},
        get data(){return clone(data);},get connected(){return connected;}
    };
    return api;
})();
export const initializeApp=()=>({});
export const browserSessionPersistence={};
export const setPersistence=async()=>{};
export const getAuth=()=>({currentUser:{uid:'test-user'},authStateReady:()=>f.gate('auth')});
export const signInAnonymously=async()=>({user:{uid:'test-user'}});
export const getDatabase=()=>f.db;
export const ref=(_,path='')=>({path});
export const child=(parent,path)=>({path:parent.path+'/'+path});
export const serverTimestamp=()=>({'.sv':'timestamp'});
export const increment=n=>({'.sv':{increment:n}});
export async function get(reference){await f.gate('read');return f.snap(reference.path);}
export async function set(reference,value){
    await f.gate('connected');
    f.writes.push({path:reference.path,value:structuredClone(value)});
    f.write(reference.path,value);
    await f.gate('ack');
}
export async function update(reference,values){
    await f.gate('connected');
    f.writes.push({path:reference.path,value:structuredClone(values)});
    for(const [path,value]of Object.entries(values))f.write(reference.path+'/'+path,value);
    await f.gate('ack');
}
export async function runTransaction(reference,updater){
    await f.gate('connected');const next=updater(f.snap(reference.path).val());
    if(next===undefined)return{committed:false,snapshot:f.snap(reference.path)};
    await set(reference,next);return{committed:true,snapshot:f.snap(reference.path)};
}
export function onValue(reference,callback,error){
    const listener={path:reference.path,callback,error};f.listeners.add(listener);
    queueMicrotask(()=>{if(f.listeners.has(listener)&&(f.connected||reference.path.startsWith('.info/')))callback(f.snap(reference.path));});
    return()=>f.listeners.delete(listener);
}
export function onDisconnect(reference){return{
    async set(value){await f.gate('connected');f.disconnects.set(reference.path,value);},
    async remove(){await f.gate('connected');f.disconnects.set(reference.path,null);},
    async update(value){await f.gate('connected');f.disconnects.set(reference.path,value);},
    async cancel(){await f.gate('connected');f.disconnects.delete(reference.path);}
};}
export const goOffline=()=>f.connection(false);
export const goOnline=()=>{f.reconnects++;f.connection(true);};
