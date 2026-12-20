# Phase 7 API regression test: request ids and metrics, readiness, idempotency keys, keyset pagination, feature flags,
# admin console (users, roles, audit), support tickets, data export and account deletion.
#   powershell -File scripts\create-test-accounts.ps1
#   powershell -File scripts\smoke-phase7.ps1
param([string]$Base = 'http://localhost/api')

$script:pass = 0; $script:fail = 0; $script:failures = @()
$password = 'Test@12345'
$run = Get-Date -Format 'HHmmss'
$started = (Get-Date).ToUniversalTime().ToString('o')

function Api($method, $path, $token = $null, $body = $null, $extra = @{}) {
  for ($try = 0; $try -lt 3; $try++) {
    Start-Sleep -Milliseconds 700 # stay under the global 100 req/min rate limit
    $headers = @{}
    if ($token) { $headers['Authorization'] = "Bearer $token" }
    foreach ($k in $extra.Keys) { $headers[$k] = $extra[$k] }
    try {
      $args = @{ Uri = "$Base$path"; Method = $method; Headers = $headers; UseBasicParsing = $true }
      if ($null -ne $body) { $args.ContentType = 'application/json'; $args.Body = ($body | ConvertTo-Json -Depth 8 -Compress) }
      $r = Invoke-WebRequest @args
      $json = $null; try { $json = $r.Content | ConvertFrom-Json } catch {}
      return [pscustomobject]@{ Status = [int]$r.StatusCode; Json = $json; Raw = $r.Content; Headers = $r.Headers }
    } catch {
      $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
      if ($code -eq 429) { Start-Sleep -Seconds 12; continue }
      $raw = ''; $hdr = @{}; $json = $null
      if ($_.Exception.Response) {
        try { $hdr = $_.Exception.Response.Headers } catch {}
        $raw = [string]$_.ErrorDetails.Message
        try { $json = $raw | ConvertFrom-Json } catch {}
      }
      return [pscustomobject]@{ Status = $code; Json = $json; Raw = $raw; Headers = $hdr }
    }
  }
  return [pscustomobject]@{ Status = 429; Json = $null; Raw = ''; Headers = @{} }
}

function Multi($path, $token, $fields) {
  Start-Sleep -Milliseconds 700
  $out = Join-Path $env:TEMP "smoke7-$([guid]::NewGuid()).json"
  $curlArgs = @('-s', '-o', $out, '-w', '%{http_code}', '-X', 'POST', "$Base$path", '-H', "Authorization: Bearer $token")
  foreach ($k in $fields.Keys) { $curlArgs += @('-F', ('{0}={1}' -f $k, ($fields[$k] -replace '"', '\"'))) }
  $status = [int](& curl.exe @curlArgs)
  $json = $null; if (Test-Path $out) { try { $json = Get-Content $out -Raw | ConvertFrom-Json } catch {}; Remove-Item $out -Force }
  [pscustomobject]@{ Status = $status; Json = $json }
}

