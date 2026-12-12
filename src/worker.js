/**
 * حساب‌یار ساده | Entry-point برای Cloudflare Workers (همراه Static Assets)
 */

import { onRequest } from './api.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return onRequest({
        request,
        env,
        ctx,
        params: {},
        data: {},
        waitUntil: (promise) => ctx.waitUntil(promise),
        next: async () => new Response('Not found', { status: 404 }),
      });
    }

    return env.ASSETS.fetch(request);
  },
};
