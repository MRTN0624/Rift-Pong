const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { gzipSync } = require('node:zlib');
const { WebSocket } = require('ws');
const { createRiftServer } = require('../server.js');
const { RateLimiter, requestIP } = require('../security/policy.js');

const ORIGIN='https://rift.example';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function setup(t,securityOptions={}){
    const backend=createRiftServer({securityOptions});
    backend.server.listen(0,'127.0.0.1');
    await once(backend.server,'listening');
    const base='http://127.0.0.1:'+backend.server.address().port;
    const sockets=[];
    t.after(async()=>{
        for(const ws of sockets)ws.terminate();
        for(const ws of backend.wss.clients)ws.terminate();
        await new Promise(r=>backend.wss.close(r));
        await new Promise(r=>backend.server.close(r));
    });
    async function request(path,options){
        const res=await fetch(base+path,options);
        const data=res.status===204?null:await res.json();
        return {status:res.status,headers:res.headers,data};
    }
    function socket(path='/rift-ws',origin){
        const ws=new WebSocket(base.replace('http:','ws:')+path,origin===undefined?{}:{origin});
        sockets.push(ws);ws.on('error',()=>{});
        return ws;
    }
    async function open(path,origin){
        const ws=socket(path,origin);const messages=[];
        ws.on('message',raw=>messages.push(JSON.parse(raw.toString())));
        await once(ws,'open');
        const next=async(type)=>{
            const end=Date.now()+2500;
            while(Date.now()<end){
                const i=messages.findIndex(m=>m.type===type);
                if(i!==-1)return messages.splice(i,1)[0].payload;
                await pause(5);
            }
            throw new Error('Mensaje no recibido: '+type);
        };
        await next('welcome');
        const send=(type,payload={})=>ws.send(JSON.stringify({type,payload}));
        return {ws,next,send,messages};
    }
    function rejected(path,origin){
        const ws=socket(path,origin);
        return new Promise((resolve,reject)=>{
            ws.once('unexpected-response',(_,res)=>{res.resume();ws.terminate();resolve(res.statusCode);});
            ws.once('open',()=>reject(new Error('Upgrade indebidamente aceptado')));
            ws.once('error',reject);
        });
    }
    return {...backend,request,open,rejected};
}

test('Seguridad: producción exige una lista de orígenes HTTPS exactos y proxies explícitos',()=>{
    for(const origins of [[],['*'],['https://rift.example/'],['http://rift.example'],['https://user@rift.example']]){
        assert.throws(()=>createRiftServer({securityOptions:{production:true,allowedOrigins:origins}}),/RIFT_ALLOWED_ORIGINS/);
    }
    assert.throws(()=>createRiftServer({securityOptions:{production:true,allowedOrigins:[ORIGIN],trustProxy:['0.0.0.0/0']}}),/RIFT_TRUST_PROXY/);
});