function Sql($query) { docker compose exec -T postgres psql -U scapp -d social_commerce -t -A -c $query }
function Check($name, $cond, $detail = '') {
  if ($cond) { $script:pass++; Write-Host "  PASS  $name" -ForegroundColor Green }
  else { $script:fail++; $script:failures += $name; Write-Host "  FAIL  $name $detail" -ForegroundColor Red }
}
function Section($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function D($v) { [math]::Round([double]$v, 2) }
function Login($u, $p = $password) { Api Post '/auth/login' $null @{ identifier = $u; password = $p } }
function Register($u) {
  Api Post '/auth/register' $null @{ email = "$u@example.com"; username = $u; password = $password; displayName = "Smoke $u"; profileType = 'personal' }
}
function Flag($key, $enabled) { Api Put "/admin/flags/$key" $tok.admin @{ enabled = $enabled } }

Sql "DELETE FROM feature_flags; UPDATE users SET pro_until = NULL WHERE username LIKE 'test\_%'; DELETE FROM support_messages WHERE ticket_id IN (SELECT id FROM support_tickets WHERE user_id IN (SELECT id FROM users WHERE username LIKE 'test\_%')); DELETE FROM support_tickets WHERE user_id IN (SELECT id FROM users WHERE username LIKE 'test\_%');" | Out-Null

Section 'Setup'
$tok = @{}; $id = @{}
foreach ($n in 'alice', 'bob', 'carol', 'dave', 'admin') {
  $r = Login "test_$n"
  $tok[$n] = $r.Json.data.tokens.accessToken; $id[$n] = $r.Json.data.user.id
  Check "login test_$n" ([bool]$tok[$n])
}
$bizId = (Api Get '/business/profile/me' $tok.carol).Json.data.id
$prod = (Multi "/business/profile/$bizId/products" $tok.carol @{ name = "Idem Widget $run"; type = 'physical'; price = '20.00'; stockQuantity = '500' }).Json.data.id
Check 'carol has a business and a product' ([bool]$bizId -and [bool]$prod)
$u1 = "smk7a$run"; $u2 = "smk7b$run"
Check "register fresh user $u1" ((Register $u1).Status -in 200, 201)
Check "register fresh user $u2" ((Register $u2).Status -in 200, 201)
$t1 = (Login $u1).Json.data; $t2 = (Login $u2).Json.data
$tok.u1 = $t1.tokens.accessToken; $id.u1 = $t1.user.id; $tok.u2 = $t2.tokens.accessToken; $id.u2 = $t2.user.id

Section 'Request ids, readiness and metrics'
$rdy = Api Get '/ops/ready'
Check 'the readiness probe reports the database and Redis as ok' ($rdy.Status -eq 200 -and $rdy.Json.data.checks.postgres -eq 'ok' -and $rdy.Json.data.checks.redis -eq 'ok')
$h1 = Api Get '/flags'
Check 'every response carries an X-Request-Id' ([bool]$h1.Headers['X-Request-Id'])
$mine = "smoke-req-$run"
Check 'a caller-supplied request id is echoed back' ((Api Get '/flags' $null $null @{ 'X-Request-Id' = $mine }).Headers['X-Request-Id'] -eq $mine)
Check 'an unsafe request id is replaced' ((Api Get '/flags' $null $null @{ 'X-Request-Id' = 'bad id with spaces!' }).Headers['X-Request-Id'] -match '^[0-9a-f-]{36}$')
$er = Api Get '/users/does-not-exist-route' $tok.alice $null @{ 'X-Request-Id' = "err-req-$run" }
Check 'error responses include the request id for support and logs' ($er.Status -ge 400 -and $er.Json.requestId -eq "err-req-$run")
Check 'metrics are admin only (403)' ((Api Get '/ops/metrics' $tok.alice).Status -eq 403)
Check 'metrics need a login (401)' ((Api Get '/ops/metrics').Status -eq 401)
$m1 = Api Get '/ops/metrics' $tok.admin
Check 'admin reads Prometheus metrics' ($m1.Status -eq 200 -and $m1.Raw -match 'http_requests_total\{' -and $m1.Raw -match 'http_request_duration_seconds_bucket' -and $m1.Raw -match 'process_uptime_seconds')
Check 'routes are recorded by pattern, not by raw URL' ($m1.Raw -match 'route="/api/ops/ready"' -and $m1.Raw -notmatch [regex]::Escape($id.alice))
$null = Api Get '/ops/ready'; $null = Api Get '/ops/ready'
$count = { param($raw) $m = [regex]::Match($raw, 'http_requests_total\{method="GET",route="/api/ops/ready",status="200"\} (\d+)'); if ($m.Success) { [int]$m.Groups[1].Value } else { 0 } }
$m2 = Api Get '/ops/metrics' $tok.admin
Check 'counters increase with traffic' ((& $count $m2.Raw) -ge (& $count $m1.Raw) + 2)

Section 'Idempotency keys'
$k = "smoke-$run-a"
$items = @(@{ productId = $prod; quantity = 1 })
$o1 = Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = $items } @{ 'Idempotency-Key' = $k }
$o2 = Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = $items } @{ 'Idempotency-Key' = $k }
Check 'the first call creates the order' ($o1.Status -eq 201 -and $o1.Json.data.order.id)
Check 'a retry with the same key returns the same order' ($o2.Status -eq 201 -and $o2.Json.data.order.id -eq $o1.Json.data.order.id)
Check 'the retry is marked as a replay' ($o2.Headers['Idempotent-Replayed'] -eq 'true' -and -not $o1.Headers['Idempotent-Replayed'])
Check 'only one order exists for the key' ([int](Sql "SELECT count(*) FROM orders WHERE customer_id = '$($id.alice)' AND created_at >= '$started';") -eq 1)
Check 'the same key with a different request is refused (422)' ((Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @(@{ productId = $prod; quantity = 2 }) } @{ 'Idempotency-Key' = $k }).Status -eq 422)
$o3 = Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = $items } @{ 'Idempotency-Key' = "smoke-$run-b" }
Check 'a different key creates a different order' ($o3.Json.data.order.id -and $o3.Json.data.order.id -ne $o1.Json.data.order.id)
Check "another member can use the same key independently" ((Api Post '/commerce/orders' $tok.bob @{ businessId = $bizId; items = $items } @{ 'Idempotency-Key' = $k }).Json.data.order.id -ne $o1.Json.data.order.id)
Check 'a key that is too short is refused (400)' ((Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = $items } @{ 'Idempotency-Key' = 'abc' }).Status -eq 400)
$n1 = Api Post '/commerce/orders' $tok.dave @{ businessId = $bizId; items = $items }
$n2 = Api Post '/commerce/orders' $tok.dave @{ businessId = $bizId; items = $items }
Check 'without a key every call creates an order, as before' ($n1.Json.data.order.id -ne $n2.Json.data.order.id)
$bad = Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @() } @{ 'Idempotency-Key' = "smoke-$run-c" }
$fix = Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = $items } @{ 'Idempotency-Key' = "smoke-$run-c" }
Check 'a failed attempt does not use up the key' ($bad.Status -eq 400 -and $fix.Status -eq 201)
$before = [double](Api Get '/ads/wallet' $tok.carol).Json.data.balanceUsd
$jobs = 1..2 | ForEach-Object {
  Start-Job -ArgumentList $Base, $tok.carol, $run -ScriptBlock {
    param($base, $token, $run)
    try {
      $r = Invoke-WebRequest "$base/ads/wallet/topup" -Method Post -UseBasicParsing -Headers @{ Authorization = "Bearer $token"; 'Idempotency-Key' = "smoke-race-$run" } -ContentType 'application/json' -Body '{"amountUsd":10}'
      [int]$r.StatusCode
    } catch { [int]$_.Exception.Response.StatusCode }
  }
}
$codes = $jobs | Wait-Job | Receive-Job
$jobs | Remove-Job
$after = [double](Api Get '/ads/wallet' $tok.carol).Json.data.balanceUsd
Check 'two simultaneous top-ups with one key credit the wallet once' ((D ($after - $before)) -eq 10 -and (@($codes | Where-Object { $_ -in 200, 201 }).Count -ge 1)) "(codes $($codes -join ','), delta $($after - $before))"
$tipKey = "smoke-$run-tip"
$tp1 = Api Post '/commerce/tips' $tok.bob @{ recipientId = $id.carol; amount = 2 } @{ 'Idempotency-Key' = $tipKey }
$tp2 = Api Post '/commerce/tips' $tok.bob @{ recipientId = $id.carol; amount = 2 } @{ 'Idempotency-Key' = $tipKey }
Check 'a retried tip is one tip' ($tp1.Status -in 200, 201 -and $tp2.Headers['Idempotent-Replayed'] -eq 'true' -and $tp1.Json.data.tip.id -and $tp1.Json.data.tip.id -eq $tp2.Json.data.tip.id) "($($tp1.Status) $($tp2.Status))"
Sql "UPDATE ad_wallets SET balance_usd = 0 WHERE user_id = '$($id.carol)';" | Out-Null

