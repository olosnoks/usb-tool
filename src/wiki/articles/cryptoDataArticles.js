/**
 * Crypto & Data Tools Wiki Articles
 * Hash & HMAC Calculator, JWT Inspector, Regex Tester and DB Browser.
 *
 * Written against the current tools: everything here runs client-side in the
 * browser. Where a tool has a limit, the article says so.
 */

export const CRYPTO_DATA_ARTICLES = [
  {
    id: 'hash-calculator',
    toolId: 'hash-calculator',
    category: 'webapp',
    title: 'Hash & HMAC Calculator — verify checksums, hash files, SHA256SUMS and HMAC',
    summary: 'Check a download against its published checksum, hash many files with progress and cancel, import or export SHA256SUMS lists with per-file pass or fail, and compute HMACs. MD5, SHA-1/2/3, RIPEMD-160, CRC-32 and more, all in the browser.',
    tags: ['Hash', 'HMAC', 'MD5', 'SHA-1', 'SHA-256', 'SHA-3', 'RIPEMD-160', 'CRC-32', 'NTLM', 'Checksum', 'SHA256SUMS', 'File Integrity', 'Verify Download', 'Hash Calculator'],
    readTime: '6 min read',
    content: `
# Hash & HMAC Calculator

A **file checksum and integrity verifier**, in the role of desktop checksum utilities and of \`sha256sum -c\`. Use it to check that a download matches the published checksum, to fingerprint a set of files, or to reproduce an HMAC. Everything is computed in the browser; nothing is uploaded.

![The empty tool: verify strip, algorithm chips, input on the left](/wiki/shots/hash-calculator-start.png)

## What you need

A current browser. No hardware, drivers or account. To verify a download you also need its published checksum, taken from a source you trust.

## Hash some text

1. Type or paste into the **Input** box. Digests update as you type. **Read as** chooses how the box is read: UTF-8 text, hex bytes or base64 bytes.

![Digests of a line of typed text](/wiki/shots/hash-calculator-text.png)

A trailing newline changes every digest. \`echo\` adds one and \`echo -n\` does not, which explains many "wrong" results.

## Verify against a published checksum

1. Add the file (or type the text), then paste the checksum into **Verify against expected digest**. The algorithm is worked out from the length, and a matching algorithm that was not selected is added (dashed chip).

![A green MATCH lamp](/wiki/shots/hash-calculator-match.png)

2. A red **MISMATCH** means no algorithm of that length produces the pasted value for this input. Here one letter of the text was changed.

![A red MISMATCH lamp after changing one letter](/wiki/shots/hash-calculator-mismatch.png)

The box accepts hex in any case (spaces and colons ignored), base64, \`sha256-...\` integrity strings, \`sha256:...\`, a whole \`digest  filename\` line, and \`SHA256 (file) = digest\`. If such a line names one of your files, that file is the one checked. Unreadable input shows **CHECK INPUT** with the position of the problem.

## Hash files

1. Press **Add files**, or drop files anywhere on the tool. Each file is listed with its size and one digest; click a file to see all of its digests. Large files show a progress bar with **Cancel**, and **Resume** starts again.

![Three files hashed](/wiki/shots/hash-calculator-files.png)

2. Toggle algorithm chips to choose rows (**All**, or **Common** for the default six), and switch **hex**, **HEX** or **Base64**. The copy button on a row copies the digest in the format shown.

![All algorithms in base64](/wiki/shots/hash-calculator-algorithms.png)

## Check a file set against SHA256SUMS

1. Press **Import SUMS** and pick the list (\`SHA256SUMS\`, \`MD5SUMS\`, \`file.sha512\` and similar). Files not added yet show **MISSING**.

![An imported list before the files are added](/wiki/shots/hash-calculator-import.png)

2. Add the files. Every line gets **PASS**, **FAIL** (with the digest your file really has) or **MISSING**. Loaded files that the list does not mention are shown as **NOT LISTED**. Dropping the list together with the files does both steps at once.

![Two passes, one failure and one missing file](/wiki/shots/hash-calculator-verify-list.png)

Files are matched by name, because a browser does not reveal folder paths for picked files. If two list entries in different folders share a name but differ, both are marked **AMBIGUOUS**.

## Make your own SHA256SUMS

1. Add the files, choose the algorithm in the toolbar selector, then press **Export SUMS** to download the list or **Copy list** to copy it. Check it later with \`sha256sum -c SHA256SUMS\` (or \`sha512sum\` and so on).

![SHA-512 selected for export](/wiki/shots/hash-calculator-export.png)

## Compute or check an HMAC

1. Tick **HMAC mode (keyed)**. Rows become \`HMAC-<algorithm>\`; algorithms with no HMAC form (MD4, NTLM, CRC-32, Adler-32) are greyed out.

![HMAC mode switched on](/wiki/shots/hash-calculator-hmac-on.png)

2. Enter the key and choose its encoding (**text**, **hex** or **base64**). Paste an expected MAC to verify it. The key stays on the page and is not logged.

![An HMAC-SHA-256 that matches](/wiki/shots/hash-calculator-hmac-key.png)

In HMAC mode the exported list is named \`HMAC-SHA256SUMS\` and uses tagged \`HMAC-SHA-256 (file) = digest\` lines. \`sha256sum\` cannot check those; import them here with the same key.

## Try it with example data

1. **Load example** adds three made-up files, a checksum list that is wrong on purpose in one place and names one absent file, and a line of text.

![The example set](/wiki/shots/hash-calculator-example.png)

On a narrow window the panes stack.

![The same tool in a narrow window](/wiki/shots/hash-calculator-narrow.png)

## Panels and controls

| Control | What it does |
|---|---|
| **Status lamp** | No input, Hashing (with percentage), Hashed, Match, Mismatch, failed count, Cancelled or an input error |
| **Verify strip** | Expected digest and the large match / mismatch lamp |
| **Algorithm chips** | MD5, SHA-1, SHA-2 (224/256/384/512, 512/256), SHA-3 (224-512), RIPEMD-160, MD4, NTLM (typed text only), CRC-32, Adler-32 |
| **Results table** | Algorithm, digest and copy; computing time and digest size appear when the window is wide |
| **Input** | Text or file list |
| **HMAC** | Key and key encoding |

## Which algorithm to trust

**MD5, MD4 and SHA-1** no longer resist collisions, and **CRC-32 and Adler-32** never did: use them to catch accidental corruption or to match a legacy checksum. Use **SHA-256, SHA-512 or SHA-3** for security decisions. A plain hash is not a safe way to store passwords. A match proves authenticity only if the published checksum reached you by a channel you trust.

## Limits

- Hashing runs on the page. Unkeyed SHA-1/256/384/512 of files up to 256 MiB use the browser's built-in crypto and read the whole file into memory. Everything else is JavaScript working in 1 MiB chunks, which can take a long time for multi-gigabyte files; select only the algorithms you need.
- MD4 is limited to 64 MiB files.
- Folders cannot be hashed recursively; select the files inside them.
- Checksum lists larger than 2 MB are refused.

## Troubleshooting

| Problem | Cause and fix |
|---|---|
| Mismatch on text that looks identical | A trailing newline, Windows line endings or a different character encoding. Hash the file itself instead. |
| Mismatch on a download | Download it again from the official source and compare once more. If it still differs, do not run it. |
| **MISSING** although the file is loaded | The name differs from the one in the list, for example \`file (1).iso\`. Rename it. |
| **NEEDS KEY** | The list holds HMAC lines: turn on HMAC mode and enter the key. |
| Read error on a file | It was moved, changed or is not readable. Add it again. |

For password cracking use the Hash Cracker; for other encodings use CyberChef.
`,
  },
  {
    id: 'jwt-inspector',
    toolId: 'jwt-inspector',
    category: 'webapp',
    title: 'JWT Inspector: decode, verify, check claims and review a token',
    summary: 'A token debugger for JSON Web Tokens: annotated header and payload, validity timeline, iss/aud/sub checks, HS/RS/PS/ES/EdDSA verification with a key you paste, plain-language findings, JWE headers and test-token signing. Client-side.',
    tags: ['JWT', 'JSON Web Token', 'HS256', 'RS256', 'ES256', 'PS256', 'EdDSA', 'JWKS', 'JWK', 'JWE', 'Token', 'Signature', 'JWT Inspector'],
    readTime: '6 min read',
    content: `
# JWT Inspector

A token debugger for JSON Web Tokens: paste a token on the left, read the decoded header and payload on the right, check the signature with your own key. It stands in for tools such as jwt.io and jwt-cli, and runs entirely in your browser. Nothing is uploaded and no key is ever fetched.

## What you need

- A current Chrome, Edge, Firefox or Safari. No hardware and no drivers.
- For verification, the key: the shared secret for HS algorithms, or the public key (PEM, certificate, JWK or JWKS) for RS, PS, ES and EdDSA.

> Decoding is not verification. Anyone can read a JWT payload. Trust it only after the signature is verified with the right key and the claims are checked.

## Decode a token

1. Open the tool. The lamp reads **No token**.

![Empty JWT Inspector with the Load example token button](/wiki/shots/jwt-inspector-start.png)

2. Paste a token into **Encoded token**, or press one of the **Load example** buttons. A leading \`Bearer \` or \`Authorization:\` and line breaks are ignored. The three parts are colour-coded, and each header field and claim is explained beside it, with dates for \`iat\`, \`nbf\` and \`exp\`.

![A decoded example token with annotated header and payload](/wiki/shots/jwt-inspector-loaded.png)

Examples are made up, signed with a fake demo key, and show a **Simulated data** notice and a **SAMPLE** lamp.

## Verify a signature

1. Put the key in the **Secret** or **Public key** box. For HS tokens also choose how the secret is written: Text, Hex, Base64 or Base64url.
2. Press **Verify signature**. The large lamp reads **Verified**, **Invalid** or **Not checked**. A missing or unusable key is **Not checked**, with the reason.

![Signature verified with an HS256 secret](/wiki/shots/jwt-inspector-verified.png)

A token whose claims were edited after signing fails:

![A tampered token showing Invalid](/wiki/shots/jwt-inspector-invalid.png)

With a **JWKS**, the key is chosen by the token's \`kid\` and the key table shows which one was used. The verdict clears whenever the token, key or encoding changes.

## Check expiry and claims

1. Read the **Validity** pane: the lamp says **In window**, **Expired**, **Not yet valid** or **No expiry**, and the bar shows where \`iat\`, \`nbf\`, \`exp\` and now fall. These checks are separate from the signature.

![An expired token whose signature is still valid](/wiki/shots/jwt-inspector-expired.png)

2. To ask whether a token was valid at another moment (for example the time of a log line), type it into **evaluate at** as epoch seconds or ISO 8601. Add **leeway** seconds to tolerate clock skew.

![The same token evaluated at a time inside its window](/wiki/shots/jwt-inspector-evaluate-at.png)

3. Type an expected **iss**, **aud** or **sub**. A mismatch is listed as FAIL.

![An audience mismatch](/wiki/shots/jwt-inspector-claims.png)

## Review risky settings

1. Scroll to **Findings**. Each one is rated high, medium or info: unsigned (\`alg: none\` in any letter case), no \`exp\`, very long lifetime, symmetric/asymmetric algorithm confusion, a secret shorter than the hash, secret-looking claims, \`jku\` / \`x5u\` / embedded keys, an unsafe \`kid\`, and time claims that are not seconds.

![Findings for an unsigned token](/wiki/shots/jwt-inspector-findings.png)

## Nested and encrypted tokens

1. A token with \`cty: "JWT"\` carries another token as its payload. Verify the outer one, then press **Open inner token**. The key box is kept, so replace it if the inner token uses a different key.

![A nested token](/wiki/shots/jwt-inspector-nested.png)

2. A five-part token is a **JWE**. The protected header and the size of each segment are shown. The claims stay encrypted: this tool does not decrypt.

![The protected header of an encrypted token](/wiki/shots/jwt-inspector-jwe.png)

## Sign a test token

1. Press **Sign**. Edit the header and payload JSON (\`alg\` comes from the selector).
2. Choose the algorithm, enter the secret or a PKCS#8 PEM / JWK **private** key, and press **Sign token**.
3. Use **Copy token** or **Open in decoder**.

![A signed HS256 test token](/wiki/shots/jwt-inspector-sign.png)

Use it for testing systems you own, for example to confirm your server rejects unsigned or wrongly signed tokens.

## Panels and controls

| Control | What it does |
|---|---|
| Decode / Sign | Switch between the debugger and the signer |
| Load example | Valid HS256, expired ES256 with a JWKS, tampered, unsigned, nested, JWE |
| Export | Downloads the decoded header, payload and signature as JSON. The key is never included |
| Copy header / Copy payload | Copies that part as formatted JSON |
| Clear | Empties the token, key and expected values |

The panes stack in a narrow window:

![The tool at phone width](/wiki/shots/jwt-inspector-narrow.png)

## Limits

- Supported: HS256/384/512, RS, PS and ES 256/384/512, and EdDSA (Ed25519) where the browser supports it. PKCS#1 \`RSA PUBLIC KEY\` blocks and encrypted private keys are not accepted.
- No JWE decryption, no fetching from \`x5u\`, and no guessing or recovery of secrets.
- Keys are fetched from \`iss\` or \`jku\` only when you press a **Fetch JWKS** button. Those addresses come from the token, so a signature that passes with fetched keys only means something if you already know the address belongs to the issuer. The \`jku\` button is marked untrusted for that reason.
- Findings are rules of thumb. A token with none is not proof that the server verifies it properly.
- Times are compared with your computer's clock unless you set **evaluate at**.
- The Session Log records only the algorithm and the outcome, never the token or key.

## Troubleshooting

- **Signature does NOT match** with the right HS secret: check the encoding (many secrets are Base64) and look for a trailing newline.
- **That is a private key**: verification takes the public half.
- **No key in the JWKS has kid ...**: the issuer has probably rotated keys. Paste the current set.
- **ES signatures must be 64 bytes**: the signer produced DER. JWS needs the raw r||s form.
- **Header is not valid base64url JSON**: the token was cut off or has extra text around it.
`,
  },
  {
    id: 'regex-tester',
    toolId: 'regex-tester',
    category: 'webapp',
    title: 'Regex Tester — debug, explain, test and export JavaScript regular expressions',
    summary: 'A regex debugger in the browser: highlighted matches, group table, plain-language explanation, substitution preview, unit tests, code export, error positions and a timeout for runaway patterns.',
    tags: ['Regex', 'Regular Expression', 'RegExp', 'JavaScript', 'Python', 'Match', 'Capture Groups', 'Replace', 'ReDoS', 'Permalink', 'Regex Tester'],
    readTime: '6 min read',
    content: `
# Regex Tester

A regular expression debugger in the spirit of the online regex testers programmers use, running the **browser's own JavaScript \`RegExp\` engine**. You write a pattern, see what it matches, read what each part means, preview a replacement, keep a few unit tests and export code.

## What you need
Any current browser. No hardware, no drivers, and nothing is uploaded.

## Try the example
1. Open the tool. The lamp reads **No pattern**.

![The empty Regex Tester](/wiki/shots/regex-tester-start.png)

2. Press **Load example**. A log-parsing pattern, six log lines, a replacement and four unit tests are filled in. Matches are painted in two alternating colours and the lamp shows the count.

![The example with four matches](/wiki/shots/regex-tester-example.png)

3. Click any row of the **Match list**. That match is outlined in the test string and scrolled into view.

![A selected match outlined in the text](/wiki/shots/regex-tester-select.png)

## Build a pattern for your own text
1. Type the pattern between the slashes, or click rows in **Quick reference** to insert pieces at the cursor. **Common patterns…** fills in a ready one (email, URL, IPv4, MAC, UUID and more).
2. Paste your text into **Test string**, or press **Open file** to load a text file of up to 1 MB.
3. Read the **Match list**: one row for each match and one for each numbered or named group, with its start and end position. Read **Explanation** to check that each token does what you meant.

![An access log parsed into groups](/wiki/shots/regex-tester-build.png)

4. Use **Copy JSON** to copy the matches, or **CSV** to download them. In the CSV, a value that a spreadsheet would run as a formula gets a leading apostrophe.

## Fix an invalid pattern
1. When the engine rejects a pattern, the lamp beside the flags turns red with the position, and the message below repeats it with the character marked. For an unclosed group or class the position is the bracket that was opened.
2. Press **Go to error** to put the cursor on that character.

![An unterminated group with its position](/wiki/shots/regex-tester-error.png)

## Replace text
1. Open **Substitution**.
2. Type the replacement: \`$1\` for group 1, \`$<name>\` for a named group, \`$&\` for the whole match, \`$$\` for a dollar sign.
3. Check the preview, then press **Copy result**. Without the \`g\` flag only the first match is replaced, and the tab says so.

![The substitution preview](/wiki/shots/regex-tester-substitution.png)

## Keep unit tests
1. Open **Unit tests** and press **Add test case**.
2. Type a line and choose **should match**, **should not match** or **any**.
3. Each case shows **PASS** or **FAIL** and updates as you edit the pattern. The tab shows the score.

![Four passing unit tests](/wiki/shots/regex-tester-tests.png)

## Export code
1. Open **Code generator** and choose **JavaScript**, **Python**, **PHP**, **Go** or **C#**.
2. Press **Copy code**. The snippet holds your pattern, flags, test string and replacement.
3. Read any comment at the top of the snippet: it names flags or features the target language does not have.

![Python code for the example](/wiki/shots/regex-tester-code.png)

## Survive a runaway pattern
Some patterns, such as \`(a+)+$\` against a long run of \`a\` followed by \`!\`, take practically forever. Matching runs in a background worker with a time limit.

1. When the limit passes, the lamp reads **Timed out** and the page stays usable.
2. Rewrite the pattern, or pick a longer **Timeout** (0.5, 2, 5 or 10 s) and press **Run again**.

![A timed-out pattern](/wiki/shots/regex-tester-timeout.png)

## Split a string
1. Set **Mode** to **Split**.
2. The list shows the parts that \`String.split\` returns, including captured separators.

![A comma list split into four parts](/wiki/shots/regex-tester-split.png)

## Share your work
1. Press **Share link**. The copied URL restores the pattern, flags, test string, replacement, mode and unit tests.

![The share button after copying](/wiki/shots/regex-tester-share.png)

The state is inside the link and in the address bar, so do not share a link whose test string holds secrets.

## On a narrow window
The panes stack: test string, result tabs, explanation, then quick reference.

![The tool at phone width](/wiki/shots/regex-tester-narrow.png)

## Panels and controls

| Control | What it does |
|---|---|
| \`g\` global | Find all matches |
| \`i\` ignore case | Case-insensitive |
| \`m\` multiline | \`^\` and \`$\` match at line breaks |
| \`s\` dotall | \`.\` matches newlines |
| \`u\` unicode | Full Unicode matching |
| \`y\` sticky | Each match must start where the last one ended |
| \`v\` unicode sets | Set notation in classes (replaces \`u\`) |
| \`d\` indices | Adds the flag to generated code and share links. The match list always shows positions |
| Mode | **Matches** follows the flags, **matchAll** forces \`g\`, **Split** splits |
| Trash button | Clears the pattern, text, replacement and tests |

## Limits
- JavaScript (ECMAScript) syntax only. PCRE, Python \`re\`, .NET, Java and RE2 differ, so test exported code in its own language.
- No step-by-step debugger: the browser engine gives no access to its backtracking.
- Matching stops at 10,000 matches. The match list shows 300 rows at a time.
- Files over 1 MB are refused.
- Positions count UTF-16 code units, so an emoji counts as two.

## Troubleshooting
| Symptom | Cause and fix |
|---|---|
| Only one match | Turn on \`g\` |
| \`^\` or \`$\` only matches the ends of the whole text | Turn on \`m\` |
| \`.\` stops at the end of a line | Turn on \`s\` |
| **Timed out** on a pattern that is not exotic | Look for a repeated group containing another repeat, or alternatives that match the same text. A very large text may only need a longer timeout |
| **Cannot explain** but the pattern is valid | The explainer does not cover that syntax. Matching is unaffected |
| Nothing is copied | The browser blocked the clipboard. Select the text and copy it by hand |
`,
  },
  {
    id: 'db-browser',
    toolId: 'db-browser',
    category: 'webapp',
    title: 'DB Browser — SQLite Studio and HTTP Database Endpoints',
    summary: 'Open, browse, edit, query, import and export SQLite files in the browser (sql.js), replay a -wal file, look for deleted rows, or read a database over HTTP.',
    tags: ['SQLite', 'Database', 'SQL', 'DB Browser', 'sql.js', 'Forensics', 'CSV', 'PostgREST', 'CouchDB', 'Elasticsearch', 'Datasette', 'WAL', 'Recovery'],
    readTime: '12 min read',
    content: `
# DB Browser

A SQLite database studio in the browser. It stands in for desktop tools such as DB Browser for SQLite or TablePlus: a schema tree on the left, tabs for structure, data and SQL, and an info bar with a saved / unsaved lamp. A second mode, **Endpoint**, reads databases exposed over HTTP.

## What you need

- A current desktop browser. No drivers, no hardware, no install. Files never leave the machine.
- A SQLite file (\`.sqlite\`, \`.sqlite3\`, \`.db\`, \`.db3\`, \`.s3db\`, \`.sl3\`), or use the built-in example.
- Saving straight back into the opened file needs the File System Access API (Chrome, Edge). Elsewhere, saving downloads a new file.

## How to open a database

1. Open the tool. The lamp reads **No database**.

![Nothing open yet: open a file, load the example or create a database](/wiki/shots/db-browser-start.png)

2. Click **Open database** (or drop a file on the window). To try things out, click **Load example database**: made-up lab parts, built in your browser. A banner stays visible and the lamp reads **SAMPLE**.

![The example database: tree with row counts, object list and info bar](/wiki/shots/db-browser-example.png)

3. Later, use the **Open** menu for read-only mode, a second database (Attach), DB Browser project files and recent files.

![The Open menu](/wiki/shots/db-browser-open-menu.png)

## How to read the structure

1. Click a table, view, index or trigger in the tree. **Structure** lists its columns, types, constraints, defaults, foreign keys, indexes and the \`CREATE\` statement (DDL).

![Columns, constraints and references of the parts table](/wiki/shots/db-browser-structure.png)

2. Click **Diagram** to see the tables drawn with their foreign keys. Click a table in the drawing to open it.

![Schema diagram: parent tables on the left](/wiki/shots/db-browser-diagram.png)

3. **Create Table**, **Create Index**, **Create View**, **Modify Table** and **Delete** change the schema. Deleting asks first.

![Create table, with the SQL it will run](/wiki/shots/db-browser-new-table.png)

## How to browse and edit rows

1. Pick a table and open **Browse Data**. Click a column header to sort (Shift+click adds a second key).

![Browse Data with the cell editor on the right](/wiki/shots/db-browser-browse.png)

2. Type in a column's filter box, or in **Filter in any column**. Column filters accept \`=text\`, \`>5\`, \`<=10\`, \`2~8\` (range), \`NULL\`, \`IS NOT NULL\` and \`/regex/\`; plain text means "contains".

![Rows filtered to drawer B](/wiki/shots/db-browser-filter.png)

3. Double-click a cell (or press Enter), type, and press Enter. The lamp in the info bar turns to **Unsaved changes**. **Review** lists the pending statements.

![One pending UPDATE waiting to be written](/wiki/shots/db-browser-edit.png)

4. To delete, click the row number (Shift+click or Ctrl+click for several), press **Delete Record** and confirm. Foreign keys with \`ON DELETE CASCADE\` remove child rows too.

![A deleted row, still pending](/wiki/shots/db-browser-delete.png)

5. **Write Changes** (Ctrl+S) saves. **Revert** throws away everything since the last write. Ctrl+Z and Ctrl+Y undo and redo grid edits.

## How to run SQL

1. Open **Execute SQL** and type. **Execute all** (Ctrl+Enter or F5) runs the script, or only the selection. **Execute current** (Shift+F5) runs the statement under the cursor. \`DROP\`, \`DELETE\`, \`ALTER ... DROP\` and \`UPDATE\` without \`WHERE\` ask before running.

![Results with row count and timing; export them as CSV or JSON, or save the query as a view](/wiki/shots/db-browser-sql.png)

2. **Explain plan** shows how SQLite will run the statement. A line starting with \`SCAN\` is highlighted: it walks a whole table or index.

![Query plan for a grouped query](/wiki/shots/db-browser-plan.png)

3. When a statement fails, the script stops and the error gives line and column. **History** keeps the last 100 runs in this browser; click one to open it in a new tab.

![A misspelled column, located, with the history list open](/wiki/shots/db-browser-sql-error.png)

## How to import a CSV file

1. Choose **Import > Table from CSV file**, then pick the file. Check the separator, header and preview, and type a new or existing table name.

![CSV preview before import](/wiki/shots/db-browser-csv.png)

2. Press **Import**. **Import > Database from SQL file** runs a \`.sql\` script instead.

## How to export and save

1. **Export** offers an SQL dump (schema, data or both), CSV, JSON, **Save database file as** and **Download a copy**. Several CSV or JSON tables are bundled into one zip.

![SQL dump options](/wiki/shots/db-browser-export.png)

## How to combine databases

1. Click **Combine**, add two or more files, choose what happens to same-named tables and duplicate keys, then **Combine**.

![Combine databases](/wiki/shots/db-browser-combine.png)

## How to include a -wal file

Phones and browsers often keep the newest rows in \`name.db-wal\`, outside the database file. Work on copies of both files.

1. Open the \`.db\`. If it is in WAL mode, an amber notice says so.

![Only the rows in the main file are shown](/wiki/shots/db-browser-wal.png)

2. Click **Apply -wal file** and choose the matching log (or drop both files together). The committed frames are replayed into an in-memory copy. Your files are not touched.

![The rows that were only in the WAL are now present](/wiki/shots/db-browser-wal-applied.png)

## How to look for deleted rows

1. Open the **Recover** tab and press **Scan for deleted rows**. It reads freelist pages, unused space in table pages and freeblocks. Results can be exported as CSV.

![Three rows deleted from the example, still in the file](/wiki/shots/db-browser-recover.png)

Every hit is a lead, not proof: it may be an old copy of a row, and a table marked "guessed" was matched by column types only.

## Pragmas

The **Pragmas** tab reads and sets SQLite settings and shows which optional features this engine has. Entries marked "file" are stored in the database; the rest last for this session.

![Pragma editor and engine features](/wiki/shots/db-browser-pragmas.png)

## Endpoint mode

1. Switch to **Endpoint**. Pick a preset (PostgREST, CouchDB, Elasticsearch, Datasette) or type a URL, add headers, a Bearer or Basic login and a body, then **Query**. **Load example** shows a made-up reply without sending anything.

![An example reply shown as a table, 200 rows per page, with CSV and JSON download](/wiki/shots/db-browser-endpoint.png)

> Only query endpoints you own or are authorised to access. Anything in the headers or login is sent to the target, and to your proxy if you use one.

## Panels and controls

| Part | What it does |
|---|---|
| Schema tree | Tables and views with row counts, indexes, triggers; filter box; attached databases |
| Structure | Columns, constraints, DDL, diagram, schema editors |
| Browse Data | Paged grid (50 to 1000 rows), sort, filter, edit, plot, save filter as view |
| Execute SQL | Tabs, autocomplete, run, plan, history, results |
| Recover | Deleted-record search |
| Tools menu | Integrity and foreign-key checks, Optimize, VACUUM, Close |
| SQL Log | Every statement the tool ran |
| Info bar | File name, size, page size and count, encoding, saved lamp, SQLite version |

The layout stacks in narrow windows.

![Narrow window](/wiki/shots/db-browser-narrow-data.png)

## Limits

- The whole file is held in memory. Files of 250 MB or more ask before loading and very large ones can crash the tab; use the \`sqlite3\` command line for those.
- One WAL file can be applied; rollback \`-journal\` files are not replayed.
- Deleted rows cannot be found after VACUUM, when secure_delete was on, when their space was reused, or when a record is longer than a page. Freed space inside a page often loses the start of the record, so only some rows survive.
- No encrypted (SQLCipher) databases and no loadable extensions. This engine has JSON and FTS3/4, but not FTS5 or R-Tree.
- Changes to attached databases are not covered by Write Changes or Revert; use the save-copy button in the tree.

## Troubleshooting

| Symptom | What to do |
|---|---|
| "not a valid SQLite database" | The file is encrypted, truncated or another format |
| Newest rows are missing | Apply the -wal file |
| "Page size mismatch" or "no committed transaction" | The -wal belongs to another copy, or was already checkpointed |
| Grid is read-only | Views, read-only mode, or a WITHOUT ROWID table without a usable key |
| Write Changes downloads a file | The browser has no File System Access API, or the file was not opened with the picker |
| Endpoint says request failed | Usually CORS: set a proxy in the proxy bar |
`,
  },
];
