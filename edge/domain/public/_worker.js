// Cloudflare Pages supports an external DNS CNAME. The existing Worker owns
// the entire site and API; the host is never derived from a visitor's input.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const response = await env.PORTAL.fetch(request);
    if (!response.ok || !['/', '/index.html', '/review.html'].includes(url.pathname)) return response;
    const canonical = 'https://sealedgrant.dolepee.com' + (url.pathname === '/index.html' ? '/' : url.pathname);
    const result = new Response(response.body, response);
    result.headers.set('Link', '<' + canonical + '>; rel="canonical"');
    return result;
  }
};