Section 'Keyset pagination'
foreach ($i in 1..4) { $null = Multi '/posts' $tok.dave @{ type = 'text'; caption = "Cursor post $i smoke7 $run" } }
$p1 = Api Get '/feed/discover?paging=cursor&limit=3' $tok.alice
$ids1 = @($p1.Json.data | ForEach-Object { $_.id })
Check 'the first cursor page returns the requested size and a next cursor' ($ids1.Count -eq 3 -and $p1.Json.meta.hasNext -eq $true -and [bool]$p1.Json.meta.nextCursor)
Check 'the response has no total (nothing to count)' ($null -eq $p1.Json.meta.total)
$stamps = @($p1.Json.data | ForEach-Object { [datetime]$_.createdAt })
Check 'posts are newest first' ($stamps[0] -ge $stamps[1] -and $stamps[1] -ge $stamps[2])
$cur = $p1.Json.meta.nextCursor
$offPage1 = @((Api Get '/feed/discover?limit=3&page=1' $tok.alice).Json.data | ForEach-Object { $_.id })
$null = Multi '/posts' $tok.dave @{ type = 'text'; caption = "Late post smoke7 $run" }
$p2 = Api Get "/feed/discover?paging=cursor&limit=3&cursor=$cur" $tok.alice
$ids2 = @($p2.Json.data | ForEach-Object { $_.id })
Check 'after a new post arrives, the next cursor page repeats nothing' ($ids2.Count -eq 3 -and (@($ids2 | Where-Object { $ids1 -contains $_ }).Count -eq 0))
Check 'and the new post does not appear in the middle of the scroll' (-not ($p2.Json.data | Where-Object { $_.caption -like "Late post smoke7 $run" }))
$offPage2 = @((Api Get '/feed/discover?limit=3&page=2' $tok.alice).Json.data | ForEach-Object { $_.id })
Check 'offset paging in the same situation repeats a post (why cursors exist)' (@($offPage2 | Where-Object { $offPage1 -contains $_ }).Count -ge 1)
$seen = @($ids1 + $ids2); $next = $p2.Json.meta.nextCursor
for ($i = 0; $i -lt 3 -and $next; $i++) { $pg = Api Get "/feed/discover?paging=cursor&limit=20&cursor=$next" $tok.alice; $seen += @($pg.Json.data | ForEach-Object { $_.id }); $next = $pg.Json.meta.nextCursor }
Check 'walking several pages never repeats a post' ((@($seen | Select-Object -Unique).Count) -eq $seen.Count)
Check 'a garbage cursor is refused (400)' ((Api Get '/feed/discover?paging=cursor&cursor=not-a-cursor' $tok.alice).Status -eq 400)
$tampered = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("2026-01-01T00:00:00Z|not-a-uuid")).Replace('+', '-').Replace('/', '_').TrimEnd('=')
Check 'a tampered cursor is refused (400)' ((Api Get "/feed/discover?paging=cursor&cursor=$tampered" $tok.alice).Status -eq 400)
Check 'an unknown paging mode is refused (400)' ((Api Get '/feed/discover?paging=magic' $tok.alice).Status -eq 400)
$homeFeed = Api Get '/feed/home?paging=cursor&limit=2' $tok.dave
Check 'the home feed supports cursors too' ($homeFeed.Status -eq 200 -and @($homeFeed.Json.data).Count -le 2 -and $null -ne $homeFeed.Json.meta.limit)
Check 'offset paging still works unchanged' ($null -ne (Api Get '/feed/discover?page=1&limit=2' $tok.alice).Json.meta.total)