test('Seguridad: REST rechaza orígenes ajenos y preflight inválido; CORS exacto y cabeceras seguras',async t=>{
    const { request,roomService }=await setup(t,{production:true,allowedOrigins:[ORIGIN]});
    for(const origin of ['null','https://rift.example.evil.test','http://localhost:3000']){
        const bad=await request('/api/rooms',{method:'POST',headers:{Origin:origin}});
        assert.equal(bad.status,403);assert.equal(bad.headers.get('access-control-allow-origin'),null);
    }
    assert.equal(roomService.rooms.size,0);
    const preflight=await request('/api/rooms',{method:'OPTIONS',headers:{
        Origin:ORIGIN,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,authorization'}});
    assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),ORIGIN);
    assert.equal(preflight.headers.get('access-control-allow-credentials'),null);
    const bad=await request('/api/rooms',{method:'OPTIONS',headers:{
        Origin:ORIGIN,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'x-unknown'}});
    assert.equal(bad.status,403);
    const ok=await request('/api/rooms',{method:'POST',headers:{Origin:ORIGIN}});
    assert.equal(ok.status,201);assert.equal(ok.headers.get('x-content-type-options'),'nosniff');
    assert.equal(ok.headers.get('cache-control'),'no-store');assert.equal(ok.headers.get('x-frame-options'),'DENY');
    assert.equal(ok.headers.get('referrer-policy'),'no-referrer');assert.equal(ok.headers.get('x-powered-by'),null);
    assert.match(ok.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.equal(ok.headers.get('access-control-allow-origin'),ORIGIN);
    assert.equal((await request('/api/health')).status,200);
    assert.equal((await request('/api/rooms',{method:'PUT'})).status,405);
    const compressed=await request('/api/rooms',{method:'POST',headers:{'Content-Type':'application/json','Content-Encoding':'gzip'},body:gzipSync('{}')});
    assert.equal(compressed.status,415);assert.equal(roomService.rooms.size,1);
});

test('Seguridad: límites REST antes de crear salas y no confiar en X-Forwarded-For por defecto',async t=>{
    const {request,roomService}=await setup(t,{httpRate:{capacity:4,windowMs:60_000},createRate:{capacity:1,windowMs:60_000}});
    assert.equal((await request('/api/rooms',{method:'POST'})).status,201);
    const limited=await request('/api/rooms',{method:'POST',headers:{'X-Forwarded-For':'198.51.100.90'}});
    assert.equal(limited.status,429);assert.equal(limited.data.error.code,'RATE_LIMIT');
    assert.equal(limited.headers.get('retry-after'),'60');assert.equal(roomService.rooms.size,1);
    assert.equal((await request('/api/health')).status,200);
    assert.equal((await request('/api/health')).status,200);
    assert.equal((await request('/api/health',{headers:{'X-Forwarded-For':'198.51.100.91'}})).status,429);
});

test('Seguridad: límite de memoria y recuperación temporal; identidad de IP solo con proxy confiable',()=>{
    let now=0;
    const r=new RateLimiter({capacity:2,windowMs:100,maxEntries:1,now:()=>now});
    assert(r.take('a'));assert(r.take('a'));assert(!r.take('a'));assert(!r.take('b'));
    now=50;assert(r.take('a'));assert(!r.take('a'));
    now=200;assert(r.take('b'));assert.equal(r.entries.size,1);
    const req={socket:{remoteAddress:'10.0.0.1'},headers:{'x-forwarded-for':'192.0.2.99, 198.51.100.8'}};
    assert.equal(requestIP(req,()=>false),'10.0.0.1');
    assert.equal(requestIP(req,ip=>ip==='10.0.0.1'),'198.51.100.8');
    req.headers['x-forwarded-for']='not-an-ip';
    assert.equal(requestIP(req,()=>true),'10.0.0.1');
});

test('Seguridad: WebSocket solo por ruta esperada y origen autorizado en producción',async t=>{
    const {open,rejected,request}=await setup(t,{production:true,allowedOrigins:[ORIGIN]});
    assert.equal(await rejected('/rift-ws'),403);
    assert.equal(await rejected('/rift-ws','https://evil.example'),403);
    assert.equal(await rejected('/','https://rift.example'),404);
    assert.equal(await rejected('/rift-ws?token=forbidden',ORIGIN),404);
    const ok=await open('/rift-ws',ORIGIN);ok.send('ping');assert.deepEqual(await ok.next('pong'),{});
    assert.equal((await request('/api/health')).status,200);
});

test('Seguridad: JSON adverso, suplantaciones de campos y tramas binarias no interrumpen otras conexiones',async t=>{
    const {open,request}=await setup(t);
    const a=await open(),b=await open();
    // Objetos con tipos inesperados no alcanzan el despacho de acciones.
    for(const value of [null,[],{type:{startsWith:42},payload:{}},{type:'__proto__',payload:{}},{type:'ping',payload:{},extra:1}]){
        a.ws.send(JSON.stringify(value));await a.next('error');
    }
    a.ws.send(Buffer.from('binary'),{binary:true});await a.next('error');
    a.send('match:input',{id:'x',direction:1,slot:2});assert.equal((await a.next('match:error')).code,'INVALID_INPUT');
    b.send('ping');assert.deepEqual(await b.next('pong'),{});
    assert.equal((await request('/api/health')).status,200);
});

test('Seguridad: el presupuesto por conexión limita ráfagas sin expulsar a otros clientes',async t=>{
    const {open,request}=await setup(t,{unattachedRate:{capacity:3,windowMs:60_000}});
    const a=await open(),b=await open();
    const closed=once(a.ws,'close');
    for(let i=0;i<4;i++)a.send('ping');
    assert.equal((await closed)[0],1008);
    b.send('ping');assert.deepEqual(await b.next('pong'),{});
    assert.equal((await request('/api/health')).status,200);
});

test('Seguridad: capacidad de sockets por IP y recuperación al cerrar una conexión',async t=>{
    const {open,rejected,getStats}=await setup(t,{maxSockets:2,maxSocketsPerIP:1});
    const a=await open();
    assert.equal(await rejected('/rift-ws'),503);
    assert.equal(getStats().connections,1);
    const closed=once(a.ws,'close');a.ws.close();await closed;
    for(let i=0;i<50&&getStats().connections;i++)await pause(10);
    assert.equal(getStats().connections,0);
    const b=await open();b.send('ping');await b.next('pong');
});

test('Seguridad: una trama demasiado grande se aísla y no afecta a la API',async t=>{
    const {open,request}=await setup(t);
    const a=await open(),b=await open();
    const closed=once(a.ws,'close');
    a.ws.send('x'.repeat(4097));
    assert([1006,1009].includes((await closed)[0]));
    b.send('ping');await b.next('pong');
    assert.equal((await request('/api/health')).status,200);
});

test('Seguridad: los participantes no pueden falsificar pertenencia, anfitrión o dirección de juego',async t=>{
    const {open,request,roomService,matchService}=await setup(t);
    const h=(await request('/api/rooms',{method:'POST'})).data;
    const g=(await request('/api/rooms/'+h.room.code+'/join',{method:'POST'})).data;
    const other=(await request('/api/rooms',{method:'POST'})).data;
    const a=await open(),b=await open(),foreign=await open();
    foreign.send('room:attach',{code:h.room.code,token:other.player.token});
    assert.equal((await foreign.next('room:error')).code,'INVALID_SESSION');
    foreign.send('match:start');assert.equal((await foreign.next('match:error')).code,'NOT_IN_ROOM');
    a.send('room:attach',{code:h.room.code,token:h.player.token});await a.next('room:state');
    b.send('room:attach',{code:h.room.code,token:g.player.token});await b.next('room:state');
    b.send('match:start');assert.equal((await b.next('match:error')).code,'HOST_ONLY');
    assert.equal(matchService.matches.size,0);
    a.send('match:start');const m=await a.next('match:state');
    b.send('match:input',{id:m.id,direction:55});assert.equal((await b.next('match:error')).code,'INVALID_INPUT');
    b.send('match:input',{id:m.id,direction:1,slot:1});assert.equal((await b.next('match:error')).code,'INVALID_INPUT');
    const target=roomService.rooms.get(h.room.code);
    assert(!Object.hasOwn(target.players[0],'token'));assert(Buffer.isBuffer(target.players[0].tokenHash));
    const forbidden=await request('/api/rooms/'+h.room.code+'/session',{method:'DELETE',headers:{Authorization:'Bearer '+other.player.token}});
    assert.equal(forbidden.status,401);assert.equal(roomService.get(h.room.code).playerCount,2);
});
