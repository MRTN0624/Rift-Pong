// Vercel Node.js WebSocket/HTTP entry point. Vercel manages listening and TLS.
// Local development continues to use npm run server.
import vercelServer from '../server/distributed/VercelServer.js';
const { server } = vercelServer.createVercelServer();
export default server;