Section 'Feature flags and kill switches'
Check 'the flag list is public and everything is on by default' (($f = (Api Get '/flags').Json.data).checkout -eq $true -and $f.ads -eq $true -and $f.signups -eq $true)
Check 'only admins can change a flag (403)' ((Api Put '/admin/flags/checkout' $tok.alice @{ enabled = $false }).Status -eq 403)
Check 'an unknown flag is refused (404)' ((Api Put '/admin/flags/world-peace' $tok.admin @{ enabled = $false }).Status -eq 404)
Check 'a non-boolean value is refused (400)' ((Api Put '/admin/flags/checkout' $tok.admin @{ enabled = 'maybe' }).Status -eq 400)
Check 'admin switches checkout off' (((Flag 'checkout' $false).Json.data | Where-Object { $_.key -eq 'checkout' }).enabled -eq $false)
$off = Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = $items }
Check 'orders are refused while checkout is off (503)' ($off.Status -eq 503 -and $off.Json.message -like '*Checkout*')
Check 'bookings are refused too (503)' ((Api Post '/commerce/bookings' $tok.alice @{ productId = $prod; scheduledAt = (Get-Date).AddDays(1).ToUniversalTime().ToString('o') }).Status -eq 503)
Check 'the public flag list shows it' ((Api Get '/flags').Json.data.checkout -eq $false)
Check 'browsing still works while checkout is off' ((Api Get "/business/profile/$bizId/products" $tok.alice).Status -eq 200)
$null = Flag 'checkout' $true
Check 'switching it back on restores ordering' ((Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = $items }).Status -eq 201)
$null = Flag 'signups' $false
Check 'sign-ups are refused while paused (503)' ((Register "smk7c$run").Status -eq 503)
$null = Flag 'signups' $true
Check 'and open again afterwards' ((Register "smk7c$run").Status -in 200, 201)
$null = Flag 'ads' $false
Check 'with ads switched off nobody is served one' ((Api Get '/ads/serve?placement=home' $tok.alice).Json.data.ad -eq $null)
$null = Flag 'ads' $true
Check 'flag changes are audited' ([int](Sql "SELECT count(*) FROM audit_logs WHERE action = 'ADMIN_SET_FLAG' AND actor_id = '$($id.admin)';") -ge 5)

