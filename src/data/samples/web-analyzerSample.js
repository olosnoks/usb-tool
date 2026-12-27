// Made-up response for the Web Analyzer's "Load example". Nothing here was
// fetched: hosts are under example.com / example.net / example.org.

const HTML = `<!doctype html>
<html><head>
<title>Example Shop: parts and accessories</title>
<meta charset="utf-8">
<meta name="generator" content="WordPress 6.4">
<meta name="description" content="Example storefront used by the sample report">
<link rel="stylesheet" href="https://cdn.example.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css">
<link rel="stylesheet" href="/wp-content/themes/shop/style.css">
<script src="https://cdn.example.net/npm/jquery@3.7.1/dist/jquery.min.js"></script>
<script src="https://cdn.example.net/npm/bootstrap@5.3.2/dist/js/bootstrap.min.js" integrity="sha384-EXAMPLE" crossorigin="anonymous"></script>
<script src="https://tags.example.org/gtag/js?id=EXAMPLE"></script>
<script src="/wp-includes/js/cart.js"></script>
</head><body>
<a href="/products">Products</a><a href="/cart">Cart</a><a href="/account">Account</a>
<a href="/about">About</a><a href="/contact">Contact</a><a href="/privacy">Privacy</a>
<a href="http://blog.example.com/news">Blog</a><a href="https://status.example.net/">Status</a>
<img src="/wp-content/uploads/hero.jpg"><img src="http://img.example.org/banner.png"><img src="https://cdn.example.net/logo.svg">
<form action="/account/login" method="post"><input name="log" type="text"><input name="pwd" type="password"><input name="redirect_to" type="hidden"></form>
<form action="/search"><input name="s" type="search"></form>
</body></html>`;

export const WEB_SAMPLE = {
  target: 'http://shop.example.com/',
  finalUrl: 'https://shop.example.com/',
  status: 200,
  statusText: 'OK',
  timeMs: 184,
  redirects: [
    { status: 301, url: 'http://shop.example.com/' },
    { status: 302, url: 'https://shop.example.com/home' },
    { status: 200, url: 'https://shop.example.com/' },
  ],
  headers: [
    ['content-type', 'text/html; charset=UTF-8'],
    ['server', 'nginx/1.24.0'],
    ['x-powered-by', 'PHP/8.1.2'],
    ['strict-transport-security', 'max-age=86400'],
    ['content-security-policy', "default-src 'self' https://cdn.example.net; script-src 'self' 'unsafe-inline' https://cdn.example.net https://tags.example.org"],
    ['x-frame-options', 'SAMEORIGIN'],
    ['x-content-type-options', 'nosniff'],
    ['referrer-policy', 'no-referrer-when-downgrade'],
    ['cache-control', 'no-cache, must-revalidate'],
    ['via', '1.1 varnish'],
    ['date', 'Thu, 01 Jan 2026 12:00:00 GMT'],
  ],
  setCookies: [
    'PHPSESSID=example0000; Path=/',
    'cart_id=example1111; Path=/; Secure; SameSite=Lax; Max-Age=604800',
    'prefs=compact; Domain=example.com; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=31536000',
  ],
  html: HTML,
  // What the example's Path probe and Crawler tabs show.
  paths: {
    server: 'nginx/1.24.0',
    probed: 16,
    results: [
      { path: '/.well-known/security.txt', status: 200 },
      { path: '/admin', status: 301, final: 'https://shop.example.com/admin/' },
      { path: '/api', status: 401 },
      { path: '/robots.txt', status: 200 },
      { path: '/server-status', status: 403 },
      { path: '/wp-login.php', status: 200 },
    ],
  },
  crawl: [
    { url: 'https://shop.example.com/', depth: 0, status: 200, links: 6 },
    { url: 'https://shop.example.com/products', depth: 1, status: 200, links: 12 },
    { url: 'https://shop.example.com/cart', depth: 1, status: 200, links: 3 },
    { url: 'https://shop.example.com/account', depth: 1, status: 302, links: 0 },
    { url: 'https://shop.example.com/about', depth: 1, status: 200, links: 2 },
    { url: 'https://shop.example.com/contact', depth: 1, status: 200, links: 1 },
    { url: 'https://shop.example.com/privacy', depth: 1, status: 404, links: 0 },
    { url: 'https://shop.example.com/products/widget-a', depth: 2, status: 200, links: 4 },
    { url: 'https://shop.example.com/products/widget-b', depth: 2, status: 500, links: 0 },
  ],
};
