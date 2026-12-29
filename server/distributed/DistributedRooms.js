const { RoomService, RoomError } = require('../services/RoomService.js');
const { MatchService } = require('../services/MatchService.js');
const { ChatService } = require('../services/ChatService.js');
const { RiftMatch, STEP_MS } = require('../services/RiftMatch.js');

const LEASE_MS=30_000;
const codePattern=/^[A-HJ-NP-Z2-9]{6}$/;
function normalize(code) {
    if(typeof code!=='string' || !codePattern.test(code.toUpperCase()))
        throw new RoomError(400,'INVALID_CODE','Código inválido.');
    return code.toUpperCase();
}
const missing=()=>new RoomError(404,'ROOM_NOT_FOUND','La sala no existe o ha caducado.');
const unavailable=()=>new RoomError(503,'SERVER_BUSY','El servidor está ocupado. Inténtalo de nuevo.');
function deadline(room, grace) {
    const host=room.players.find(p=>p.slot===1);
    return Math.min(room.expiresAt, host.connectionId ? host.leaseUntil+grace : host.reconnectUntil);
}
function encodeRoom(room) {
    return {...room,players:room.players.map(p=>({...p,tokenHash:p.tokenHash.toString('hex')}))};
}
function decodeRoom(room) {
    return {...room,players:room.players.map(p=>({...p,tokenHash:Buffer.from(p.tokenHash,'hex')}))};
}
function encodeMatch(match) {
    if(!match) return null;
    const {random,...data}=match;
    return {...data,inputs:data.inputs.map(i=>({...i,at:Number.isFinite(i.at)?i.at:null}))};
}
function decodeMatch(data) {
    return data ? Object.assign(Object.create(RiftMatch.prototype),data,{
        random:Math.random,inputs:data.inputs.map(i=>({...i,at:i.at===null?-Infinity:i.at}))
    }) : null;
}
function encodeHistory(h) { return h ? {messages:h.messages,rates:[...h.rates]} : null; }

class DistributedRooms {
    constructor(store,{now=Date.now,maxRooms=10,graceMs=30_000,reservationMs=30_000,ttlMs=30*60_000,matchOptions={}}={}) {
        if(!Number.isSafeInteger(maxRooms)||maxRooms<1||maxRooms>1000) throw new Error('Invalid room cap');
        Object.assign(this,{store,now,maxRooms,graceMs,reservationMs,ttlMs,matchOptions});
    }
    local(now) { return new RoomService({now:()=>now,graceMs:this.graceMs,reservationMs:this.reservationMs,ttlMs:this.ttlMs}); }
    async create(name) {
        for(let i=0;i<8;i++){
            const now=this.now(),rooms=this.local(now),result=rooms.create(name);
            const room=rooms.rooms.get(result.room.code);
            const raw=JSON.stringify({revision:0,room:encodeRoom(room),match:null,history:null,clock:now,accumulator:0});
            const status=await this.store.create(room.code,raw,deadline(room,this.graceMs),this.maxRooms,now);
            if(status===1)return result;
            if(status===-1)throw new RoomError(503,'ROOM_LIMIT','No hay capacidad para crear más salas.');
        }
        throw unavailable();
    }