Section 'Admin console: users, roles, audit'
Check 'user search is admin only (403)' ((Api Get '/admin/users' $tok.alice).Status -eq 403)
$s = (Api Get '/admin/users?q=test_carol' $tok.admin).Json
Check 'admin finds an account by username' (@($s.data).Count -eq 1 -and $s.data[0].username -eq 'test_carol' -and $s.meta.total -eq 1)
Check 'the list never exposes password data' ((Api Get '/admin/users?limit=5' $tok.admin).Raw -notmatch 'passwordHash|password_hash|refreshToken')
Check 'LIKE wildcards in the search are literal' (@((Api Get '/admin/users?q=%25' $tok.admin).Json.data).Count -eq 0)
Check 'filtering by role works' ([bool]((Api Get '/admin/users?role=admin&limit=50' $tok.admin).Json.data | Where-Object { $_.username -eq 'test_admin' }))
Check 'an invalid filter is refused (400)' ((Api Get '/admin/users?status=nonsense' $tok.admin).Status -eq 400)
$d = (Api Get "/admin/users/$($id.u1)" $tok.admin).Json.data
Check 'the detail view shows activity counts' ($d.username -eq $u1 -and $null -ne $d.counts.posts)
Check 'a suspension needs a real reason (400)' ((Api Post "/admin/users/$($id.u1)/suspend" $tok.admin @{ reason = 'no' }).Status -eq 400)
Check 'admin cannot suspend themselves (400)' ((Api Post "/admin/users/$($id.admin)/suspend" $tok.admin @{ reason = 'testing self suspend' }).Status -eq 400)
Check 'admin suspends a user' ((Api Post "/admin/users/$($id.u1)/suspend" $tok.admin @{ reason = 'smoke test abuse report' }).Json.data.status -eq 'suspended')
Check 'a suspended user is signed out at once (401)' ((Api Get '/users/me' $tok.u1).Status -eq 401)
Check 'and cannot log in again' ((Login $u1).Status -in 401, 403)
Check 'the suspension is audited with its reason' ([int](Sql "SELECT count(*) FROM audit_logs WHERE action = 'ADMIN_SUSPEND_USER' AND entity_id = '$($id.u1)' AND metadata->>'reason' = 'smoke test abuse report';") -eq 1)
Check 'admin lifts the suspension' ((Api Post "/admin/users/$($id.u1)/reactivate" $tok.admin).Json.data.status -eq 'active')
Check 'lifting it twice is refused (400)' ((Api Post "/admin/users/$($id.u1)/reactivate" $tok.admin).Status -eq 400)
$tok.u1 = (Login $u1).Json.data.tokens.accessToken
Check 'the user can log in again' ([bool]$tok.u1)
Sql "UPDATE users SET role = 'admin' WHERE id = '$($id.u2)';" | Out-Null
Check 'one admin cannot suspend another (403)' ((Api Post "/admin/users/$($id.u2)/suspend" $tok.admin @{ reason = 'testing admin protection' }).Status -eq 403)
Sql "UPDATE users SET role = 'user' WHERE id = '$($id.u2)';" | Out-Null
Check 'an invalid role is refused (400)' ((Api Patch "/admin/users/$($id.u1)/role" $tok.admin @{ role = 'superuser' }).Status -eq 400)
Check 'admin cannot change their own role (400)' ((Api Patch "/admin/users/$($id.admin)/role" $tok.admin @{ role = 'user' }).Status -eq 400)
Check 'admin makes a moderator' ((Api Patch "/admin/users/$($id.u1)/role" $tok.admin @{ role = 'moderator' }).Json.data.role -eq 'moderator')
$tok.u1 = (Login $u1).Json.data.tokens.accessToken
Check 'a moderator can open the support queue' ((Api Get '/support/admin/tickets' $tok.u1).Status -eq 200)
Check 'but not the admin console (403)' ((Api Get '/admin/users' $tok.u1).Status -eq 403)
$au = Api Get '/admin/audit?action=ADMIN_SUSPEND_USER&limit=5' $tok.admin
Check 'admin reads the audit trail with filters' ($au.Status -eq 200 -and @($au.Json.data).Count -ge 1 -and $au.Json.data[0].metadata.reason)
Check 'the audit trail is admin only (403)' ((Api Get '/admin/audit' $tok.alice).Status -eq 403)

