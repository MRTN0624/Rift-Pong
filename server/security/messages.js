// La forma exacta del mensaje se verifica ANTES de consultar una sala.
const schemas = Object.freeze({
    'ping': [],
    'room:attach': ['code','token'],
    'match:start': [],
    'match:input': ['id','direction'],
    'match:pause': ['id','revision'],
    'match:resume': ['id','revision'],
    'match:rematch': ['id'],
    'match:back': ['id'],
    'chat:send': ['text','requestId']
});
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value, fields) => plain(value) && Object.keys(value).length === fields.length &&
    fields.every(key => Object.hasOwn(value,key));
function parseMessage(raw,binary) {
    if(binary) return null;
    let message;
    try { message=JSON.parse(raw.toString()); } catch { return null; }
    if(!exact(message,['type','payload']) || typeof message.type!=='string' || !Object.hasOwn(schemas,message.type)) return null;
    return message;
}
const validPayload=message=>exact(message.payload,schemas[message.type]);
module.exports={parseMessage,validPayload};
