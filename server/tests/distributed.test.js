const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {WebSocket}=require('ws');
const {createVercelServer,normalizeVercelURL,allowedOrigins}=require('../distributed/VercelServer.js');
const { MemorySharedStore,RedisSharedStore }=require('../distributed/SharedStore.js');
const {DistributedRooms}=require('../distributed/DistributedRooms.js');
const origin='https://rift.test';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function start(store,options={}){
    const instance=createVercelServer({store,env:{RIFT_ALLOWED_ORIGINS:origin},
        roomOptions:{matchOptions:{countdownMs:80},...options.roomOptions},
        socketOptions:{heartbeatMs:250,tickMs:25,rotationMs:100_000,...options.socketOptions}});
    instance.server.listen(0,'127.0.0.1');
    await once(instance.server,'listening');
    const base='http://127.0.0.1:'+instance.server.address().port;
    return {...instance,base,async stop(){
        for(const ws of instance.wss.clients)ws.terminate();
        await new Promise(resolve=>instance.wss.close(resolve));
        await new Promise(resolve=>instance.server.close(resolve));
    }};
}
async function request(base,path,method='GET',body,token){
    const response=await fetch(base+path,{method,headers:{Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:response.status,data:await response.json()};
}
function socket(base,path='/rift-ws'){
    const ws=new WebSocket(base.replace('http:','ws:')+path,{origin});
    const messages=[];
    ws.on('message',raw=>messages.push(JSON.parse(raw.toString())));
    ws.on('error',()=>{});
    const send=(type,payload={})=>ws.send(JSON.stringify({type,payload}));
    let cursor=0;
    async function wait(type,predicate=()=>true,timeout=5000){
        const end=Date.now()+timeout;
        while(Date.now()<end){
            const i=messages.findIndex((m,index)=>index>=cursor&&m.type===type&&predicate(m.payload));
            if(i!==-1){cursor=i+1;return messages[i].payload;}
            if(ws.readyState===WebSocket.CLOSED)throw new Error('Socket closed before '+type);
            await pause(5);
        }
        throw new Error('Wait timed out for '+type+'; messages='+messages.slice(-8).map(m=>m.type).join(','));
    }
    return {ws,send,wait,messages};
}
async function attach(base,session,path){
    const client=socket(base,path);
    await client.wait('welcome');
    client.send('room:attach',{code:session.room.code,token:session.player.token});
    await client.wait('room:state',p=>p.player.slot===session.player.slot);
    await client.wait('chat:history');
    return client;
}
async function createPair(a,b){
    const host=(await request(a.base,'/api/rooms','POST',{name:'Host'})).data;
    const guest=(await request(b.base,'/api/rooms/'+host.room.code+'/join','POST',{name:'Guest'})).data;
    return {host,guest};
}

test('Vercel: exact origins and internal routing for REST / WebSocket',()=>{
    assert.deepEqual(allowedOrigins({VERCEL_PROJECT_PRODUCTION_URL:'rift-pong.vercel.app',VERCEL_URL:'unique.vercel.app'}),['https://rift-pong.vercel.app','https://unique.vercel.app']);
    for(const [path,expected] of [
        ['/api/rift?__route=health','/api/health'],
        ['/api/rift?__route=room&__code=ABC123','/api/rooms/ABC123'],
        ['/api/rift?__route=join&__code=ABC123','/api/rooms/ABC123/join'],
        ['/api/rift?__route=leave&__code=ABC123','/api/rooms/ABC123/session'],
        ['/api/rift?__route=ws','/rift-ws'],
        ['/api/rift?__route=ws&token=secret','/api/rift?__route=ws&token=secret']
    ]){
        const req={url:path};normalizeVercelURL(req);assert.equal(req.url,expected);
    }
});
test('Distributed: independent HTTP instances, atomic room capacity and concurrent join',async t=>{
    const store=new MemorySharedStore();
    const a=await start(store,{roomOptions:{maxRooms:2}}),b=await start(store,{roomOptions:{maxRooms:2}});
    t.after(async()=>{await a.stop();await b.stop();});
    assert.equal((await request(a.base,'/api/rift?__route=health')).status,200);
    const created=await request(a.base,'/api/rift?__route=rooms','POST',{name:'Host'});
    assert.equal(created.status,201);
    const code=created.data.room.code;
    const join=await Promise.all([request(a.base,'/api/rooms/'+code+'/join','POST',{name:'Guest A'}),request(b.base,'/api/rooms/'+code+'/join','POST',{name:'Guest B'})]);
    assert.deepEqual(join.map(x=>x.status).sort(),[200,409]);
    const publicRoom=await request(b.base,'/api/rooms/'+code);
    assert.equal(publicRoom.data.room.playerCount,2);
    assert(!JSON.stringify(publicRoom.data).includes('token'));
    assert.equal((await request(a.base,'/api/rooms','POST',{})).status,201);
    assert.equal((await request(b.base,'/api/rooms','POST',{})).status,503);
    assert.equal((await request(b.base,'/api/rooms/'+code+'/session','DELETE',undefined,created.data.player.token)).status,200);
    assert.equal((await request(a.base,'/api/rooms/'+code)).status,404);
    assert.equal((await request(b.base,'/api/rooms','POST',{})).status,201);
});

async function crossMatch(t,store) {
    const a=await start(store),b=await start(store);
    t.after(async()=>{await a.stop();await b.stop();});
    const {host,guest}=await createPair(a,b);
    let h=await attach(a.base,host,'/api/rift?__route=ws'),g=await attach(b.base,guest);
    await h.wait('room:state',p=>p.room.ready);
    // Guest is not authorized to start.
    g.send('match:start');assert.equal((await g.wait('match:error')).code,'HOST_ONLY');
    h.send('match:start');
    const hs=await h.wait('match:state',p=>p.phase==='playing');
    const gs=await g.wait('match:state',p=>p.phase==='playing');
    assert.equal(hs.id,gs.id);
    // Both clients move, guest is on the other server. The score and physics
    // are still decided by a single authoritative room state.
    h.send('match:input',{id:hs.id,direction:-1});g.send('match:input',{id:hs.id,direction:1});
    const moved=await h.wait('match:state',p=>p.id===hs.id&&p.paddles[0]<295&&p.paddles[1]>305);
    const guestMoved=await g.wait('match:state',p=>p.id===hs.id&&p.tick>=moved.tick);
    assert.equal(guestMoved.id,moved.id);
    g.send('chat:send',{text:'Hola desde otra instancia',requestId:'test-request-1234'});
    const msg=await h.wait('chat:message',p=>p.message.text==='Hola desde otra instancia');
    assert.equal(msg.message.slot,2);
    await g.wait('chat:ack',p=>p.requestId==='test-request-1234');
    const last=await h.wait('match:state',p=>p.phase==='playing');
    g.send('match:pause',{id:hs.id,revision:last.pauseRevision});
    const paused=await h.wait('match:state',p=>p.phase==='paused');
    assert.equal((await g.wait('match:state',p=>p.phase==='paused')).pausedBy,2);
    h.send('match:resume',{id:hs.id,revision:paused.pauseRevision});
    await h.wait('match:state',p=>p.phase==='playing');
    // Host disappears; resuming on the other instance keeps room and match.
    h.ws.terminate();
    await g.wait('match:state',p=>p.phase==='waiting');
    h=await attach(b.base,host);
    const recovered=await h.wait('match:state',p=>p.id===hs.id&&p.phase==='playing');
    assert.equal(recovered.id,hs.id);
    const history=h.messages.find(m=>m.type==='chat:history');
    assert(history.payload.messages.some(m=>m.text==='Hola desde otra instancia'));
    assert.equal((await request(a.base,'/api/rooms/'+host.room.code+'/session','DELETE',undefined,host.player.token)).status,200);
    const end=await g.wait('room:ended');
    assert.equal(end.reason,'HOST_LEFT');
    assert.equal((await request(b.base,'/api/rooms/'+host.room.code)).status,404);
}

test('Distributed: match, movement, chat, pause and recovery across two instances',async t=>{
    await crossMatch(t,new MemorySharedStore());
});
test('Distributed: replacing a session across instances invalidates the old connection',async t=>{
    const store=new MemorySharedStore(),a=await start(store),b=await start(store);
    t.after(async()=>{await a.stop();await b.stop();});
    const {host}=await createPair(a,b);
    const old=await attach(a.base,host);
    const next=await attach(b.base,host);
    assert.equal((await old.wait('room:ended')).reason,'SESSION_REPLACED');
    assert.equal(next.ws.readyState,WebSocket.OPEN);
    const state=await request(a.base,'/api/rooms/'+host.room.code);
    assert.equal(state.data.room.slots[0].connected,true);
});
test('Distributed: leases expire and release room capacity even without close events',async()=>{
    let time=100_000;
    const store=new MemorySharedStore({now:()=>time}),rooms=new DistributedRooms(store,{now:()=>time,maxRooms:1,graceMs:100,reservationMs:100});
    const h=await rooms.create('Host');
    const b=await rooms.attach(h.room.code,h.player.token,'host-id');
    time+=30_050; // lease expired, grace still available
    const state=await rooms.get(h.room.code);
    assert.equal(state.slots[0].connected,false);
    await assert.rejects(rooms.renew(b,'host-id'),e=>e.code==='NOT_IN_ROOM');
    time+=100;
    await assert.rejects(rooms.get(h.room.code),e=>e.code==='ROOM_NOT_FOUND');
    await rooms.create('Next');
});
test('Distributed: Redis failure does not silently fall back to process memory',async t=>{
    const store=new MemorySharedStore();
    store.health=async()=>{throw new Error('secret credential');};
    const a=await start(store);t.after(()=>a.stop());
    const response=await request(a.base,'/api/health');
    assert.equal(response.status,503);assert(!JSON.stringify(response.data).includes('secret'));
});

// Optional integration test. Use a disposable local Redis, never production.
// Two separate Redis clients share one namespace and one pub/sub channel.
test('Real Redis: multi-instance transport and atomic state', {skip:!process.env.RIFT_TEST_REDIS_URL}, async t=>{
    const prefix='rift-test:'+require('node:crypto').randomUUID()+':{rooms}';
    const a=new RedisSharedStore({url:process.env.RIFT_TEST_REDIS_URL,prefix});
    const b=new RedisSharedStore({url:process.env.RIFT_TEST_REDIS_URL,prefix});
    // crossMatch uses a shared object for memory; the real test supplies two
    // independent connections, simulating separate function instances.
    const one=await start(a),two=await start(b);
    t.after(async()=>{await one.stop();await two.stop();a.close();b.close();});
    const {host,guest}=await createPair(one,two);
    const h=await attach(one.base,host),g=await attach(two.base,guest);
    await h.wait('room:state',p=>p.room.ready);
    h.send('match:start');
    const first=await h.wait('match:state',p=>p.phase==='playing');
    await g.wait('match:state',p=>p.id===first.id&&p.phase==='playing');
    g.send('match:input',{id:first.id,direction:1});
    await h.wait('match:state',p=>p.paddles[1]>310);
    await request(one.base,'/api/rooms/'+host.room.code+'/session','DELETE',undefined,host.player.token);
    await g.wait('room:ended',p=>p.reason==='HOST_LEFT');
});