Section 'Support tickets'
Check 'a too-short subject is refused (400)' ((Api Post '/support/tickets' $tok.alice @{ subject = 'Hi'; category = 'orders'; body = 'This is a long enough message' }).Status -eq 400)
Check 'an unknown category is refused (400)' ((Api Post '/support/tickets' $tok.alice @{ subject = 'Where is my order'; category = 'gossip'; body = 'This is a long enough message' }).Status -eq 400)
$ta = Api Post '/support/tickets' $tok.alice @{ subject = "Order help $run"; category = 'orders'; body = 'My order has not arrived yet, please check.' }
$tc = Api Post '/support/tickets' $tok.carol @{ subject = "Payout question $run"; category = 'payments'; body = 'When will my payout be released?' }
Check 'a normal member gets a 24 hour target' ($ta.Status -in 200, 201 -and $ta.Json.data.priority -eq 'normal' -and $ta.Json.data.slaTargetHours -eq 24 -and $ta.Json.data.status -eq 'open')
Check 'a business account is marked priority with a 4 hour target' ($tc.Json.data.priority -eq 'priority' -and $tc.Json.data.slaTargetHours -eq 4)
$taId = $ta.Json.data.id; $tcId = $tc.Json.data.id
$queue = @((Api Get '/support/admin/tickets?status=open' $tok.admin).Json.data | ForEach-Object { $_.id })
Check 'staff see priority accounts first' ($queue.IndexOf($tcId) -ge 0 -and $queue.IndexOf($taId) -ge 0 -and $queue.IndexOf($tcId) -lt $queue.IndexOf($taId))
Check 'members cannot open the staff queue (403)' ((Api Get '/support/admin/tickets' $tok.alice).Status -eq 403)
Check "members cannot read other people's tickets (404)" ((Api Get "/support/tickets/$tcId" $tok.alice).Status -eq 404)
Check 'members list only their own tickets' (-not ((Api Get '/support/tickets' $tok.alice).Json.data | Where-Object { $_.id -eq $tcId }))
Sql "UPDATE support_tickets SET last_message_at = now() - interval '30 hours' WHERE id = '$taId'; UPDATE support_tickets SET last_message_at = now() - interval '2 hours' WHERE id = '$tcId';" | Out-Null
$late = (Api Get '/support/admin/tickets?status=open' $tok.admin).Json.data
Check 'tickets past their target are flagged overdue' (($late | Where-Object { $_.id -eq $taId }).overdue -eq $true -and ($late | Where-Object { $_.id -eq $tcId }).overdue -eq $false)
$sr = Api Post "/support/admin/tickets/$taId/reply" $tok.admin @{ body = 'We are checking with the courier.' }
Check 'staff reply and the ticket waits on the member' ($sr.Json.data.status -eq 'pending' -and @($sr.Json.data.messages).Count -eq 2 -and $sr.Json.data.messages[1].isStaff -eq $true)
Start-Sleep -Seconds 2
Check 'the member is notified of the reply' ([bool]((Api Get '/notifications?limit=20' $tok.alice).Json.data | Where-Object { $_.message -like 'Support replied*' }))
$mr = Api Post "/support/tickets/$taId/messages" $tok.alice @{ body = 'Thanks, I will wait.' }
Check 'a member reply puts it back in the queue' ($mr.Json.data.status -eq 'open' -and @($mr.Json.data.messages).Count -eq 3)
Check 'staff can mark it solved' ((Api Post "/support/admin/tickets/$taId/reply" $tok.admin @{ body = 'Delivered today.'; status = 'solved' }).Json.data.status -eq 'solved')
Check 'a new message reopens a solved ticket' ((Api Post "/support/tickets/$taId/messages" $tok.alice @{ body = 'It arrived, thank you.' }).Json.data.status -eq 'open')
Check 'a member can close their own ticket' ((Api Post "/support/tickets/$taId/close" $tok.alice).Json.data.status -eq 'solved')
Check 'a moderator can reply too' ((Api Post "/support/admin/tickets/$tcId/reply" $tok.u1 @{ body = 'Payouts are released after delivery.' }).Status -eq 200)
$made = @(); foreach ($i in 1..5) { $made += (Api Post '/support/tickets' $tok.bob @{ subject = "Bob ticket $i $run"; category = 'other'; body = 'Testing the ticket limit now.' }).Status }
Check 'five open tickets are allowed' (@($made | Where-Object { $_ -in 200, 201 }).Count -eq 5)
Check 'a sixth is refused (400)' ((Api Post '/support/tickets' $tok.bob @{ subject = "Bob ticket 6 $run"; category = 'other'; body = 'Testing the ticket limit now.' }).Status -eq 400)