    // Every operation works on a private copy. Only a successful Redis CAS
    // publishes its effects. This prevents double joins, scores and rematches
    // even when REST and sockets run in different instances.
    async transact(code,fn,{attempts=8}={}) {
        code=normalize(code);
        for(let attempt=0;attempt<attempts;attempt++){
            const raw=await this.store.load(code);
            if(raw===null)throw missing();
            const previous=JSON.parse(raw),now=this.now(),rooms=this.local(now),events=[];
            const room=decodeRoom(previous.room);
            rooms.rooms.set(code,room);
            const target=(id,type,payload)=>{if(id)events.push({id,type,payload});};
            const broadcast=(key,type,payload)=>{
                for(const id of rooms.connectionIds(key)) target(id,type,payload);
            };
            rooms.on('change',state=>{
                for(const p of rooms.rooms.get(code)?.players||[])
                    target(p.connectionId,'room:state',{room:state,player:{id:p.id,slot:p.slot}});
            });
            rooms.on('revoked',({connectionId,reason})=>target(connectionId,'room:ended',{reason}));
            const matches=new MatchService(rooms,{broadcast,now:()=>now,autoTick:false,matchOptions:this.matchOptions});
            const chat=new ChatService(rooms,{broadcast,now:()=>now});
            const m=decodeMatch(previous.match);
            if(m)matches.matches.set(code,m);
            if(previous.history)chat.histories.set(code,{messages:previous.history.messages,rates:new Map(previous.history.rates)});
            const ctx={code,now,rooms,matches,chat,target,broadcast,clock:previous.clock,accumulator:previous.accumulator};
            // A function can disappear without a close event. Expiring its
            // presence lease starts the existing reconnect grace period.
            let changedPresence=false;
            for(const p of room.players){
                if(p.connectionId && p.leaseUntil<=now){
                    const old=p.connectionId;
                    p.connectionId=null;
                    p.reconnectUntil=p.leaseUntil+this.graceMs;
                    delete p.leaseUntil;
                    target(old,'room:ended',{reason:'SESSION_REPLACED'});
                    changedPresence=true;
                }
            }
            if(changedPresence){
                rooms.emit('change',rooms.serialize(room));
                ctx.clock=now;ctx.accumulator=0;
            }
            rooms.expireRoom(room,now);
            let result,error;
            try {
                if(!rooms.rooms.has(code))throw missing();
                result=fn(ctx);
            } catch(e){error=e;}
            const current=rooms.rooms.get(code),match=matches.matches.get(code);
            if(match?.id!==previous.match?.id || (match?.phase!==previous.match?.phase && !(previous.match?.phase==='countdown'&&match?.phase==='playing'))){
                ctx.clock=now;ctx.accumulator=0;
            }
            // Serialize before removing ephemeral listeners/maps.
            let after=current?{
                revision:previous.revision,room:encodeRoom(current),match:encodeMatch(match),
                history:encodeHistory(chat.histories.get(code)),clock:ctx.clock,accumulator:ctx.accumulator
            }:null;
            const comparable=after?JSON.stringify(after):null;
            chat.close();matches.close();
            if(comparable===raw && !events.length){
                if(error)throw error;
                return result;
            }
            if(after)after.revision++;
            const written=await this.store.commit(code,raw,after?JSON.stringify(after):null,
                current?deadline(current,this.graceMs):now,events,now);
            if(written){if(error)throw error;return result;}
            // Tick callers may safely skip a contested step; accumulated wall
            // clock time is included in the next transaction.
            if(attempts===1)return null;
            await new Promise(resolve=>setTimeout(resolve,2+Math.floor(Math.random()*5)));
        }
        throw unavailable();
    }
    get(code){return this.transact(code,c=>c.rooms.get(c.code));}
    join(code,name){return this.transact(code,c=>c.rooms.join(c.code,name));}
    leave(code,token){return this.transact(code,c=>c.rooms.leave(c.code,token));}
    attach(code,token,id){
        return this.transact(code,c=>{
            const result=c.rooms.attach(c.code,token,id);
            const player=c.rooms.rooms.get(c.code).players.find(p=>p.id===result.player.id);
            player.leaseUntil=c.now+LEASE_MS;
            const binding={code:c.code,playerId:player.id,slot:player.slot};
            c.target(id,'chat:history',c.chat.history(binding,id));
            const state=c.matches.current(c.code,binding.slot);
            if(state)c.target(id,'match:state',state);
            else c.target(id,'match:ended',{reason:'NO_MATCH'});
            return binding;
        });
    }
    detach(binding,id){
        return this.transact(binding.code,c=>{
            const room=c.rooms.rooms.get(c.code);
            const p=room.players.find(p=>p.id===binding.playerId && p.connectionId===id);
            if(p)delete p.leaseUntil;
            c.rooms.detach(c.code,binding.playerId,id);
        });
    }
    renew(binding,id){
        return this.transact(binding.code,c=>{
            const {player}=c.matches.authorize(binding,id);
            player.leaseUntil=c.now+LEASE_MS;
        });
    }
    action(binding,id,type,payload){
        if(!binding)throw new RoomError(401,'NOT_IN_ROOM','No estás vinculado a una sala.');
        return this.transact(binding.code,c=>{
            const s=c.matches;
            switch(type){
                case 'match:start':s.start(binding,id);break;
                case 'match:input':s.input(binding,id,payload.id,payload.direction);break;
                case 'match:pause':
                case 'match:resume':s.controlPause(binding,id,payload.id,payload.revision,type==='match:pause'?'pause':'resume');break;
                case 'match:rematch':s.rematch(binding,id,payload.id);break;
                case 'match:back':s.back(binding,id,payload.id);break;
                case 'chat:send':return c.chat.send(binding,id,payload);
                default:throw new RoomError(400,'INVALID_REQUEST','Mensaje inválido.');
            }
        });
    }
    // A room is stepped only by the instance currently holding its host.
    // 60 Hz simulation; batch two ticks, at most ~30 snapshots/s. Guest input
    // and presence updates are transactional even on a different instance.
    tick(code,hostId,inputs=[]){
        return this.transact(code,c=>{
            const host=c.rooms.rooms.get(c.code).players.find(p=>p.slot===1);
            if(host.connectionId!==hostId)return {owned:false,playing:false};
            for(const item of inputs) {
                try { c.matches.input(item.binding,item.id,item.payload.id,item.payload.direction); }
                catch(e){if(!(e instanceof RoomError))throw e;}
            }
            const match=c.matches.matches.get(c.code);
            if(!match || !['playing','countdown'].includes(match.phase)){
                // Inactive rooms don't rewrite Redis on every poll.
                return {owned:true,playing:false};
            }
            const elapsed=Math.max(0,c.now-c.clock);
            c.accumulator+=Math.min(100,elapsed);c.clock=c.now;
            let steps=0;
            while(c.accumulator>=STEP_MS && steps<6){
                c.accumulator-=STEP_MS;
                if(!match.step(STEP_MS,c.now))break;
                steps++;
            }
            if(steps)c.broadcast(c.code,'match:state',match.snapshot(match.takeEvents()));
            return {owned:true,playing:['playing','countdown'].includes(match.phase)};
        },{attempts:1});
    }
}
module.exports={DistributedRooms,LEASE_MS};
