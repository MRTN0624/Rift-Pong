const { randomUUID }=require('node:crypto');
const { WebSocket,WebSocketServer }=require('ws');
const { RoomError }=require('../services/RoomService.js');
const { RateLimiter }=require('../security/policy.js');
const { parseMessage,validPayload }=require('../security/messages.js');
const { REQUEST_ID }=require('../../shared/ChatRules.cjs');

function createDistributedSockets(server,rooms,store,policy,{
    heartbeatMs=10_000,attachTimeoutMs=30_000,rotationMs=270_000,tickMs=33,guestInputMs=120
}={}){
    const wss=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false,autoPong:false,maxFragments:32,maxBufferedChunks:128});
    const sockets=new Map(),counts=new Map(),running=new Set();
    function send(ws,type,payload={}){
        if(ws.readyState!==WebSocket.OPEN)return;
        if(ws.bufferedAmount>128*1024){ws.terminate();return;}
        ws.send(JSON.stringify({type,payload}),err=>{if(err)ws.terminate();});
    }
    function reject(socket,status,msg){
        socket.on('error',()=>{});
        socket.end('HTTP/1.1 '+status+' '+msg+'\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    }
    const upgrade=(req,socket,head)=>{
        const ip=policy.ip(req);
        if(!policy.totalUpgrades.take('all')||!policy.upgrades.take(ip))return reject(socket,429,'Too Many Requests');
        if(req.url!=='/rift-ws')return reject(socket,404,'Not Found');
        if(!policy.originAllowed(req.headers.origin,true))return reject(socket,403,'Forbidden');
        if(sockets.size>=policy.maxSockets||(counts.get(ip)||0)>=policy.maxSocketsPerIP)return reject(socket,503,'Service Unavailable');
        wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req,ip));
    };
    server.on('upgrade',upgrade);
    const events=entries=>{
        for(const e of entries){
            const ws=sockets.get(e.id);
            if(!ws||ws.readyState!==WebSocket.OPEN)continue;
            if(e.type==='match:state') {
                ws.active=['playing','countdown'].includes(e.payload.phase);
                if(e.payload.phase!=='playing'){ws.pendingInput=null;ws.lastDirection=null;}
            }
            if(e.type==='match:ended'||e.type==='room:ended') {ws.active=false;ws.pendingInput=null;}
            send(ws,e.type,e.payload);
            if(e.type==='room:ended'){
                ws.binding=null;
                ws.close(e.payload.reason==='SESSION_REPLACED'?4001:4003,e.payload.reason);
            }
        }
    };
    // Pub/sub is not a history. On broker failure reconnect and replay the
    // authoritative room/match/chat state rather than keeping stale sockets.
    const failure=()=>{for(const ws of sockets.values())ws.close(1012,'RECONNECT');};
    store.on('events',events);
    store.on('failure',failure);

    const roomError=(ws,type,error,payload={})=>{
        if(!(error instanceof RoomError)){
            ws.close(1013,'RETRY');
            return;
        }
        // A missing/invalid binding must not keep presenting stale game data.
        if(ws.binding&&['ROOM_NOT_FOUND','NOT_IN_ROOM','INVALID_SESSION'].includes(error.code)){
            if(error.code==='NOT_IN_ROOM'){
                ws.close(1012,'RECONNECT');return;
            }
            send(ws,'room:ended',{reason:error.code});ws.binding=null;ws.close(4003,error.code);return;
        }
        if(type==='chat:send'){
            send(ws,'chat:error',{code:error.code,message:error.message,
                requestId:typeof payload.requestId==='string'&&REQUEST_ID.test(payload.requestId)?payload.requestId:null});
        }else send(ws,type.startsWith('match:')?'match:error':'room:error',{code:error.code,message:error.message});
    };
    function queue(ws,operation) {
        if(++ws.queued>32){ws.close(1008,'RATE_LIMIT');ws.queued--;return;}
        ws.chain=ws.chain.then(async()=>{
            if(ws.readyState!==WebSocket.OPEN)return;
            await operation();
        }).catch(()=>ws.close(1013,'RETRY')).finally(()=>ws.queued--);
    }

    wss.on('connection',(ws,req,ip)=>{
        const id=randomUUID();ws.id=id;ws.binding=null;ws.active=false;ws.pendingInput=null;ws.lastInputAt=0;ws.lastDirection=null;
        ws.chain=Promise.resolve();ws.queued=0;ws.alive=true;ws.flushing=false;
        sockets.set(id,ws);counts.set(ip,(counts.get(ip)||0)+1);
        const attached=new RateLimiter(policy.socketRate),unattached=new RateLimiter(policy.unattachedRate);
        const budget=()=>{
            if((ws.binding?attached:unattached).take('socket'))return true;
            ws.close(1008,'RATE_LIMIT');return false;
        };
        let invalid=0;
        function malformed(){
            send(ws,'error',{message:'Mensaje inválido o no admitido'});
            if(++invalid>=8)ws.close(1008,'INVALID_MESSAGES');
        }
        const attachDeadline=setTimeout(()=>{if(!ws.binding)ws.terminate();},attachTimeoutMs);attachDeadline.unref();
        const rotate=setTimeout(()=>ws.close(1012,'RECONNECT'),rotationMs);rotate.unref();
        // Install handlers before awaiting Redis, but require the subscription
        // before any action. This also covers a cold-started invocation.
        const ready=store.subscribe().then(()=>{send(ws,'welcome',{id});return true;},()=>{ws.close(1013,'RETRY');return false;});
        ws.on('ping',data=>{if(ws.readyState===WebSocket.OPEN&&budget())ws.pong(data,undefined,e=>{if(e)ws.terminate();});});
        ws.on('pong',()=>{
            if(!budget())return;ws.alive=true;
            if(ws.binding)queue(ws,async()=>{
                try {if(ws.binding)await rooms.renew(ws.binding,id);}
                catch(e){roomError(ws,'room:attach',e);}
            });
        });
        ws.on('error',()=>ws.terminate());
        ws.on('close',()=>{
            clearTimeout(attachDeadline);clearTimeout(rotate);
            sockets.delete(id);ws.pendingInput=null;
            const left=(counts.get(ip)||1)-1;
            if(left)counts.set(ip,left);else counts.delete(ip);
            const binding=ws.binding;ws.binding=null;
            if(binding)rooms.detach(binding,id).catch(()=>{});
        });
        ws.on('message',(raw,binary)=>{
            if(ws.readyState!==WebSocket.OPEN||!budget())return;
            const msg=parseMessage(raw,binary);
            if(!msg){malformed();return;}
            const {type,payload}=msg;
            if(!validPayload(msg)){
                if(++invalid>=8)ws.close(1008,'INVALID_MESSAGES');
                roomError(ws,type,new RoomError(400,type==='chat:send'?'CHAT_INVALID':type.startsWith('match:')?'INVALID_INPUT':'INVALID_REQUEST','Mensaje inválido.'),payload);return;
            }
            if(type==='ping'){send(ws,'pong');return;}
            // Inputs are replaceable state, not commands requiring replay. Keep
            // only the latest valid direction instead of building a Redis queue.
            if(type==='match:input'&&ws.binding){
                if(typeof payload.id!=='string'||![-1,0,1].includes(payload.direction)){
                    roomError(ws,type,new RoomError(400,'INVALID_INPUT','Movimiento inválido.'),payload);return;
                }
                ws.pendingInput={binding:ws.binding,id,payload};
                return;
            }
            queue(ws,async()=>{
                if(!await ready||ws.readyState!==WebSocket.OPEN)return;
                try{
                    if(type==='room:attach'){
                        if(ws.binding){send(ws,'room:error',{code:'ALREADY_ATTACHED'});return;}
                        const binding=await rooms.attach(payload.code,payload.token,id);
                        if(ws.readyState!==WebSocket.OPEN){await rooms.detach(binding,id);return;}
                        ws.binding=binding;clearTimeout(attachDeadline);return;
                    }
                    const result=await rooms.action(ws.binding,id,type,payload);
                    if(type==='chat:send')send(ws,'chat:ack',result);
                }catch(e){
                    roomError(ws,type,e,payload);
                    if(type==='room:attach'&&++invalid>=8)ws.close(1008,'INVALID_MESSAGES');
                }
            });
        });
    });

    // One scheduler per active instance. Only the current host connection
    // advances a room; a guest on another instance contributes inputs through
    // CAS. No polling/Redis traffic while there are no relevant local sockets.
    const scheduler=setInterval(()=>{
        const hosts=new Map();
        for(const ws of sockets.values()){
            if(ws.binding?.slot===1 && ws.readyState===WebSocket.OPEN)hosts.set(ws.binding.code,ws);
        }
        for(const [code,host] of hosts){
            if(!host.active||running.has(code))continue;
            running.add(code);
            const inputs=[];
            for(const ws of sockets.values()){
                if(ws.binding?.code===code&&ws.pendingInput){
                    inputs.push(ws.pendingInput);ws.pendingInput=null;
                }
            }
            rooms.tick(code,host.id,inputs).then(result=>{
                if(result===null){
                    for(const item of inputs){const ws=sockets.get(item.id);if(ws&&!ws.pendingInput)ws.pendingInput=item;}
                }else if(!result.owned)host.close(1012,'RECONNECT');
                // Activity also updates via committed match state broadcasts;
                // do not undo a newer state event with an older tick result.
            }).catch(e=>roomError(host,'match:input',e)).finally(()=>running.delete(code));
        }
        for(const ws of sockets.values()){
            if(!ws.binding||!ws.pendingInput||hosts.has(ws.binding.code)||ws.flushing||!ws.active)continue;
            const pending=ws.pendingInput,now=Date.now();
            if(pending.payload.direction===ws.lastDirection&&now-ws.lastInputAt<guestInputMs)continue;
            ws.pendingInput=null;ws.flushing=true;
            const binding=ws.binding;
            rooms.action(binding,ws.id,'match:input',pending.payload).then(()=>{
                ws.lastDirection=pending.payload.direction;ws.lastInputAt=Date.now();
            }).catch(e=>roomError(ws,'match:input',e)).finally(()=>{ws.flushing=false;});
        }
    },tickMs);scheduler.unref();
    const heartbeat=setInterval(()=>{
        for(const ws of sockets.values()){
            if(ws.readyState!==WebSocket.OPEN)continue;
            if(!ws.alive){ws.terminate();continue;}
            ws.alive=false;ws.ping(undefined,undefined,e=>{if(e)ws.terminate();});
        }
    },heartbeatMs);heartbeat.unref();
    wss.once('close',()=>{
        server.off('upgrade',upgrade);clearInterval(scheduler);clearInterval(heartbeat);
        store.off('events',events);store.off('failure',failure);
    });
    return {wss,getStats:()=>({connections:sockets.size})};
}
module.exports={createDistributedSockets};