Section 'Data export'
$null = Multi '/posts' $tok.u2 @{ type = 'text'; caption = "My own post smoke7 $run" }
$followCount0 = [int](Sql "SELECT followers_count FROM users WHERE id = '$($id.alice)';")
$null = Api Post "/social/follow/$($id.alice)" $tok.u2
Check 'following alice raised her follower count' ([int](Sql "SELECT followers_count FROM users WHERE id = '$($id.alice)';") -eq $followCount0 + 1)
$ex = Api Get '/privacy/export' $tok.u2
Check 'the export is a JSON download' ($ex.Status -eq 200 -and $ex.Headers['Content-Disposition'] -like 'attachment*my-data*.json*')
Check 'it holds the account, posts and who they follow' ($ex.Json.account.email -eq "$u2@example.com" -and @($ex.Json.posts).Count -ge 1 -and @($ex.Json.following).Count -eq 1)
Check 'it never contains password hashes or tokens' ($ex.Raw -notmatch 'passwordHash|refreshTokenHash|\$2[aby]\$')
Check 'the export is audited' ([int](Sql "SELECT count(*) FROM audit_logs WHERE action = 'DATA_EXPORT' AND actor_id = '$($id.u2)';") -eq 1)
Check 'the export needs a login (401)' ((Api Get '/privacy/export').Status -eq 401)

