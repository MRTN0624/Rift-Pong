const { createRiftServer }=require('../server.js');
const { RedisSharedStore }=require('./SharedStore.js');
const { DistributedRooms }=require('./DistributedRooms.js');

// Both original request URLs and the function destination are supported.
// Rewrites are an internal transport mechanism, never a source of identity.
function normalizeVercelURL(req) {
    if(typeof req.url!=='string')return;
    if(req.url==='/rift-ws?__route=ws'){req.url='/rift-ws';return;}
    if(!req.url.startsWith('/api/rift?'))return;
    const url=new URL(req.url,'http://localhost');
    if(url.pathname!=='/api/rift')return;
    const q=url.searchParams;
    if(q.getAll('__route').length!==1)return;
    const route=q.get('__route'),code=q.get('__code');
    const exactKeys=(...keys)=>q.size===keys.length&&keys.every(k=>q.getAll(k).length===1);
    if(exactKeys('__route')){
        if(route==='health')req.url='/api/health';
        else if(route==='rooms')req.url='/api/rooms';
        else if(route==='ws')req.url='/rift-ws';
    }else if(exactKeys('__route','__code')&&/^[a-zA-Z0-9]{6}$/.test(code)){
        const base='/api/rooms/'+code;
        if(route==='room')req.url=base;
        else if(route==='join')req.url=base+'/join';
        else if(route==='leave')req.url=base+'/session';
    }
}
function allowedOrigins(env) {
    if(env.RIFT_ALLOWED_ORIGINS)return env.RIFT_ALLOWED_ORIGINS.split(',').map(s=>s.trim()).filter(Boolean);
    return [...new Set([env.VERCEL_PROJECT_PRODUCTION_URL,env.VERCEL_URL].filter(Boolean).map(host=>'https://'+host))];
}
function createVercelServer({env=process.env,store,roomOptions={},socketOptions={},securityOptions={}}={}){
    const sharedStore=store||new RedisSharedStore({url:env.KV_URL||env.REDIS_URL,prefix:'rift-pong:v1:{rooms}'});
    const maxRooms=Number(env.RIFT_MAX_ROOMS||10);
    const roomService=new DistributedRooms(sharedStore,{maxRooms,...roomOptions});
    return createRiftServer({
        roomService,sharedStore,healthCheck:()=>sharedStore.health(),normalizeURL:normalizeVercelURL,
        socketOptions,securityOptions:{production:true,allowedOrigins:allowedOrigins(env),...securityOptions}
    });
}
module.exports={createVercelServer,normalizeVercelURL,allowedOrigins};
