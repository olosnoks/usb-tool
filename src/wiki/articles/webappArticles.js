/**
 * Web App & API Testing Wiki Articles
 * Covering the browser-based web/security toolkit: HTTP/HTTPS Repeater, API Client,
 * Web Scanner, Web Path Prober, Basic-Auth Tester, Port Scanner, DNS Enumerator,
 * Certificate Inspector, Pwned Passwords, Hash Cracker, WPA PMKID Cracker, PCAP Viewer.
 *
 * Honest, browser-accurate: these run entirely client-side. Cross-origin requests
 * are limited by CORS, so each network tool offers a configurable proxy.
 */

const CORS_NOTE = `
> **Browser reality:** these tools run in the page with no backend. The browser's same-origin policy (CORS) means a page can only *read* a cross-origin response when the target sends permissive CORS headers. Each network tool has a **proxy bar**: leave it empty for direct requests (CORS-permissive targets only), or point it at a local proxy you run (mitmproxy, Burp, ZAP, or a small CORS relay) to reach any host. A proxy URL may use a \`{url}\` placeholder or be a prefix the target URL is appended to.
`;

export const WEBAPP_ARTICLES = [
  {
    id: 'web-request-toolkit',
    toolId: 'burp-proxy',
    category: 'webapp',
    title: 'HTTP Workbench — send, inspect, compare and save requests',
    summary: 'An API client and request workbench: query parameters, headers, body and auth; Pretty, Raw, Headers, Hex and Preview response views; a saved collection, HAR history, curl import, Intruder, side-by-side Comparer and Decoder.',
    tags: ['HTTP', 'HTTPS', 'Repeater', 'Intruder', 'Decoder', 'Comparer', 'Burp', 'Postman', 'Insomnia', 'Fuzzing', 'HAR', 'curl', 'Collection'],
    readTime: '8 min read',
    content: `
# HTTP Workbench

The **HTTP Workbench** does the job of a desktop API client or request repeater (the Postman, Insomnia or Burp Repeater kind of program) inside the browser. The toolbar switches between **Repeater**, **Intruder**, **Comparer**, **Decoder** and **API client** (see the API Client article). Each keeps its state while you switch.

![The Repeater when first opened](/wiki/shots/http-workbench-start.png)

### What you need
- A current browser. No hardware.
- To read responses from a server that does not send CORS headers, a proxy (see **Use a proxy** below).
- Permission to test the systems you send requests to.
${CORS_NOTE}
---

## Send a request
1. Choose the method and type the URL. A URL without a scheme gets \`https://\`. The **Params** tab lists the query string as rows; editing a row rewrites the URL, and the empty last row adds a parameter.

![A URL and its query parameters](/wiki/shots/http-workbench-request.png)

2. Fill **Headers** (one \`Key: Value\` per line), **Body** and **Auth** (Bearer, Basic or API key) as needed, then press **Send** (or Enter in the URL box). **Cancel** appears while the request is in flight; **Timeout** is in seconds (default 30, \`0\` disables it).
3. Read the response: status, time, size in bytes, then the **Pretty** view. The status lamp at the top shows the same result. The picture shows the built-in example, not a live server.

![An example response with the collection and history](/wiki/shots/http-workbench-response.png)

## Read a response
1. **Headers** lists the response headers the browser is allowed to see.

![Response headers](/wiki/shots/http-workbench-headers.png)

2. **Hex** shows offset, bytes and ASCII. A binary response (by content type, NUL bytes or invalid UTF-8) disables Pretty and Raw. **Save response** downloads the bytes.

![The hex view](/wiki/shots/http-workbench-hex.png)

3. **Raw** is the text as received. **Preview** renders HTML in a sandboxed frame with scripts disabled, and shows images. The search box highlights matches.

## Import a curl command or a raw request
1. Press **Import request (curl / raw HTTP)**, paste the text and press **Parse as curl** or **Parse as raw HTTP**. The curl parser reads \`-X\`, \`-H\`, \`-d\`, \`--data*\`, \`--json\`, \`-G\`, \`-I\`, \`-b\`, \`-u\`, \`-A\`, \`-e\`, \`--url\` and \`$'…'\` quoting. Multipart \`-F\` is refused.

![Importing a curl command](/wiki/shots/http-workbench-import.png)

2. To go the other way, press **Copy as** and pick curl, fetch, PowerShell or Python requests. The curl output single-quotes every value and uses \`--data-raw\`, so shell characters stay inert. The copy includes your Auth settings, so treat it as a secret.

![The Copy as menu](/wiki/shots/http-workbench-copy.png)

## Keep requests: collection and history
1. Type a name in **name this request** and press **Save**. Click an entry to load it; the bin removes it. Saving under the same name replaces it.
2. Every request that gets a response is added to **History** (up to 100). Click one to load it again. **Export HAR** and **Import HAR** move history to and from other tools; **Clear** empties it.

The collection and history stay in this browser. Passwords, tokens and keys from the Auth tab are not saved. Values of \`Authorization\`, \`Proxy-Authorization\`, \`Cookie\`, \`X-API-Key\`, \`X-Auth-Token\`, \`X-CSRF-Token\` and your API-key header are saved as \`[redacted]\`. **URLs and bodies are saved as typed**, so keep secrets out of them. HAR exports redact the same request headers but can contain response headers and bodies: review a HAR before sharing it.

## Run an Intruder attack
1. Open **Intruder** and mark positions with \`{{value}}\` in the URL, headers or body; the text inside the braces is the default. It shares the request with the Repeater.
2. Pick **Sniper**, **Battering ram**, **Pitchfork** or **Cluster bomb**, give one payload per line (or load a list with the wordlist picker), and optionally a **grep-match** string.
3. Press **Start attack**. Up to five requests run at once; **Cancel** stops the run. Click a column name to sort, filter by payload, send a row to the Comparer with **→cmp**, or **Export CSV**.

![Intruder results from the example](/wiki/shots/http-workbench-intruder.png)

Attack only systems you own or are authorised to test.

## Compare two responses
1. Press **→ Comparer A** on one response and **→ Comparer B** on another, or paste text into both boxes.
2. Press **Compare**. Removed lines are marked on the left, added lines on the right. **Swap** exchanges the sides.

![The side-by-side comparer](/wiki/shots/http-workbench-comparer.png)

## Decode or encode a value
1. Open **Decoder** and paste the value into **Input**.
2. Press **Smart decode**, or a specific codec (Base64, URL, Hex, HTML), **JWT decode** (the signature is not verified) or a hash (MD5, SHA-1, SHA-256). **↑ output → input** chains steps. Nothing leaves the page.

![A decoded example token](/wiki/shots/http-workbench-decoder.png)

## Use a proxy
1. Press **Proxy: direct** in the toolbar.
2. Press **Use localhost** for the bundled proxy (\`node backend/cors-proxy/server.cjs\`, or the Docker control), or type your own URL and **Save**. The button then reads **Proxy: on**. A proxy sees everything you send, including credentials.

![The proxy bar](/wiki/shots/http-workbench-proxy.png)

## Explore without sending anything
Press **Load example** to fill every tab with made-up data for \`example.com\`. The lamp reads SAMPLE, Send and Start attack are disabled, and nothing is saved. **Exit example** brings your own work back.

## Panels and controls
| Panel | What it does |
| --- | --- |
| Collection / History | Saved requests; recent requests with status and size; HAR export and import |
| Request line | Method, URL, Send, Cancel |
| Params, Headers, Body, Auth | The parts of the request |
| Response | Status, time, size; Pretty, Raw, Headers, Hex, Preview; Save response |
| Status lamp | Idle, Sending, the status code, Failed, Cancelled, Timed out or SAMPLE |

On a narrow window the panels stack, with the collection below the response.

![The workbench in a narrow window](/wiki/shots/http-workbench-narrow.png)

## Limits
- This is not an intercepting proxy: it cannot capture your browser's traffic.
- The browser sets or drops some headers itself (\`Host\`, \`Cookie\`, \`Origin\`, \`Referer\`, \`Content-Length\`, \`Sec-*\` and others). The tool lists the ones you typed that will not be sent. \`Set-Cookie\` is never readable.
- Redirects are followed automatically; the intermediate responses are not shown.
- Time is measured in the page and includes reading the body. Size is after decompression.
- On screen, bodies are cut at 200,000 characters and hex at 8,192 bytes. Save response writes everything.
- HTML Preview may still load images or styles that the page links to.

## Troubleshooting
- **"Request failed. In a browser this is usually CORS…"** — the server refused cross-origin reading or is unreachable. Use a proxy.
- **Timed out** — raise **Timeout**, or check the host.
- **401 after loading from history** — the saved credential is \`[redacted]\`, or the Auth secret was not saved. Enter it again.
- **HTTP URL fails from an HTTPS page** — mixed content is blocked; use a proxy or HTTPS.
`,
  },
  {
    id: 'api-client-openapi',
    toolId: 'api-client',
    category: 'webapp',
    title: 'API Client — OpenAPI/Swagger explorer with schema fuzzing',
    summary: 'Import an OpenAPI 3 / Swagger 2 spec, browse endpoints with generated forms, send requests with variables and auth, cancel with a timeout, and run schema-based negative tests against your own API.',
    tags: ['API', 'OpenAPI', 'Swagger', 'REST', 'Fuzzing', 'Postman', 'Hoppscotch', 'Schema'],
    readTime: '5 min read',
    content: `
# API Client (OpenAPI)

The **API client** mode of the HTTP Workbench builds requests from an API description, as Swagger UI or an imported Postman collection would.

### What you need
An **OpenAPI 3** or **Swagger 2** spec (JSON, or a common subset of YAML) and permission to call the API.
${CORS_NOTE}
---

## Load a spec
1. Open **API client**. Paste the spec, or enter its URL and press **Fetch**.

![Pasting a spec](/wiki/shots/http-workbench-spec.png)

2. Press **Load spec**. Endpoints appear on the left, with a filter box. **load another spec** goes back.
3. Check the **Base URL**. It comes from \`servers\` (OpenAPI 3) or \`schemes\`, \`host\` and \`basePath\` (Swagger 2). A relative server URL is resolved against the spec URL; if it is still relative, **Send** and **Fuzz endpoint** stay disabled until you enter the full origin, so a request never goes to this app by mistake.

## Send a request
1. Pick an endpoint. Fill **Params**, **Body** (prefilled from the schema), **Auth** and **Variables** (\`NAME=value\` lines, used as \`{{NAME}}\`). The request line shows the URL that will be called and **Headers** shows the headers.
2. Press **Send**. The response has the same Pretty, Raw, Headers, Hex and Preview views as the Repeater. **Copy as** copies the request in four formats. The picture shows the built-in example (**Load example**), not a live API.

![An example operation and response](/wiki/shots/http-workbench-api.png)

## Run schema fuzzing
1. Select an operation and press **Fuzz endpoint**. A confirmation shows how many requests will be sent and where.
2. Results list each case with status and length. 5xx responses and errors are highlighted, because a well-behaved API answers bad input with a 4xx. **Export CSV** saves the table; **Cancel** stops the run. The **Response** and **Fuzz results** tabs switch between the last response and the table.

![Fuzz results from the example](/wiki/shots/http-workbench-fuzz.png)

The cases omit required parameters, send wrong types and injection-style strings, and send malformed or empty JSON bodies. Fuzz only APIs you own or are authorised to test.

## Limits and troubleshooting
- YAML support is a subset: give complex specs as JSON.
- OAuth2 sign-in flows are not supported; supply a token through Bearer or a variable.
- Specs, variables and responses in this mode are not saved.
- **Could not fetch the spec: HTTP 404** — check the URL. A CORS failure needs a proxy.
`,
  },
  {
    id: 'web-security-scanner',
    toolId: 'web-analyzer',
    category: 'webapp',
    title: 'Web Analyzer: site audit report for headers, cookies, resources and technology',
    summary: 'One fetch of a URL, or pasted response headers, gives an A to F security-header grade with a fix for each header, cookie flags, third-party files, technologies and the redirect chain, with Markdown and JSON export and comparison with an earlier run.',
    tags: ['Web Analyzer', 'Security headers', 'CSP', 'HSTS', 'Cookies', 'CORS', 'CWE', 'Passive scan', 'OWASP', 'Redirects', 'Third-party', 'Crawler'],
    readTime: '9 min read',
    content: `
# Web Analyzer

A site audit report, in the spirit of an online security-headers grader or a Lighthouse-style best-practices report. You give it a URL, it fetches the page **once**, and it grades what came back. Only analyze sites you own or are authorised to assess.

### What you need
- A current browser. No hardware.
- For most sites, the bundled local proxy (\`node backend/cors-proxy/server.cjs\`, or the Docker control). Browsers hide most headers of other sites.
- Without a proxy, pasted headers work for any site.
${CORS_NOTE}
---

## Analyze a page

1. Open the tool. The lamp reads **No report**.

![The empty Web Analyzer](/wiki/shots/web-analyzer-start.png)

2. To route through a proxy, press **Direct** in the toolbar, press **Use localhost** (or type your own proxy URL and **Save**). The button then reads **Proxy on**.

![The proxy bar](/wiki/shots/web-analyzer-proxy.png)

3. Type the URL. A URL without a scheme gets \`https://\`.

![A URL ready to analyze](/wiki/shots/web-analyzer-url.png)

4. Press **Analyze** (or Enter). The masthead shows the grade, score, status, server, TLS, redirects, size and time, and how many headers passed, warned, failed or are missing. The pictures here show the built-in example, not a live site.

![The report masthead for the example](/wiki/shots/web-analyzer-report.png)

## Read the report

1. **Security headers** lists 11 checks. Each row has PASS, WARN, FAIL, MISSING or HIDDEN, the value received, the reason, and a fix line to copy.

![Security headers with reasons and fixes](/wiki/shots/web-analyzer-headers.png)

2. **Findings** lists passive problems with severity and CWE number: cleartext transport, version banners, permissive CORS, cookie flags.

![Passive findings](/wiki/shots/web-analyzer-findings.png)

3. **Cookies** shows Secure, HttpOnly, SameSite, scope and lifetime, then what to change. Cookie values are not shown or exported.

![Cookie flags and fixes](/wiki/shots/web-analyzer-cookies.png)

4. **Links & resources** lists every link, script, stylesheet and image. Filter by type, **Third-party** or **Problems** (no integrity hash, mixed content), or search by URL. Below are the third-party hosts and the forms.

![Links and resources table](/wiki/shots/web-analyzer-resources.png)

5. **Technologies** names what matched, with the evidence.

![Detected technologies](/wiki/shots/web-analyzer-tech.png)

6. **Redirects** shows each hop and flags an upgrade, a downgrade to HTTP or a change of host. Hop statuses need the bundled proxy.

![Redirect chain](/wiki/shots/web-analyzer-redirects.png)

7. **Raw response** lists the response headers and meta tags.

![Response headers and meta tags](/wiki/shots/web-analyzer-raw.png)

## Grade headers without any request

1. On your own machine run \`curl -sIL https://your-site.example\`, or copy the response headers from the browser developer tools.
2. Press **Paste headers** and paste. Several blocks become a redirect chain. If a page body follows the headers (\`curl -i\`), it is analyzed too. The URL in the bar, if any, is used as the address.

![Pasting response headers](/wiki/shots/web-analyzer-paste.png)

3. Press **Grade pasted headers**. With no body, the Subresource Integrity and mixed content rows read HIDDEN and are left out of the score.

![A report built from pasted headers](/wiki/shots/web-analyzer-pasted-report.png)

## Compare with an earlier run

1. Before changing the site, analyze it and press **Export (.json)**.
2. After the change, analyze again and open the **Changes** tab.

![The Changes tab before a file is opened](/wiki/shots/web-analyzer-compare-open.png)

3. Press **Open earlier report (.json)**. It lists headers whose status or value changed, and cookies, technologies and third-party hosts added or removed.

![What changed since the earlier export](/wiki/shots/web-analyzer-compare.png)

## Export the report

1. Press **Export (.md)** for a readable report, or **Export (.json)** for data. Path probe and crawler results are included if you ran them.

![Export buttons in the toolbar](/wiki/shots/web-analyzer-export.png)

## Crawl or probe paths

These two tabs send many requests and start only when you press their button.

1. **Crawler** follows same-origin links from the URL in the bar, up to the depth and page limits, and can save \`sitemap.txt\`.

![Crawler results](/wiki/shots/web-analyzer-crawler.png)

2. **Path probe** asks for a list of paths. See the Web Path Prober article.

![Path probe results](/wiki/shots/web-analyzer-paths.png)

## Explore without sending anything

**Load example** fills the report, crawler and path probe with made-up data for \`shop.example.com\`. The lamp reads SAMPLE, a banner says so, exports are marked as sample data, and Scan and Crawl are disabled. In a narrow window the toolbar wraps and the masthead stacks.

![The report in a narrow window](/wiki/shots/web-analyzer-narrow.png)

## Panels and controls

| Control | What it does |
| --- | --- |
| URL bar, Analyze | One request for the page |
| Paste headers | Grade headers you already have |
| Load example | Made-up report, nothing sent |
| Direct / Proxy on | Opens the proxy settings |
| Export (.md) / (.json) | Save the report |
| Status lamp | No report, Fetching, Report ready, Pasted report, Probing, Crawling, Failed or SAMPLE |

## How the grade works
A score out of 100 from weighted checks, then a letter: A from 90, B from 80, C from 65, D from 50, F below. A broken CSP or HSTS value, or active mixed content, caps the grade at C. A grade of **?** means headers were hidden from the browser, so no honest letter is possible.

## Limits
- A direct fetch of another site shows only a few headers. The report marks the rest HIDDEN.
- A browser cannot inspect TLS versions, ciphers or certificates. The bundled proxy does **not** check the certificate. Use the Certificate Inspector for that.
- \`Set-Cookie\` and hop statuses are visible only through the bundled proxy or in pasted headers.
- The HTML is read as delivered. Content added by scripts is not seen.
- Technology matching is a heuristic.

## Troubleshooting
- **Grade is ?** Use the bundled proxy, or paste the headers.
- **"Request failed..."** The server refused cross-origin reading or is unreachable. Use a proxy.
- **Content-Security-Policy is HIDDEN through a proxy** The proxy is an older copy of the bundled one, or another product. Download the current compose file or run the current \`server.cjs\`.
- **"Line 3: expected..."** Fix that line of the pasted text.
`,
  },
  {
    id: 'web-path-prober',
    toolId: 'nikto-scanner',
    category: 'webapp',
    title: 'Web Path Prober — content discovery with SecLists',
    summary: 'Probe many URL paths from a SecLists wordlist and flag interesting responses (2xx/3xx, 401/403), with concurrency, progress and a stop button.',
    tags: ['Content discovery', 'Nikto', 'SecLists', 'Wordlist', 'Fuzzing', 'Paths'],
    readTime: '4 min read',
    content: `
# Web Path Prober

Content discovery: request a list of paths against a target and flag the interesting ones.
${CORS_NOTE}
---

### Wordlists (SecLists)
Load a path list with the **wordlist picker**: curated SecLists entries (common, quickhits, API endpoints, RAFT, big), a custom URL, or an uploaded file. SecLists are fetched from the **jsDelivr CDN**, which is CORS-enabled, so loading works directly from the browser. With no list loaded, a small built-in list of common sensitive paths is used.

### Scanning
1. Open the **Path probe** tab of the Web Analyzer and enter the target base URL in the bar.
2. Check the request count shown beside **Scan**, then press it. It sends one HEAD for the server name and one GET per path, 12 at a time. **Stop** ends the run.
3. Read the table. Only **interesting** responses are listed: 2xx, 3xx, or auth-gated 401/403. Through the bundled proxy a redirect shows its own status and where it led. The line above the table counts probed, interesting and blocked paths.

![Path probe results (example data)](/wiki/shots/web-analyzer-paths.png)

### Limits
Without a proxy, cross-origin responses are usually unreadable (counted as "blocked"); configure a proxy for real status codes. Very large lists are capped per run to keep the browser responsive.
`,
  },
  {
    id: 'basic-auth-tester',
    toolId: 'hydra-bruteforce',
    category: 'webapp',
    title: 'HTTP Basic Auth Tester',
    summary: 'Try username/password lists against an HTTP Basic-auth endpoint and report the first success. Load credential lists from SecLists.',
    tags: ['Hydra', 'Brute force', 'Basic auth', 'Credentials', 'SecLists'],
    readTime: '3 min read',
    content: `
# HTTP Basic Auth Tester

Try combinations of usernames and passwords against an HTTP **Basic** authentication endpoint.
${CORS_NOTE}
---

### Usage
Enter the target URL, then load **usernames** and **passwords** — paste them, or pull SecLists username/password lists with the wordlist pickers. **Start** tries each pair with an \`Authorization: Basic …\` header and stops at the first HTTP 2xx. A counter shows progress and the run can be stopped.

### Limits
Only HTTP Basic auth is covered (not form logins, tokens or other schemes). Direct from the browser this works only against CORS-permissive targets; use a proxy for others. A browser cannot tell a CORS rejection from a connection failure, so failures are reported honestly as "request failed."
`,
  },
  {
    id: 'port-scanner',
    toolId: 'nmap-scanner',
    category: 'webapp',
    title: 'Port Scanner: check ports, keep and compare results',
    summary: 'Scan one host from the browser by connect timing (responded, failed fast, no answer), or with a local nmap backend; save, compare, import and export results.',
    tags: ['Nmap', 'Port scan', 'TCP', 'Compare', 'Export', 'gnmap'],
    readTime: '5 min read',
    content: `
# Port Scanner

A port-scan front end for **one host at a time**: pick ports, press **Scan**, read the table, keep the result, compare it with a later one. It stands in for the results side of a desktop nmap front end. It is not a replacement for nmap: a browser cannot open raw TCP connections.

> **Only scan hosts you own or are authorised to test.** The notice stays at the bottom of the tool.

---

## What you need

- A browser. Nothing else for the default method.
- Optional: Docker, to run the bundled **nmap** backend for real TCP states and service versions.

## What the states mean

The default method sends one HTTP(S) request per port and times how it ends. It therefore never says *open* or *closed*.

| State | What happened | What it can mean |
|---|---|---|
| responded | the request completed | very likely open; a proxy or firewall that answers for the host also looks like this |
| failed fast | the request failed quickly | often closed, but also a TLS certificate error, a non-HTTP service, mixed-content blocking or a DNS failure |
| no answer | nothing before the time limit, or a slow failure | open but not speaking HTTP, filtered, or host down |
| not probed | the browser refuses that port (21, 22, 25, 110 and others) | nothing is known |

With the nmap backend or an imported nmap file, the table shows nmap's own words (open, closed, filtered) and versions.

## Scan a host

1. Open the tool. The status lamp reads **No scan**.

![The empty Port Scanner](/wiki/shots/nmap-scanner-start.png)

2. Type one host name or address in **Target**. Toggle **port presets** (they combine) and add **custom ports** such as \`8000-8010,9443\`. The port count updates as you go. Address blocks, ranges and lists are refused.

![Target, presets and custom ports filled in](/wiki/shots/nmap-scanner-target.png)

3. Press **Scan** (or Enter). The progress strip counts results as they arrive. **Stop** cancels the requests in flight and starts no more; ports not yet finished are left out.

![A scan in progress](/wiki/shots/nmap-scanner-running.png)

4. Read the table. Use the state buttons and the filter box to narrow it. A note appears above the table when the results are probably misleading, for example when every probe failed fast.

![A finished scan](/wiki/shots/nmap-scanner-results.png)

**Timing** sets the per-port time limit and concurrency; **Scheme** forces http or https (auto uses https for 443, 8443 and 9443). The presets marked with a warning sign are large and slow.

## Try it without scanning anything

1. Press **Load example result**. The lamp reads **SAMPLE** and a banner marks the data as made up (host 192.0.2.10, a documentation address).

![The example result](/wiki/shots/nmap-scanner-example.png)

2. Click a row to read what its state can and cannot tell you.

![The meaning of one port's state](/wiki/shots/nmap-scanner-meaning.png)

## Report and export

1. Open **Text report** for a plain summary with the method, settings, status and every port.

![The text report](/wiki/shots/nmap-scanner-report.png)

2. Use **CSV**, **JSON**, **Markdown** or **Text** beside the tabs. Every export names the method. CSV cells that a spreadsheet would treat as formulas are neutralised.

## Compare two scans

1. Scan the same host twice, or load the example. In **Saved scans**, select one scan, then press the arrows on another. The **Compare** tab lists the ports that differ; tick **show unchanged** to see all. The older scan is always A.

![Comparing two scans](/wiki/shots/nmap-scanner-compare.png)

The last 20 scans are kept in this browser's local storage, including host names. Delete them one by one or all at once with the bin buttons.

## Open a saved scan or an nmap file

1. Press **Import** and choose a JSON export from this tool, or a greppable nmap file made with \`nmap -sV -oG scan.gnmap host\`. XML is not supported. Only TCP ports are read, and each host in the file becomes one saved scan.

![An imported nmap file](/wiki/shots/nmap-scanner-import.png)

## Use real nmap

1. Open **Method & setup** and expand **Docker backend · Nmap**. Start the container as shown there, save its URL and check its health.

![Method and setup](/wiki/shots/nmap-scanner-setup.png)

2. Choose **nmap backend (-sV)** under **Method**. The same ports are sent to nmap. Results arrive together at the end (nmap has a two-minute limit, and the container runs one scan at a time). **Stop** ends the request and the container kills nmap. nmap lists unusual ports and groups the rest, so the table can be shorter than the request. A container built before this version must be rebuilt for Stop to kill nmap.

## Narrow windows

The panes stack and the port presets scroll sideways.

![The tool in a narrow window](/wiki/shots/nmap-scanner-narrow.png)

## Controls

- **Target, Scan / Stop, Load example result, Import**: top bar.
- **Ports, Method, Timing, Concurrency, Scheme**: scan settings.
- **Hosts** and **Saved scans**: left pane.
- **Ports, Text report, Compare, Method & setup**: right pane tabs, with the export buttons.

## Limits

- One host per scan. No host discovery, UDP, SYN scan, OS or service fingerprinting from the browser.
- From an HTTPS page, plain-HTTP probes can be blocked by the browser (mixed content). Chrome may also block or ask permission for requests to localhost and private addresses.
- "Usual service" is only the conventional name for the port number.
- The optional WebAssembly engine (\`/wasm/portscanner.wasm\`) is used when a build provides one; none ships today, and it cannot be stopped mid-run.

## Troubleshooting

- **Everything failed fast:** check the spelling, try the **https** or **http** scheme, or run the nmap backend.
- **A proxy is set:** the shared CORS proxy answers every request itself, so probes never go through it. Tick **probe directly, not through the proxy**, or clear the proxy.
- **Could not reach the nmap backend:** start the container and check the URL under **Method & setup**.
- **Import failed:** the message names the line or the reason; re-save with \`-oG\`.
`,
  },
  {
    id: 'dns-enumerator',
    toolId: 'dns-toolkit',
    category: 'webapp',
    title: 'DNS Toolkit: lookups, mail posture, DNSSEC, reverse DNS and subdomains',
    summary: 'A dig-style console with SPF, DKIM, DMARC, MTA-STS, TLS-RPT, BIMI and DNSBL verdicts, DNSSEC/CAA/NS summary, reverse lookup, resolver comparison and exports, over DNS-over-HTTPS.',
    tags: ['DNS', 'DoH', 'dig', 'SPF', 'DMARC', 'DKIM', 'MTA-STS', 'DNSSEC', 'CAA', 'PTR', 'DNSBL', 'Subdomains', 'SecLists'],
    readTime: '6 min read',
    content: `
# DNS Toolkit

A DNS lookup console and mail-posture checker in one window. It stands in for **dig** plus an online SPF/DKIM/DMARC checker: one **Resolve** gets the records and says whether the mail and zone policies pass.

![The empty DNS Toolkit](/wiki/shots/dns-toolkit-start.png)

## What you need
- A browser with network access to a DNS-over-HTTPS resolver: dns.google, cloudflare-dns.com or dns.quad9.net. No hardware or drivers.
- Optional: the bundled local proxy, for networks that block those resolvers and to read the MTA-STS policy file.
- Permission. Look up domains you own or are authorised to assess.

## Resolve a name

1. Type the domain (a pasted URL is trimmed to its host name). Pick record **types**, a **Resolver** and the checks to run: **Mail checks**, **DNSSEC**, **Compare resolvers**. Fewer chips means fewer queries. Mail checks always read TXT and MX.

![Query bar with chips and resolver](/wiki/shots/dns-toolkit-query.png)

2. Press **Resolve**. Records are grouped by type with name, TTL, class, type and data (narrow windows hide the class column). The rail on the right gives each check a **PASS**, **WARN**, **FAIL**, **INFO** or **N/A** lamp. Press a row there to open its explanation. No network, or just exploring? **Load example** fills every view with made-up records for example.com; the lamp reads SAMPLE and no query is sent.

![Records table and verdict rail](/wiki/shots/dns-toolkit-records.png)

3. Copy what you need: the icon on a row or a group header copies dig-style answer lines, **Copy dig** copies every record, and the **dig output** tab shows a transcript with status, flags and query time.

![Dig-style transcript](/wiki/shots/dns-toolkit-dig.png)

## Check a domain's mail posture

1. Enter the DKIM selector if you know it (the s= tag of a message's DKIM-Signature header), or tick **also try common selectors**. Keep **Mail checks** on and press **Resolve**.

![Query bar with common selectors ticked](/wiki/shots/dns-toolkit-query.png)

2. Open **Mail posture**. MX lists hosts and their addresses. SPF shows every term in plain English, the real DNS lookup count against the limit of 10, and the include / redirect tree.

![MX and SPF explained](/wiki/shots/dns-toolkit-mail.png)

3. Scroll on to DKIM (key type and size, revoked or testing keys), DMARC (each tag explained), MTA-STS, TLS-RPT, BIMI and the DNSBL result.

![DKIM and DMARC explained](/wiki/shots/dns-toolkit-mail-dmarc.png)

| Lamp | Typical cause |
|---|---|
| FAIL | No SPF or DMARC; +all; over 10 SPF lookups; more than one DMARC record; RSA key under 1024 bits; a blocklist listing |
| WARN | p=none or pct below 100; no rua; 1024-bit DKIM key; MTA-STS not in enforce mode; no MX |
| N/A | The query failed or was refused, so nothing is claimed either way |

## Check DNSSEC, CAA and name servers

1. Resolve the name with **DNSSEC**, CAA, NS and SOA on.

![Zone verdicts in the rail](/wiki/shots/dns-toolkit-records.png)

2. Open **DNSSEC / CAA / NS**. It shows the DNSSEC verdict with the DS and DNSKEY records, who CAA allows to issue certificates, the name servers and the SOA fields.

![DNSSEC, CAA, NS and SOA](/wiki/shots/dns-toolkit-zone.png)

## Compare resolvers

1. Resolve with **Compare resolvers** on.

![Query bar with Compare resolvers on](/wiki/shots/dns-toolkit-query.png)

2. Open **Resolvers**. The A and NS answers of the three resolvers sit side by side; different answers are labelled SET A, SET B. Geo-DNS and load balancing often cause differences; tampering or a stale cache can too.

![Resolver comparison](/wiki/shots/dns-toolkit-compare.png)

## Reverse lookup

1. Press an A or AAAA value in the records table (or type an address on the **Reverse** tab, or in the main box), then **Look up PTR**.

![PTR answer](/wiki/shots/dns-toolkit-reverse-ptr.png)

2. Press **Confirm forward** to check that the PTR name resolves back to the same address, which many mail receivers require.

![PTR answer, forward-confirmed](/wiki/shots/dns-toolkit-reverse.png)

## Find subdomains

1. On **Subdomains**, type the domain and load a list (SecLists picker, your own file or a URL; up to 20,000 words).

![Subdomain list loaded](/wiki/shots/dns-toolkit-subdomains.png)

2. Press **Brute subdomains**. Each word.domain is resolved over DoH, ten at a time; names that resolve are listed with their addresses. **Stop** cancels, **verbose** keeps the running log, and closing the tool stops it. Only run this against domains you are authorised to test. It is disabled while the example is loaded.

## Use a proxy

1. Press **Proxy**, then **Use localhost** (bundled proxy) or enter your own URL and **Save**. All lookups then go through it.

![Proxy settings](/wiki/shots/dns-toolkit-proxy.png)

## Panels and controls
- **Query bar:** name or IP, resolver, type chips, check chips, DKIM selector.
- **Tabs:** Records, Mail posture, DNSSEC / CAA / NS, Resolvers, Reverse, dig output, Subdomains.
- **Header:** Load example / Exit example, Copy dig, Export .md, Export .json, Proxy. Exports hold records, verdicts and subdomain results; example exports are marked as example data.
- **Footer:** resolver, record and query counts, time, and recent names (kept until the tool is closed; press one to resolve it again).

## Limits
- DNS-over-HTTPS only: no direct queries to an authoritative server, no AXFR zone transfer, no per-name-server SOA comparison, no +trace.
- The dig output is rendered from the resolver's JSON; it is not the dig program.
- DNSSEC relies on the resolver's AD flag; the chain is not validated in the browser.
- The MTA-STS policy file sends no CORS headers, so without a proxy only the TXT record is shown.
- DKIM selectors cannot be listed; "not found" means not at the selectors tried.
- Resolver comparison covers A and NS. Only the first five MX hosts are resolved, and blocklists are checked over IPv4.

## Troubleshooting
- **Every record lookup failed:** the network blocks DoH. Try another resolver or use a proxy.
- **One type shows a lookup error:** the resolver answered SERVFAIL or REFUSED for it; the others are still valid.
- **NXDOMAIN:** the name does not exist. No further checks are sent.
- **DNSBL inconclusive:** blocklists such as Spamhaus refuse queries from public resolvers. It is not a listing.
- **DMARC missing on a subdomain:** receivers fall back to the organisational domain, so look that up too.
`,
  },
  {
    id: 'crtsh-finder',
    toolId: 'crtsh-finder',
    category: 'webapp',
    title: 'crt.sh Subdomain Finder — Certificate Transparency search',
    summary: 'Search public Certificate Transparency logs for a domain: hostnames, certificates, issuers and a monthly issuance chart, with exports and saved-file support. The target is never contacted.',
    tags: ['crt.sh', 'Certificate Transparency', 'CT logs', 'Subdomains', 'Passive recon', 'OSINT', 'Wildcard', 'Issuer', 'CT monitoring'],
    readTime: '5 min read',
    content: `
# crt.sh Subdomain Finder (Certificate Search)

Every publicly trusted TLS certificate is written to public **Certificate Transparency** (CT) logs. This tool searches them through crt.sh and reports the hostnames and certificates logged under a domain: who issued them, when and until when. It stands in for the crt.sh web search and a CT monitor. The domain you search is never contacted.

Use it on domains you own or are authorised to assess.

## What you need

- A modern browser. No hardware or driver.
- A way to reach crt.sh, which sends no CORS headers. The hosted site (and the dev server) relays it at \`/api/crtsh\`, so nothing needs setting up. On a plain static host, set a proxy (see below).
- Or a saved crt.sh JSON file, or just the built-in example.

![The empty tool: domain bar, Load example and Open JSON](/wiki/shots/crtsh-finder-start.png)

## Search a domain

1. Type the base domain. A pasted URL, port, path or leading \`*.\` is stripped; non-ASCII domains are converted to their \`xn--\` form. **exclude expired** asks crt.sh to leave out expired certificates.

![A domain typed into the search bar](/wiki/shots/crtsh-finder-typed.png)

2. Press **Find subdomains** (or Enter). The lamp reads **Querying**, then **Results**. The strip shows certificates, unique names, issuers, expired names and the range of issue dates; below it are the monthly issuance chart and the names table. The screenshot shows the built-in example (**Load example**), which is made up and labelled SAMPLE.

![Summary strip, issuance timeline and names table](/wiki/shots/crtsh-finder-results.png)

## Narrow down the names

1. Type in the filter box to match a hostname, issuer or serial number.

![Names filtered to "staging"](/wiki/shots/crtsh-finder-filter.png)

2. Use the list beside it: not expired, expires within 30 days, expired, first seen in the last 30 or 90 days (what is new), wildcard, or unexpected CA.

![Only expired names](/wiki/shots/crtsh-finder-status.png)

3. Click a bar in the chart to show only certificates issued that month. Click it again, or the chip, to clear.

![One month selected in the timeline](/wiki/shots/crtsh-finder-month.png)

## Read a certificate

1. Open the **Certificates** tab: common name, issuer, validity, number of names (SANs), serial and flags.

![The certificate table](/wiki/shots/crtsh-finder-certificates.png)

2. Click a row (on either tab) for the detail pane: full issuer name, serial, dates, names, other certificates for that host and a link to the record on crt.sh. Example data has no link.

![Certificate detail for one host](/wiki/shots/crtsh-finder-detail.png)

## Spot an unexpected certificate authority

1. Open the **Issuers** tab and tick the authorities you actually use.

![Issuers with three ticked as expected](/wiki/shots/crtsh-finder-issuers.png)

2. Go back to **Names** or **Certificates** and choose **Unexpected CA**. Those months also turn red in the chart. An unexpected issuer is a reason to check, not proof of misuse: a hosting provider or CDN may issue certificates for you.

![The one name issued by an unexpected CA](/wiki/shots/crtsh-finder-unexpected.png)

The ticks last until you search another domain or reload.

## Export

1. Set the filters. Exports contain only what the filters leave.

![Exports sit beside the filters](/wiki/shots/crtsh-finder-certificates.png)

2. **TXT** is one hostname per line. **CSV** is the certificates when that tab is open, otherwise the names. **JSON** holds both. Files from the example start with \`sample-\`. CSV cells that look like spreadsheet formulas are neutralised.

## Open a saved result

1. Save the JSON from \`https://crt.sh/?q=%25.example.com&output=json\` in another tab.
2. Press **Open JSON** and pick the file (up to 30 MB). If the domain bar holds a domain, only names under it are listed; otherwise every name is. Nothing is sent anywhere.

![A saved crt.sh file opened](/wiki/shots/crtsh-finder-open-file.png)

## Use a proxy

1. Press **Proxy** and enter a proxy URL, or **Use localhost** for the bundled one. It is used only when the site relay is not there.

![The proxy setting](/wiki/shots/crtsh-finder-proxy.png)

In a narrow window the less important columns are hidden and flags move under the hostname.

![The tool in a 420 px window](/wiki/shots/crtsh-finder-narrow.png)

## Panels and controls

- **Lamp:** No query, Querying, Results, File loaded, SAMPLE or Failed.
- **dedupe:** also sent to crt.sh. It merges records with the same issuer and serial, because each issuance is normally logged twice (precertificate and certificate).
- **First seen / Last seen:** earliest and latest date a certificate naming the host was logged.
- **Issuer (latest), flags:** taken from the most recently logged certificate for that host.

## How the request travels

The tool asks the site relay first. It accepts only GET/HEAD from this site, checks that \`q\` looks like a domain, passes only \`output=json\`, \`exclude=expired\` and \`deduplicate=Y\`, and builds the crt.sh URL itself. If there is no relay, the proxy setting (or a direct request) is used. The footer names the route. On HTTP 429, 502, 503 or 504 it retries twice with a growing delay.

## Limits

- CT shows what was **issued**, not what is live or reachable. Hosts that never had a public certificate are missing.
- The name count covers the names crt.sh returns for your query. A certificate that also covers other domains has more SANs than shown.
- The browser cannot fetch the certificate a server presents now; use the Certificate Inspector for a single certificate.
- Very large domains can be slow or fail at crt.sh. Tables show 500 rows at a time and the chart shows the latest 96 months.

## Troubleshooting

- **crt.sh returned HTTP 502/503:** it is overloaded. Wait and search again.
- **Did not return JSON:** rate limiting, or a proxy that returned its own page.
- **Request failed (CORS):** no relay on this host and no working proxy.
- **No certificates:** check the spelling and try the registrable domain.
- **Not valid JSON:** the saved file is cut off or is an HTML error page; download it again.
`,
  },
  {
    id: 'ip-calculator',
    toolId: 'ip-calculator',
    category: 'webapp',
    title: 'IP / CIDR Calculator — subnet planning for IPv4 and IPv6',
    summary: 'An offline subnet calculator and IP planner: results sheet with a clickable bit view, RFC address classes, splitting, VLSM, summarising, overlap checks and range-to-CIDR, with Markdown, CSV and JSON export.',
    tags: ['CIDR', 'Subnet', 'IPv4', 'IPv6', 'VLSM', 'Netmask', 'Wildcard', 'Supernet', 'Aggregate', 'Range', 'Reverse DNS', 'Networking'],
    readTime: '6 min read',
    content: `
# IP / CIDR Calculator

The **IP / CIDR Calculator** does the job of a desktop subnet calculator or IP planning tool: work out a network, carve it into subnets, tidy a route list. All of it is arithmetic in the page. Nothing is sent or looked up.

### What you need
A current browser. No hardware, drivers or network connection.

---

## Read a network

1. Open the tool. The lamp reads **Awaiting input**.

![The empty planner](/wiki/shots/ip-calculator-start.png)

2. Type an address in **Network**, or press **Load example**. Accepted forms: \`192.168.1.10/24\`, \`10.0.0.1/255.255.255.0\`, \`10.0.0.1 255.255.255.0\`, a wildcard mask such as \`/0.0.0.255\`, or IPv6 with a prefix. Without a prefix the address is treated as a single host. The sheet shows network, broadcast, first and last host, usable hosts, netmask, wildcard and the address class with its RFC.

![The results sheet for a /24](/wiki/shots/ip-calculator-results.png)

3. Move the prefix to try other sizes: click a bit, drag the slider, use **−** and **+**, or pick a row in the prefix table. Amber bits are the network part, blue bits the host part.

![The prefix moved to /27 from the bit view](/wiki/shots/ip-calculator-bits.png)

## IPv6

1. Enter an IPv6 address with a prefix. There is no broadcast or netmask; the sheet shows the network, last address and block size (large sizes as a power of two).

![An IPv6 /64](/wiki/shots/ip-calculator-ipv6.png)

2. **Address forms** gives the compressed and expanded spellings, the integer and hex values and the \`ip6.arpa\` reverse DNS name. Each row has a copy button.

![Address forms and the prefix table](/wiki/shots/ip-calculator-forms.png)

## Split into equal subnets

1. Enter the parent network, open **Split**, choose **Subnet count** and type how many you need. The count is rounded up to a power of two. The bar is drawn to scale and the table lists every subnet.

![A /22 divided into eight](/wiki/shots/ip-calculator-split.png)

2. Or choose **Hosts per subnet** (or **New prefix**) and type the value.

![Split by hosts per subnet](/wiki/shots/ip-calculator-split-hosts.png)

## Plan unequal subnets (VLSM)

1. Enter an IPv4 parent, open **VLSM** and list one segment per line, as \`name: hosts\` or bare numbers. The largest is placed first. The bar and **Free space** line show what is left.

![Three named segments in a /24](/wiki/shots/ip-calculator-vlsm.png)

## Summarise a route or firewall list

1. Open **Summarise** and paste the list (CIDRs, addresses, or address and mask pairs; \`#\` starts a comment). The table is the smallest set of blocks covering exactly the same addresses.
2. **Single supernet** is the one block that covers everything, with the number of extra addresses it would let in. Check that number before using it in a firewall rule.

![Six entries summarised to two blocks](/wiki/shots/ip-calculator-summarise.png)

## Check for overlap

1. Open **Overlap** and enter network A and a network or address B. The answer is: identical, A contains B, B contains A, partial overlap or no shared addresses.

![A contains B](/wiki/shots/ip-calculator-overlap.png)

## Turn a range into CIDR blocks

1. Open **Range** and enter the first and last address.

![A 200-address range as ten blocks](/wiki/shots/ip-calculator-range.png)

## Copy, export and share
- **Copy report** / **Copy list** (top right) copies the current tab's result.
- **MD**, **CSV** and **JSON** download it.
- The link button copies a URL that reopens the tool with the same network. The address is in the part after \`#\`, which browsers do not send to the server; it still appears in anything you paste the link into.

## Panels and controls

| Control | What it does |
| --- | --- |
| Network bar | Drives Results, Split and VLSM |
| Status lamp | Awaiting input, the IP version and prefix, Computed, or Invalid input |
| Clear (×) | Empties every field |
| Try (bottom bar) | Fills the network bar with a sample address (wide windows) |

In a narrow window the sheet stacks into one column.

![The calculator in a narrow window](/wiki/shots/ip-calculator-narrow.png)

## Limits
- It does not query DNS, routers or whois, and cannot tell whether an address is in use.
- Address classes come from a built-in table of special-purpose ranges. "Public" means not in that table, not that it is reachable.
- VLSM is IPv4 only. Splits list at most 4,096 subnets (1,024 unless you raise **Show at most**); the total is still reported.
- IPv6 zone ids such as \`%eth0\` are not accepted.

## Troubleshooting

An invalid entry turns the lamp red and names the problem.

![A prefix that is out of range](/wiki/shots/ip-calculator-error.png)

- **"Not a valid IPv4 or IPv6 address"**: check for typos. Leading zeros (\`010.0.0.1\`) are refused because some systems read them as octal.
- **"Invalid prefix"**: the netmask must be contiguous (\`255.255.255.0\`, not \`255.0.255.0\`).
- **"Too small for the requested host counts"**: use a shorter parent prefix. Each IPv4 subnet also needs a network and a broadcast address.
- **"Line 3: ..."** in Summarise: fix that line of the pasted list.
`,
  },
  {
    id: 'osint-clients',
    toolId: 'osint-clients',
    category: 'webapp',
    title: 'OSINT API Clients — Shodan, urlscan.io & HackerTarget lookup desk',
    summary: 'Look up an IP, domain or URL across Shodan (with keyless InternetDB), urlscan.io and HackerTarget using your own keys: ports and banners, scan verdicts, DNS and ASN tables, snapshots, export and the full Shodan query console.',
    tags: ['OSINT', 'Shodan', 'urlscan.io', 'HackerTarget', 'InternetDB', 'IOC', 'Threat intel', 'API key', 'Relay', 'Proxy'],
    readTime: '7 min read',
    content: `
# OSINT API Clients (INTEL-DESK)

A threat-intel lookup desk. You give it one indicator (an IP address, a domain or a URL) and it asks **Shodan**, **urlscan.io** and **HackerTarget** what they already know, using **your own API keys**. It stands in for the lookup page an analyst keeps open next to a ticket queue. It has no dataset of its own and it looks up hosts and domains, never people.

![The desk on first open: query bar, source rail and an empty result area](/wiki/shots/osint-clients-empty.png)

## What you need
- A current browser. No hardware or driver.
- For Shodan domain lookups, host banners and the console: a Shodan API key. urlscan.io and HackerTarget work without one at lower limits.
- A way past CORS for services that refuse browser calls. Shodan uses this site's relay; for the others use the **Proxy** button.
- Permission to assess what you look up. Each service sees your query.

## How to look up an indicator
1. Open the tool. To practise first, skip to *Explore with the example*.

![Start state: the lamp reads Idle](/wiki/shots/osint-clients-empty.png)

2. Paste your keys into the source rail and press the tick beside each field. The dot turns green and the field stays masked.

![A key typed but not yet saved (masked)](/wiki/shots/osint-clients-key.png)

3. Type or paste the indicator. The chip shows what was detected. \`hxxp\` and \`[.]\` are turned back into \`http\` and \`.\`, and any user name, password or #fragment in a URL is removed before it is sent.

![A defanged URL detected as URL](/wiki/shots/osint-clients-query.png)

4. Untick sources you do not want, then press **Look up** (or Enter). Email addresses, private or local addresses and network ranges are refused and nothing is sent.

![An email address is refused with the reason](/wiki/shots/osint-clients-rejected.png)

5. If a source fails with a CORS or network message, press **Proxy**, choose **Use localhost** (with the bundled proxy running) or enter your own, save, and look up again. Keys pass through whatever proxy you set, so use only one you trust.

![The proxy bar](/wiki/shots/osint-clients-proxy.png)

### What each source is asked
| Indicator | Shodan with a key | Shodan without a key | urlscan.io | HackerTarget (Auto) |
|---|---|---|---|---|
| IPv4 | Host info (free) | InternetDB | \`page.ip:"…"\` | AS lookup |
| IPv6 | Host info (free) | not asked | \`page.ip:"…"\` | AS lookup |
| Domain | DNS resolve (free), or domain records if ticked (1 query credit) | not asked | \`domain:…\` | DNS lookup |
| URL | As for its host | As for its host | \`page.url:"…"\` | As for its host |

## Explore with the example
1. Press **Load example**. The lamp reads **SAMPLE** and a banner stays up: every value is made up, on documentation addresses, and nothing is sent. The clear button in the query bar removes it.

![Example loaded: summary header over the Shodan result](/wiki/shots/osint-clients-example.png)

## How to read the Shodan result
1. The summary shows open ports, listed CVEs and the network. CVEs come from version matching and are not verified.
2. Scroll to the port table and select a row to read its banner; **Copy** takes it.
3. Press **Save snapshot** to remember the ports and CVEs for this host in this browser. The next lookup of the same host lists new and closed ports and CVEs.

![Snapshot changes, port table and the banner of port 443](/wiki/shots/osint-clients-ports.png)

## How to check urlscan.io scans
1. Choose **urlscan.io** in the rail. Past public scans are listed. You can edit the query and press **Search** for your own.
2. Select a row. One more request fetches that scan's verdict, categories and contacted domains and IPs. On real scans, **full report** and **screenshot** open on urlscan.io in a new tab.

![A scan with a malicious verdict and its contacted domains](/wiki/shots/osint-clients-urlscan.png)

The tool searches existing scans only. It never submits a new one.

## How to run a HackerTarget lookup
1. Choose **HackerTarget**. The reply to the last lookup is shown as a table.
2. To ask something else, pick DNS lookup, Reverse IP, Host search, AS lookup, HTTP headers or Page links and press **Run**. HTTP headers and Page links make HackerTarget fetch the target.

![AS lookup shown as a table](/wiki/shots/osint-clients-hackertarget.png)

## How to keep the evidence
1. Open **Raw JSON** to see exactly what the selected source returned, then **Copy raw** or **Download raw**.

![The unmodified Shodan reply](/wiki/shots/osint-clients-raw.png)

2. **JSON** and **Report** (Markdown) in the query bar export all sources, the summary and any scan verdicts. API keys are not written to either, and example exports are marked as sample data.

## How to search Shodan by filter
1. With Shodan selected, open **Shodan console**.
2. Add filter rows or type a query, such as \`net:192.0.2.0/24 port:443 -tag:honeypot\`. Add facets if you want totals by field.
3. Press **Count only (free)** or **Search**. Filtered searches cost query credits.

![The query builder with three filter rows](/wiki/shots/osint-clients-console.png)

## Panels and controls
- **Source rail:** include tick, lamp (ready, asking, data, no data, failed, skipped), key editor, limit note, and the HTTP status, time and route of the last reply.
- **Shodan console:** **Search**, **Host** (history, minify, honeypot score), **DNS** (domain info, resolve, reverse), **Exploits** and **Account & tools** (plan and credits, your IP, crawled ports, filter lists, community queries). Results export as CSV or JSON. The **Route** selector picks **auto — site relay, then Proxy bar** or **Proxy bar / direct only**.

## Limits
- A browser can only read replies that allow cross-origin requests. Whether a service allows it can change; the proxy is the fallback.
- The site relay serves Shodan's API only, is GET-only, and holds no key: yours travels in the query string. InternetDB, urlscan.io and HackerTarget do not use it.
- HackerTarget takes its key in the URL, so a proxy you set can see it.
- Keys and snapshots are stored unencrypted in this browser's local storage. Remove keys on a shared computer.
- urlscan.io results are capped at the first 100 scans.
- A URL is sent with its query string. Delete session tokens or other secrets from it before you look it up.
- No scanning, alerts or scan submission.

![A narrow window stacks the rail above the results; this view is scrolled to the results](/wiki/shots/osint-clients-narrow.png)

## Troubleshooting
| Message | Meaning and fix |
|---|---|
| Request failed … CORS | The service refused a direct browser call. Set a proxy. |
| Shodan 401 | The key is missing or wrong. Save it again. |
| Shodan 403 or 402 | Your plan or credits do not cover that request. |
| InternetDB has no data | Shodan has nothing recorded for that address. It does not mean the host is down or safe. |
| urlscan.io rate limit (429) | Wait for the time shown, or save a key. |
| HackerTarget quota reached | The free daily allowance for your IP is used up. |
| HTML page instead of data | A proxy error or block page. Check the proxy. |
`,
  },
  {
    id: 'certificate-inspector',
    toolId: 'cert-inspect',
    category: 'webapp',
    title: 'Certificate Inspector — X.509 viewer with chain, hostname and pin checks',
    summary: 'Inspect X.509 certificates from a URL (crt.sh), a file or pasted PEM: extensions, weakness hints, chain verification, hostname matching and SPKI pin, with client-side parsing.',
    tags: ['Certificate', 'X.509', 'TLS', 'SSL', 'PEM', 'DER', 'PKCS7', 'Chain', 'SPKI pin', 'Fingerprint'],
    readTime: '3 min read',
    content: `
# Certificate Inspector

Parse and display X.509 certificates. Parsing, fingerprints and signature checks run in the browser. The tool has three sources, chosen with the buttons **From URL**, **From file** and **Paste PEM**.

---

### From URL
Enter a host and press **Fetch certs**. The list comes from Certificate Transparency logs (crt.sh) through the proxy bar: the 25 most recently issued certificates for the host, newest first, and the newest is loaded. This is what was *issued*, which can differ from what the server serves right now. If you run the TLS inspector Docker backend, a **Live cert** button also appears and fetches the certificate the server presents at this moment.

### From file and Paste PEM
Choose a \`.pem\`, \`.crt\`, \`.cer\`, \`.der\`, \`.p7b\`, \`.p7c\` or \`.pb7\` file, or paste PEM text and press **Parse**. A PEM bundle or PKCS#7 file loads **every** certificate it contains.

### Chain verification
For a bundle the tool orders the certificates leaf to root and shows a panel marked "Chain complete and every signature verifies" or "Chain has problems", with each certificate tagged leaf, intermediate or root and \`signature OK\` / \`signature FAILED\` / \`signature unchecked\`, plus per-certificate notes. Certificates that are not part of the leaf's chain are listed separately. Click an entry to inspect it.

> Signatures are checked with Web Crypto between the certificates you supplied only. No trust store is consulted, so a self-signed root is reported but not trusted, and nothing here says a browser would accept the chain.

### Hostname check
The box "check hostname or IP against this certificate" matches the name against the SANs (wildcards and IP SANs included) and prints \`Match: <name> (<how>)\` or \`No match: <reason>\`.

### Details shown
Subject and issuer, self-signed flag, validity dates with an expired / not-yet-valid / days-left status, validity period, version, serial, signature algorithm, public key (type, size or curve), SAN, key usage, extended key usage, basic constraints, key identifiers, CRL / OCSP / CA Issuers URLs, critical extensions, policies, name constraints, TLS feature (must-staple), embedded SCTs, unknown extensions, **weakness hints** (for example short keys or weak signature algorithms), SHA-256 / SHA-1 / SHA-512 fingerprints, the **SPKI pin** (SHA-256, base64) and the DER size. A **PEM** link downloads the selected certificate.

The parser is a dependency-free DER/ASN.1 reader. It does not check revocation (OCSP/CRL URLs are shown, not queried).
`,
  },
  {
    id: 'pwned-passwords',
    toolId: 'pwned-passwords',
    category: 'webapp',
    title: 'Pwned Passwords — breach checks for passwords, emails and the breach catalog',
    summary: 'Check passwords (typed, password-manager CSV or hashes) with k-anonymity, check emails against breach sources, and browse the HIBP breach catalog. Passwords never leave the browser.',
    tags: ['Pwned', 'HIBP', 'Breach', 'Password', 'k-anonymity', 'NTLM', 'XposedOrNot', 'CSV'],
    readTime: '3 min read',
    content: `
# Pwned Passwords

The tool has three tabs: **Passwords**, **Email** and **Breach catalog**.

---

## Passwords tab

### Privacy model
Each password is hashed **in the browser** (SHA-1, or NTLM in NTLM mode). Only the first 5 hex characters of the hash are sent to the HaveIBeenPwned range API, which returns every suffix with that prefix; the match is made locally. The password and full hash never leave the page. The \`Add-Padding\` header hides how many matches a prefix had. Requests go through the proxy bar when one is set, otherwise directly. Passwords are never logged: logs and tables show a masked form such as \`p•••(12)\` (first character and length).

### Sources
Choose the source with the buttons **Type or paste**, **Password manager CSV** and **Hashes**.

- **Type or paste:** one password per line, with an optional **Trim whitespace** box. Results can be revealed per row with **show** / **hide**.
- **Password manager CSV:** **Choose password export (.csv)** reads a Bitwarden, 1Password, Chrome or Firefox export (up to 5,000 entries). The report shows site and username, never the password, and flags entries that share a password (\`reused ×N\`). The file stays in this tab, passwords are hashed locally and dropped from memory when the run ends. Delete the export file afterwards.
- **Hashes:** one 40-digit SHA-1 (or 32-digit NTLM) hash per line; invalid lines are skipped.

### Hash type and NTLM
The **Hash** selector offers **SHA-1 (standard)** and **NTLM (HIBP NTLM range)**. NTLM mode uses the same k-anonymity range API with \`?mode=ntlm\`; it only reports how often a hash appears in breaches and cannot recover a password.

### Running
**Check Passwords** (or **Check Hashes**) sends one request per distinct 5-character prefix (a per-run cache avoids repeats), sequentially. Progress shows entries checked and requests made; **Cancel** stops the run and keeps the rows already checked. The summary reports checked / compromised counts and reuse. A red count means the password appears in known breaches and should not be used. **Export masked report (CSV)** saves site, username, masked password, count and status (never the password).

---

## Email tab
Up to 20 addresses (one per line, validated). **XposedOrNot** is queried by default with no key. Tick **Also query Have I Been Pwned** and save your own HIBP key to add HIBP; the box is disabled with an explanation when the site's \`/api/hibp\` relay is not reachable (it needs the deployed site or the dev server). The key is stored only in this browser and forwarded through the relay in the \`hibp-api-key\` header; the email address is not logged. Results list breach name, domain, date, data classes and verified status, or "No known breaches". Logs show masked addresses (\`j•••@example.com\`). Rate limits are reported, and HIBP calls are paced.

## Breach catalog tab
**Load catalog** fetches the public HIBP breach list (no key). Search by name or domain; results are newest first, 50 at a time with **Show more**.

---

### Scope
Only breach **membership** is reported, never leaked records. Names, phone numbers, street addresses and usernames are not supported because no reputable breach-notification API accepts them.
`,
  },
  {
    id: 'hash-cracker',
    toolId: 'hashcat-cracker',
    category: 'webapp',
    title: 'Hash Cracker — dictionary attack (MD5/SHA)',
    summary: 'Run a wordlist dictionary attack against a hash using MD5 or SHA-1/256/384/512, entirely in the browser. Load wordlists from SecLists.',
    tags: ['Hashcat', 'Hash', 'MD5', 'SHA', 'Dictionary', 'SecLists'],
    readTime: '3 min read',
    content: `
# Hash Cracker

A client-side **dictionary** (wordlist) attack against a hash. Runs entirely in the browser; no backend.

---

### Usage
Pick the algorithm (**MD5**, **SHA-1**, **SHA-256**, **SHA-384**, **SHA-512**), paste the target hash, and provide a wordlist — paste candidates or load a SecLists **password list** with the picker. **Crack** hashes each candidate until it finds a match, with a progress percentage and a stop button.

### Notes
SHA variants use the browser's Web Crypto; MD5 is implemented locally (Web Crypto omits it) and verified against the RFC 1321 test vectors. This is a dictionary attack, not brute force over a keyspace, and throughput is JavaScript-bound — it suits testing and modest lists, not large cracking jobs.
`,
  },
  {
    id: 'wpa-pmkid-cracker',
    toolId: 'aircrack-wifi',
    category: 'rf',
    title: 'WPA PMKID Cracker — offline PMKID dictionary attack',
    summary: 'Offline dictionary attack on a captured WPA/WPA2 PMKID using Web Crypto (PBKDF2-HMAC-SHA1 + HMAC-SHA1). Load wordlists from SecLists.',
    tags: ['Aircrack', 'WPA', 'WPA2', 'PMKID', 'WiFi', 'PBKDF2', 'SecLists'],
    readTime: '4 min read',
    content: `
# WPA PMKID Cracker

Offline dictionary attack on a captured WPA/WPA2 **PMKID**. Runs entirely in the browser via Web Crypto; no backend.

> **Capture is not possible in a browser.** Capturing a PMKID needs monitor-mode WiFi hardware (for example \`hcxdumptool\`). This tool performs the offline *cracking* step on a PMKID you already captured.

---

### How it works
\`PMK = PBKDF2-HMAC-SHA1(passphrase, SSID, 4096, 32)\` and \`PMKID = HMAC-SHA1(PMK, "PMK Name" || AP_MAC || STA_MAC)[0:16]\`. Both primitives come from Web Crypto; the PBKDF2 path is verified against the IEEE 802.11i WPA test vectors.

### Usage
Enter the SSID, AP (BSSID) and client MACs (colons optional), the captured 32-hex PMKID, and a wordlist — paste passphrases or load a SecLists **WiFi/password list** with the picker. WPA passphrases must be 8–63 characters; others are skipped. **Crack** shows progress and a stop button.

### Notes
Web Crypto PBKDF2 is correct but not fast — use modest wordlists. Only the PMKID attack is implemented, not EAPOL 4-way handshake cracking.
`,
  },
  {
    id: 'pcap-viewer',
    toolId: 'tcpdump-viewer',
    category: 'analysis',
    title: 'PCAP Viewer: read pcap and pcapng captures',
    summary: 'A three-pane capture file analyser: packet list, detail tree linked to a hex dump, display filter, statistics with conversations and a time chart, and CSV, JSON or PCAP export. How-tos with screenshots.',
    tags: ['PCAP', 'pcapng', 'tcpdump', 'Packets', 'Ethernet', 'TCP', 'Wireshark', 'Conversations', 'Display filter'],
    readTime: '5 min read',
    content: `
# PCAP Viewer

A capture file analyser in the three-pane layout of a desktop packet analyser: a packet list, a detail tree and a hex/ASCII dump, plus a statistics tab. It stands in for opening a file in Wireshark or reading it with \`tcpdump -r\` / \`tshark -r\`. It reads files only: it cannot capture from a network interface.

---

### What you need
- A \`.pcap\`, \`.cap\` or \`.pcapng\` file, for example from \`tcpdump -i eth0 -s 0 -w trace.pcap\`, \`tshark\` or Wireshark. No hardware, driver or special browser feature is needed.
- Only capture traffic you are allowed to record. The file is decoded in the browser and never uploaded.

No capture to hand? **Load example capture** opens a made-up one (documentation addresses and example domains). While it is open the lamp reads **SAMPLE** and a notice says the data is simulated.

### How to open a capture
1. With nothing loaded, the viewer shows **No capture loaded**.

![The empty viewer](/wiki/shots/tcpdump-viewer-empty.png)

2. Press **Open capture** and choose a file, or drop the file on the window. The lamp reads **Loaded** and the status bar shows the format, link type, snaplen and size. If packets were cut short when they were recorded, an amber notice says how many.

![A short capture file opened from disk](/wiki/shots/tcpdump-viewer-open-file.png)

3. A file that is not a capture is refused with the reason.

![A text file refused](/wiki/shots/tcpdump-viewer-bad-file.png)

### How to read a packet
1. Press **Load example capture** (or open your own). Rows are tinted by protocol; rows with a TCP problem are red.

![The example capture](/wiki/shots/tcpdump-viewer-example.png)

2. Click a packet, or move with the arrow keys. Click a field in the detail tree and its bytes light up in the hex pane. Clicking a byte works the other way round and picks its field.

![A TLS Client Hello with the server name field and its bytes highlighted](/wiki/shots/tcpdump-viewer-detail.png)

### How to filter
1. Type in the display filter. Terms are combined with AND. The count beside the box shows how many packets match.

![DNS traffic of one host](/wiki/shots/tcpdump-viewer-filter.png)

2. Use the chips for common filters. **TCP problems** lists resets, repeated segments and zero-window advertisements.

![TCP problems only](/wiki/shots/tcpdump-viewer-problems.png)

3. Pick an address, port or name field in the tree and press **Apply as filter**.

![A filter built from the destination port field](/wiki/shots/tcpdump-viewer-apply.png)

4. A filter that cannot be read is reported with its character position, and the list stays unfiltered.

![A malformed filter](/wiki/shots/tcpdump-viewer-filter-error.png)

| Term | Matches |
|---|---|
| \`tcp\` \`udp\` \`dns\` \`tls\` \`http\` \`icmp\` \`icmpv6\` \`arp\` \`dhcp\` \`ip\` \`ipv4\` \`ipv6\` \`vlan\` | Protocol |
| \`port 443\` | Source or destination port |
| \`host 192.0.2.10\` | Source or destination IP or hardware address (exact) |
| \`anomaly\`, \`rst\`, \`retransmission\`, \`zerowindow\` | TCP diagnostics |
| \`truncated\` | Packets cut by the snaplen |
| \`not arp\` or \`!arp\` | Excludes the next term |
| anything else | Text found in the addresses, ports, protocol, info or HTTP Host |

This is not Wireshark or BPF syntax: \`or\`, \`==\` and brackets are not supported.

### How to get a summary of the capture
1. Press **Statistics**: packet and byte totals, a packets-over-time chart (switch it to bytes; hover a bar for its values) and the protocol hierarchy.

![Statistics](/wiki/shots/tcpdump-viewer-statistics.png)

2. Scroll to the conversations table, or switch it to **Endpoints**. Click a row to filter the packet list to it. Statistics always describe the packets that pass the current filter.

![Conversations](/wiki/shots/tcpdump-viewer-conversations.png)

### How to export
Set a filter if you only want part of the capture, then press **CSV**, **JSON** or **PCAP** beside **Export**. CSV and JSON hold the decoded rows; CSV cells starting with \`=\`, \`+\` or \`@\` are prefixed with an apostrophe so a spreadsheet does not run them. PCAP writes a classic little-endian microsecond pcap; packets whose link type differs from the first one are left out and the number is logged.

### Narrow windows
The panes stack and the list and hex dump scroll sideways.

![The viewer in a narrow window](/wiki/shots/tcpdump-viewer-narrow.png)

### Panels and controls
| Control | Purpose |
|---|---|
| Lamp | No capture, Decoding, Loaded, SAMPLE or Cannot read |
| Time | Seconds since the first packet, since the previous listed packet, or UTC clock time |
| Packet list | No., time, source, destination, protocol, length on the wire, info. 500 per page |
| Details | Frame, link, VLAN, IP, transport and application layers |
| Bytes | Offset, hex and ASCII of the captured bytes (first 4096) |
| Divider bars | Drag (or focus and use the arrow keys) to resize the panes |
| Close | Unloads the capture |

### Limits
- Decodes Ethernet, 802.1Q, Linux cooked (SLL), radiotap/802.11, raw IP and BSD loopback; IPv4, IPv6, TCP, UDP, ICMP, ARP; and one-line DNS, DHCP, HTTP/1.x and TLS Client Hello summaries. Other link types show only the frame.
- Only the first 200,000 packets are decoded; a banner gives the real total.
- No stream reassembly, no "follow stream" and no TLS decryption. A header split across TCP segments is not decoded.
- A retransmission is reported only when the same segment appears again; partial overlaps and out-of-order data are not analysed.
- Fragmented IP packets are not reassembled and checksums are not verified.
- pcapng Simple Packet Blocks have no timestamp, so their time is zero.

### Troubleshooting
- **Not a pcap or pcapng file**: the file is compressed (unzip \`.pcap.gz\` first) or is another format.
- **Packets cut short**: recapture with \`tcpdump -s 0\`.
- **Little decodes on a Wi-Fi capture**: protected frames cannot be read.
- **A warning about the file ending mid-record**: the capture was interrupted; the complete packets are shown.
`,
  },
  {
    id: 'docker-backends',
    toolId: 'web-analyzer',
    category: 'webapp',
    title: 'Docker Backends — local services for the web tools',
    summary: 'Optional local Docker containers that give the browser security tools capabilities a browser lacks: cross-origin fetches, real nmap scans, live TLS handshakes and arbitrary DNS. Each tool has a Docker backend button that hands you a ready-to-run compose file.',
    tags: ['Docker', 'docker-compose', 'Backend', 'CORS Proxy', 'nmap', 'OWASP ZAP', 'Hydra', 'TLS', 'DNS', 'Self-hosted'],
    readTime: '5 min read',
    content: `
# Docker Backends

The whole app runs in your browser, which is safe but limited: a page can't open raw sockets, do a TLS handshake, run \`nmap\`, or read most cross-origin responses (CORS). These **optional** local Docker services add exactly those abilities, each as its own small container, on your own machine. Nothing is sent anywhere — the containers run on \`localhost\`.

> Only use these against systems you own or are explicitly authorized to assess.

---

### Getting the files from a tool
There is no separate "Docker" page. Every tool that can use a backend has a **Docker backend** button in its **proxy bar** (the Port Scanner, Certificate Inspector, DNS Toolkit, Web Analyzer, HTTP Repeater, API Client, and so on). Click it to expand a small panel with two ways to get the files:

- **compose.yml** (or **Copy**) — a single, self-contained \`docker-compose.yml\`. Each Node service's source is embedded directly in the file, so there is nothing else to download. Best when you just want it running.
- **All files (.zip)** — the real project: a build-based \`docker-compose.yml\`, every \`Dockerfile\`, every \`server.cjs\`, and the README. Best if you want to read or modify the services.

### Running it
Save the file (or unzip the bundle), then from that folder:

\`\`\`bash
docker compose up -d                       # start the safe services
docker compose --profile offensive up -d   # also start Hydra (authorized use only)
docker compose down                        # stop everything
\`\`\`

### The services

| Service | Port | Image | Used by | What it adds |
|---|---|---|---|---|
| \`cors-proxy\` | 47101 | node:20-alpine | Web Analyzer, HTTP Repeater, API Client, URL Inspector, OSINT, crt.sh, DB Browser | Forwards HTTP(S) and adds permissive CORS so the page can read any target; also reaches the other services by name |
| \`nmap\` | 47102 | node:20-alpine + nmap | Port Scanner | Real \`nmap\` with service/version detection and non-HTTP ports |
| \`tls-inspector\` | 47103 | node:20-alpine | Certificate Inspector | Live TLS handshake — the certificate the server serves *right now* |
| \`dns\` | 47104 | node:20-alpine | DNS Toolkit | Any record type against any nameserver |
| \`zap\` | 47105 | ghcr.io/zaproxy/zaproxy:stable | OWASP ZAP | ZAP daemon + REST API (reached through the CORS proxy) |
| \`hydra\` | 47106 | node:20-alpine + hydra | HTTP Basic Auth Tester | Online credential testing. **Authorized testing only** — off by default |

Ports use an uncommon \`471xx\` block so they don't clash with common dev servers (3000/5000/8000/8080/9000) or anything already running.

### Wiring a tool to its service
Inside the same Docker backend panel you can:

- **Set the service URL** (defaults to \`http://localhost:<port>\`) and **Save** it.
- **Check** — a health probe that confirms the container is reachable.
- **Use as proxy for fetch tools** (CORS proxy only) — one click points every browser-fetch tool at the proxy.

The **Port Scanner** and **Certificate Inspector** call their services directly once configured (real scan results; the live certificate vs. the crt.sh history), and fall back to the in-browser behavior when no backend is set. The DNS, ZAP and Hydra services are provisioned and health-checked; their tool-side calls are being wired in.

### Safety
- **Hydra** performs online credential attacks. It only starts under the \`offensive\` Compose profile **and** refuses every request unless you set \`I_HAVE_AUTHORIZATION=yes\` (the panel's authorization checkbox writes this into the compose).
- \`cors-proxy\` accepts an optional \`ALLOW_HOSTS\` allowlist to restrict which targets it will forward to.
- Every service binds to its published port on your host. Don't expose these to untrusted networks.
`,
  },
];