Section 'Account deletion'
Check 'a wrong password is refused (403)' ((Api Delete '/privacy/account' $tok.u2 @{ password = 'Wrong@12345'; confirm = 'DELETE' }).Status -eq 403)
Check 'the confirmation word is required (400)' ((Api Delete '/privacy/account' $tok.u2 @{ password = $password }).Status -eq 400)
Check 'lower case confirmation is refused (400)' ((Api Delete '/privacy/account' $tok.u2 @{ password = $password; confirm = 'delete' }).Status -eq 400)
$ord = (Api Post '/commerce/orders' $tok.u2 @{ businessId = $bizId; items = $items }).Json.data.order
Check 'the member buys something' ((Api Post "/commerce/orders/$($ord.id)/confirm" $tok.u2).Json.data.status -eq 'paid')
Check 'an order in progress blocks deletion (409)' ((Api Delete '/privacy/account' $tok.u2 @{ password = $password; confirm = 'DELETE' }).Status -eq 409)
$null = Api Patch "/commerce/orders/$($ord.id)/status" $tok.u2 @{ status = 'cancelled' }
$null = Api Post '/ads/wallet/topup' $tok.u2 @{ amountUsd = 5 }
Check 'money left in the ad wallet blocks deletion (409)' ((Api Delete '/privacy/account' $tok.u2 @{ password = $password; confirm = 'DELETE' }).Status -eq 409)
Sql "UPDATE ad_wallets SET balance_usd = 0 WHERE user_id = '$($id.u2)';" | Out-Null
$del = Api Delete '/privacy/account' $tok.u2 @{ password = $password; confirm = 'DELETE' }
Check 'with everything settled the account is deleted' ($del.Status -eq 200 -and $del.Json.data.deleted -eq $true)
Check 'the old session stops working (401)' ((Api Get '/users/me' $tok.u2).Status -eq 401)
Check 'the member cannot log in any more' ((Login $u2).Status -in 401, 403)
$row = (Sql "SELECT email || '|' || username || '|' || display_name || '|' || COALESCE(phone, '') || '|' || COALESCE(bio, '') FROM users WHERE id = '$($id.u2)';")
Check 'personal details are erased' ($row -like 'deleted+*@deleted.invalid|deleted_*|Deleted user||')
Check 'the original email is gone from the record' ($row -notmatch $u2)
Check 'their posts are removed' ([int](Sql "SELECT count(*) FROM posts WHERE user_id = '$($id.u2)' AND deleted_at IS NULL;") -eq 0)
Check 'their follow links are removed and counts corrected' ([int](Sql "SELECT count(*) FROM follows WHERE follower_id = '$($id.u2)';") -eq 0 -and [int](Sql "SELECT followers_count FROM users WHERE id = '$($id.alice)';") -eq $followCount0)
Check 'order records are kept for accounting' ([int](Sql "SELECT count(*) FROM orders WHERE customer_id = '$($id.u2)';") -ge 1)
Check 'the deletion is audited' ([int](Sql "SELECT count(*) FROM audit_logs WHERE action = 'ACCOUNT_DELETED' AND actor_id = '$($id.u2)';") -eq 1)
Check 'the same email and username can be registered again' ((Register $u2).Status -in 200, 201)

Sql "DELETE FROM feature_flags; UPDATE ad_wallets SET balance_usd = 0 WHERE user_id = '$($id.carol)'; UPDATE users SET deleted_at = now() WHERE username LIKE 'smk7%' AND deleted_at IS NULL; UPDATE orders SET status = 'cancelled' WHERE customer_id IN (SELECT id FROM users WHERE username LIKE 'test\_%') AND status = 'payment_pending';" | Out-Null

Write-Host "`n==== $($script:pass) passed, $($script:fail) failed ====" -ForegroundColor $(if ($script:fail) { 'Red' } else { 'Green' })
if ($script:fail) { $script:failures | ForEach-Object { Write-Host " - $_" -ForegroundColor Red }; exit 1 }
