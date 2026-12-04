import { makeHandler } from '../server/relay.mjs';
import { UpstashStore } from '../server/state.mjs';

export function hostedHandler(env, fetchImpl = fetch) {
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  let store = null;
  if (url && token) {
    try {
      const endpoint = new URL(url);
      if (endpoint.protocol === 'https:' && !endpoint.username && !endpoint.password &&
          endpoint.pathname === '/' && !endpoint.search && !endpoint.hash) {
        store = new UpstashStore(endpoint.href, token, fetchImpl);
      }
    } catch { /* Missing/invalid configuration means single-device mode. */ }
  }
  return makeHandler({ store, hosted: true, groqKey: env.GROQ_API_KEY?.trim(), fetchImpl });
}

export default hostedHandler(process.env);
