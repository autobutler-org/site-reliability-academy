### Three tools, one question each

A request crosses the same hops every time: a DNS lookup, a TCP connection, a TLS handshake, then
an HTTP request that the edge, the load balancer and `web` pass along. Three commands let you ask
each hop a question from your own terminal. In the scenarios below you pick them from menus and
read real-looking output; these notes are how you would run them yourself, and what to read first.

Inkwell is made up, so `inkwell.example` does not resolve. Try each command against a site you use.

#### `dig`: where does this name point?

```text
$ dig inkwell.example

;; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 41213
;; ANSWER SECTION:
inkwell.example.    1712    IN    A    203.0.113.10
inkwell.example.    1712    IN    A    203.0.113.11

;; SERVER: 198.51.100.53#53(198.51.100.53) (UDP)
```

1. Read `status` first. `NOERROR` means the resolver answered. `NXDOMAIN` means the name does not
   exist. `SERVFAIL` means this resolver could not get an answer at all.
2. Read the `ANSWER SECTION`: the addresses the name points to. Check them against the addresses
   you expect. A lookup that succeeds with the wrong address looks healthy here and fails one step
   later, at the connection.
3. The number before `IN` is the TTL: how many more seconds this resolver will keep the answer
   before asking again. A changed record reaches each resolver only when its copy runs out, so a
   DNS change arrives, and is undone, over one TTL.
4. `SERVER` is the resolver that answered. Different resolvers can hold different answers at the
   same moment. `dig @9.9.9.9 inkwell.example` asks a specific one.

#### `curl -v`: how far does a request get?

```text
$ curl -v --connect-timeout 10 -w '@timing' https://inkwell.example/pricing
* Host inkwell.example:443 was resolved.
* IPv4: 203.0.113.10, 203.0.113.11
*   Trying 203.0.113.10:443...
* Connected to inkwell.example (203.0.113.10) port 443
* SSL connection using TLSv1.3 / TLS_AES_256_GCM_SHA384
*  SSL certificate verify ok.
> GET /pricing HTTP/2
< HTTP/2 200
< server: inkwell-edge
< age: 1800
< x-cache: HIT
time: lookup 0.021s  connect 0.035s  handshake 0.066s  first byte 0.071s  total 0.073s
```

Lines starting with `*` are curl talking about the connection, `>` is what it sent and `<` is what
came back. Read it top to bottom as the path:

1. **Lookup.** `was resolved` and the addresses. If it stops here, curl says
   `(6) Could not resolve host`.
2. **Connect.** `Trying` then `Connected`. If nothing answers at that address, curl waits and says
   `(28) Connection timed out`. `--connect-timeout 10` makes it give up after ten seconds.
3. **Handshake.** The TLS lines. A certificate the client will not accept ends here with
   `(60) SSL certificate problem` and the reason.
4. **Response.** The status line, then headers. `server` names who wrote this response: an error
   page from the load balancer and one from the app are different failures. `x-cache` and `age` say
   whether a cache answered and how many seconds old its copy is.

The last line is not part of `-v`. It comes from `-w`, which prints timings after the transfer.
Put this in a file called `timing` and pass it as `-w '@timing'`:

```text
time: lookup %{time_namelookup}s  connect %{time_connect}s  handshake %{time_appconnect}s  first byte %{time_starttransfer}s  total %{time_total}s\n
```

Each number counts from the start, so the gap between two of them is the time that step took. A
long gap before `first byte` is the server thinking. A total that lands on a round number, again
and again, is somebody's timeout.

Newer versions of curl word the certificate error differently
(`SSL certificate OpenSSL verify result: certificate has expired (10)`); the code in brackets, 60,
is the same.

#### `openssl s_client`: what certificate does the server show?

```text
$ openssl s_client -connect inkwell.example:443 -servername inkwell.example </dev/null
depth=0 CN=inkwell.example
verify error:num=10:certificate has expired
notAfter=Nov 23 00:00:00 2026 GMT
---
Certificate chain
 0 s:CN=inkwell.example
   i:C=US, O=Example Trust, CN=Example Issuing CA 1
---
Verify return code: 10 (certificate has expired)
```

1. `-connect` is where to connect, and `-servername` is the name to ask for, because one address
   can serve many sites. `</dev/null` makes it exit when the handshake is done.
2. Read the last line first: `Verify return code: 0 (ok)` or a number and a reason.
3. `s:` is the subject, the name the certificate was issued for. `i:` is who issued it. Each
   certificate in the chain should be issued by the next one down the list; a missing link shows as
   `unable to get local issuer certificate`.
4. `notAfter` is the date the certificate stops being valid.
5. If it prints `connect:errno` and no certificate, the problem is before TLS: go back to `dig` and
   `curl -v`.

#### Before you place a failure

Ask who is hit and who is not, what the user's browser said in its own words, and how far a request
gets. The same browser message can come from different hops, so no single one of these settles it.
