# Phase 5 API regression test: consent (opt-in, effective immediately), privacy thresholds, commerce and hashtag
# reports, CSV export, API keys and emailed reports.
# Needs INSIGHTS_MIN_GROUP_SIZE=2 in .env (the local default) and Mailpit on port 8025.
#   powershell -File scripts\create-test-accounts.ps1
#   powershell -File scripts\smoke-phase5.ps1
param([string]$Base = 'http://localhost/api')

$script:pass = 0; $script:fail = 0; $script:failures = @()
$password = 'Test@12345'
$run = Get-Date -Format 'HHmmss'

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
      return [pscustomobject]@{ Status = $code; Json = $null; Raw = ''; Headers = @{} }
    }
  }
  return [pscustomobject]@{ Status = 429; Json = $null; Raw = ''; Headers = @{} }
}

function Multi($path, $token, $fields) {
  Start-Sleep -Milliseconds 700
  $out = Join-Path $env:TEMP "smoke5-$([guid]::NewGuid()).json"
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
function Consent($token, $granted) { Api Put '/market-insights/consent' $token @{ granted = $granted } }
function Post5($token, $caption, $visibility = 'public') { Multi '/posts' $token @{ type = 'text'; caption = $caption; visibility = $visibility } }
function Ord($user, $status, $amount, $daysAgo = 0, $cur = 'USD', $deleted = $false) {
  $del = if ($deleted) { 'now()' } else { 'NULL' }
  Sql "INSERT INTO orders (id, customer_id, business_id, status, subtotal, total_amount, platform_fee, seller_amount, currency, payment_intent_id, items, created_at, deleted_at, version) VALUES (uuid_generate_v4(), (SELECT id FROM users WHERE username = 'test_alice'), (SELECT bp.id FROM business_profiles bp JOIN users u ON u.id = bp.user_id WHERE u.username = '$user'), '$status', $amount, $amount, 0, $amount, '$cur', 'smoke5', '[]'::jsonb, now() - interval '$daysAgo days', $del, 1);" | Out-Null
}
function Mails($to, $subjectLike) {
  $m = (Invoke-RestMethod 'http://localhost:8025/api/v1/messages?limit=200').messages
  # The comma keeps a single match an array so .Count works
  , @($m | Where-Object { $_.Subject -like $subjectLike -and ($_.To | Where-Object { $_.Address -eq $to }) })
}

# Clean slate: consent off, old keys and schedules gone, earlier test posts and orders removed
$testUsers = "(SELECT id FROM users WHERE username LIKE 'test\_%')"
Sql "UPDATE users SET insights_consent = false, insights_consent_at = NULL, insights_consent_version = NULL WHERE username LIKE 'test\_%'; DELETE FROM insight_api_keys WHERE user_id IN $testUsers; DELETE FROM insight_subscriptions WHERE user_id IN $testUsers; DELETE FROM orders WHERE payment_intent_id = 'smoke5'; UPDATE posts SET deleted_at = now() WHERE caption LIKE '%#m5%' AND deleted_at IS NULL; UPDATE users SET location = 'Mumbai, India' WHERE username IN ('test_alice', 'test_bob');" | Out-Null

Section 'Setup'
$tok = @{}; $id = @{}
foreach ($n in 'alice', 'bob', 'carol', 'dave', 'admin') {
  $r = Api Post '/auth/login' $null @{ identifier = "test_$n"; password = $password }
  $tok[$n] = $r.Json.data.tokens.accessToken; $id[$n] = $r.Json.data.user.id
  Check "login test_$n" ([bool]$tok[$n])
}
Sql "UPDATE users SET profile_type = 'personal' WHERE username IN ('test_alice', 'test_bob', 'test_dave', 'test_admin'); UPDATE users SET profile_type = 'business' WHERE username = 'test_carol';" | Out-Null

Section 'Consent'
$c = (Api Get '/market-insights/consent' $tok.alice).Json.data
Check 'sharing is off by default' ($c.insightsSharing -eq $false)
Check 'consent endpoint needs a login (401)' ((Api Get '/market-insights/consent').Status -eq 401)
$meta = (Api Get '/market-insights/meta' $tok.alice).Json.data
Check 'meta reports the minimum group size (needs INSIGHTS_MIN_GROUP_SIZE=2 locally)' ($meta.minGroupSize -eq 2) "(got $($meta.minGroupSize))"
Check 'meta reports the policy version and categories' ([bool]$meta.policyVersion -and $meta.categories -contains 'retail')
Check 'a personal account cannot use reports according to meta' ($meta.canAccess -eq $false)
Check 'consent must be a boolean (400)' ((Api Put '/market-insights/consent' $tok.alice @{ granted = 'maybe' }).Status -eq 400)
$g = (Consent $tok.alice $true).Json.data
Check 'alice opts in' ($g.insightsSharing -eq $true -and [bool]$g.consentedAt -and $g.consentedPolicyVersion -eq $meta.policyVersion)
Check 'opting in is written to the audit log' ([int](Sql "SELECT count(*) FROM audit_logs WHERE action = 'INSIGHTS_CONSENT_GRANTED' AND actor_id = '$($id.alice)';") -ge 1)
$w = (Consent $tok.alice $false).Json.data
Check 'alice withdraws and it is recorded' ($w.insightsSharing -eq $false -and $w.consentedAt -eq $null)
Check 'withdrawal is written to the audit log' ([int](Sql "SELECT count(*) FROM audit_logs WHERE action = 'INSIGHTS_CONSENT_WITHDRAWN' AND actor_id = '$($id.alice)';") -ge 1)
Check 'alice opts in again' ((Consent $tok.alice $true).Json.data.insightsSharing -eq $true)
Check 'bob opts in' ((Consent $tok.bob $true).Json.data.insightsSharing -eq $true)

Section 'Access control'
Check 'a personal account is refused commerce reports (403)' ((Api Get '/market-insights/commerce' $tok.alice).Status -eq 403)
Check 'a personal account is refused hashtag reports (403)' ((Api Get '/market-insights/hashtags' $tok.alice).Status -eq 403)
Check 'a personal account cannot create API keys (403)' ((Api Post '/market-insights/api-keys' $tok.alice @{ name = 'nope' }).Status -eq 403)
Check 'a personal account cannot schedule reports (403)' ((Api Post '/market-insights/subscriptions' $tok.alice @{ report = 'commerce'; frequency = 'weekly' }).Status -eq 403)
Check 'reports need a login (401)' ((Api Get '/market-insights/commerce').Status -eq 401)
Check 'a business account can read reports' ((Api Get '/market-insights/commerce' $tok.carol).Status -eq 200)
Check 'an admin can read reports' ((Api Get '/market-insights/hashtags' $tok.admin).Status -eq 200)
Check 'days below 7 is refused (400)' ((Api Get '/market-insights/commerce?days=3' $tok.carol).Status -eq 400)
Check 'an unknown groupBy is refused (400)' ((Api Get '/market-insights/commerce?groupBy=email' $tok.carol).Status -eq 400)
Check 'an unknown interval is refused (400)' ((Api Get "/market-insights/commerce?interval=day'" $tok.carol).Status -eq 400)

Section 'Hashtag trends and privacy'
# alice and bob consented. carol and dave did not, so nothing they post may appear.
$null = Post5 $tok.alice "Shared one #m5shared$run"
$null = Post5 $tok.bob "Shared two #m5shared$run"
$null = Post5 $tok.carol "Not consenting #m5shared$run"
$null = Post5 $tok.alice "Only me #m5solo$run"
$null = Post5 $tok.carol "Carol and dave #m5nc$run"
$null = Post5 $tok.dave "Dave too #m5nc$run"
$null = Post5 $tok.alice "Public with followers copy #m5fo$run"
$null = Post5 $tok.bob "Followers only #m5fo$run" 'followers'
$null = Post5 $tok.alice "Trend a1 #m5trend$run"
$null = Post5 $tok.alice "Trend a2 #m5trend$run"
$null = Post5 $tok.bob "Trend b1 #m5trend$run"
$null = Post5 $tok.alice "Old a #m5trend$run oldmark$run"
$null = Post5 $tok.bob "Old b #m5trend$run oldmark$run"
Sql "UPDATE posts SET created_at = now() - interval '40 days' WHERE caption LIKE '%oldmark$run%';" | Out-Null
$h = Api Get '/market-insights/hashtags?limit=100' $tok.carol
$rows = @($h.Json.data.rows)
$shared = $rows | Where-Object { $_.tag -eq "m5shared$run" }
Check 'a tag used by two consenting authors is reported' ([bool]$shared)
Check 'only consenting authors are counted (2 posts, 2 authors)' ($shared.posts -eq 2 -and $shared.authors -eq 2)
Check 'a tag from a single author is hidden' (-not ($rows | Where-Object { $_.tag -eq "m5solo$run" }))
Check 'a tag used only by non-consenting authors is hidden' (-not ($rows | Where-Object { $_.tag -eq "m5nc$run" }))
Check "a followers-only post does not count (tag has 1 public author, hidden)" (-not ($rows | Where-Object { $_.tag -eq "m5fo$run" }))
Check 'the report says how many groups were hidden' ($h.Json.data.suppressed.groups -ge 2)
Check 'the report carries no user ids, usernames or emails' ($h.Raw -notmatch $id.alice -and $h.Raw -notmatch 'test_alice' -and $h.Raw -notmatch '@example\.com' -and $h.Raw -notmatch 'userId')
$trend = $rows | Where-Object { $_.tag -eq "m5trend$run" }
Check 'trend: current period counts 3 posts from 2 authors' ($trend.posts -eq 3 -and $trend.authors -eq 2)
Check 'trend: +50% against the previous period' ($trend.changePct -eq 50) "(got $($trend.changePct))"
Check 'limit trims the list' (@((Api Get '/market-insights/hashtags?limit=1' $tok.carol).Json.data.rows).Count -le 1)
Check 'a 7 day window works' ((Api Get '/market-insights/hashtags?days=7&limit=100' $tok.carol).Status -eq 200)
$bobOut = (Consent $tok.bob $false).Json.data
Check 'bob withdraws' ($bobOut.insightsSharing -eq $false)
$rows2 = @((Api Get '/market-insights/hashtags?limit=100' $tok.carol).Json.data.rows)
Check 'withdrawal takes effect immediately (tag drops below the minimum)' (-not ($rows2 | Where-Object { $_.tag -eq "m5shared$run" }))
$null = Consent $tok.bob $true
$city = Api Get '/market-insights/hashtags?limit=100&city=mumbai' $tok.carol
Check 'city filter keeps tags from that city' ([bool](@($city.Json.data.rows) | Where-Object { $_.tag -eq "m5shared$run" }))
Check 'city filter drops other cities' (-not (@((Api Get '/market-insights/hashtags?limit=100&city=nowhereville' $tok.carol).Json.data.rows) | Where-Object { $_.tag -eq "m5shared$run" }))
Check 'LIKE wildcards in the city filter are taken literally' (-not (@((Api Get '/market-insights/hashtags?limit=100&city=%25' $tok.carol).Json.data.rows) | Where-Object { $_.tag -eq "m5shared$run" }))
$csv = Api Get '/market-insights/hashtags?limit=100&format=csv' $tok.carol
Check 'CSV export has the right content type and filename' ($csv.Headers['Content-Type'] -like 'text/csv*' -and $csv.Headers['Content-Disposition'] -like 'attachment*market-hashtags*.csv*')
Check 'CSV has a header and the tag row' ($csv.Raw -match 'hashtag,posts,authors,change_pct_vs_previous' -and $csv.Raw -match "m5shared$run,2,2")
Check 'CSV export is audited' ([int](Sql "SELECT count(*) FROM audit_logs WHERE action = 'INSIGHTS_EXPORT' AND actor_id = '$($id.carol)';") -ge 1)

Section 'Commerce reports'
$s1 = "smk5a$run"; $s2 = "smk5b$run"; $city5 = "smk5city$run"
$sel = @{}
foreach ($u in $s1, $s2) {
  $reg = Api Post '/auth/register' $null @{ email = "$u@example.com"; username = $u; password = $password; displayName = "Seller $u"; profileType = 'business' }
  Check "register fresh seller $u" ($reg.Status -in 200, 201) "(status $($reg.Status))"
  $sel[$u] = (Api Post '/auth/login' $null @{ identifier = $u; password = $password }).Json.data.tokens.accessToken
  $bp = Api Post '/business/profile' $sel[$u] @{ businessName = "Shop $u"; category = 'retail'; city = $city5 }
  Check "$u creates a business" ($bp.Status -in 200, 201) "(status $($bp.Status))"
}
Check 'a new account starts with sharing off' ([int](Sql "SELECT count(*) FROM users WHERE username IN ('$s1','$s2') AND insights_consent = false;") -eq 2)
# Counted: paid or later, USD, not deleted
Ord $s1 'delivered' 100; Ord $s1 'paid' 50; Ord $s1 'shipped' 25 3; Ord $s1 'delivered' 60 40
Ord $s2 'delivered' 10; Ord $s2 'processing' 10; Ord $s2 'delivered' 40 40
# Not counted
Ord $s1 'cancelled' 999; Ord $s1 'payment_pending' 888; Ord $s1 'refunded' 777; Ord $s1 'pending' 666; Ord $s1 'delivered' 555 0 'EUR'; Ord $s1 'delivered' 444 0 'USD' $true
$q = "/market-insights/commerce?groupBy=city&limit=100&days=30&interval=day"
$none = Api Get $q $tok.carol
Check 'no seller has consented: the city is absent' (-not (@($none.Json.data.rows) | Where-Object { $_.key -eq $city5 }))
$null = Consent $sel[$s1] $true
$one = Api Get $q $tok.carol
Check 'one consenting seller is below the minimum: city hidden' (-not (@($one.Json.data.rows) | Where-Object { $_.key -eq $city5 }))
Check 'hidden groups are counted, not described' ($one.Json.data.suppressed.groups -ge 1)
Check 'overall totals are hidden while only one seller contributes' ($one.Json.data.totals -eq $null)
$null = Consent $sel[$s2] $true
$two = Api Get $q $tok.carol
$row = @($two.Json.data.rows) | Where-Object { $_.key -eq $city5 }
Check 'with two consenting sellers the city appears' ([bool]$row)
Check 'transactions: 5 counted (cancelled, unpaid, refunded, pending, EUR and deleted excluded)' ($row.transactions -eq 5) "(got $($row.transactions))"
Check 'sales total 195.00' ($row.gmvUsd -eq 195) "(got $($row.gmvUsd))"
Check 'average order value 39.00' ($row.avgOrderUsd -eq 39) "(got $($row.avgOrderUsd))"
Check 'seller count is 2' ($row.sellers -eq 2)
Check 'change vs previous period is +95%' ($row.changePct -eq 95) "(got $($row.changePct))"
Check 'totals appear once two sellers contribute (195.00)' ($two.Json.data.totals.gmvUsd -eq 195 -and $two.Json.data.totals.sellers -eq 2)
$series = @($two.Json.data.series)
Check 'time series keeps the day with two sellers (170.00 over 4 sales)' ([bool]($series | Where-Object { $_.gmvUsd -eq 170 -and $_.transactions -eq 4 -and $_.sellers -eq 2 }))
Check 'the day with a single seller is hidden' ($two.Json.data.suppressed.buckets -ge 1 -and -not ($series | Where-Object { $_.gmvUsd -eq 25 }))
Check 'the report carries no seller identity' ($two.Raw -notmatch $s1 -and $two.Raw -notmatch $s2 -and $two.Raw -notmatch 'Shop smk5')
$cat = @((Api Get '/market-insights/commerce?groupBy=category&limit=100' $tok.carol).Json.data.rows) | Where-Object { $_.key -eq 'retail' }
Check 'grouping by category includes the retail sellers' ([bool]$cat -and $cat.sellers -ge 2)
$null = Consent $sel[$s2] $false
Check 'a seller withdrawing removes the city at once' (-not (@((Api Get $q $tok.carol).Json.data.rows) | Where-Object { $_.key -eq $city5 }))
$null = Consent $sel[$s2] $true
$ccsv = Api Get "$q&format=csv" $tok.carol
Check 'commerce CSV has the header and the city row' ($ccsv.Raw -match 'city,transactions,gmv_usd,avg_order_usd,sellers,change_pct_vs_previous' -and $ccsv.Raw -match "$city5,5,195,39,2,95")

Section 'API keys'
$k = Api Post '/market-insights/api-keys' $tok.carol @{ name = "Smoke key $run" }
$raw = $k.Json.data.key
Check 'carol creates a key and sees it once' ($k.Status -in 200, 201 -and $raw -like 'smi_*')
$list = (Api Get '/market-insights/api-keys' $tok.carol).Json.data
Check 'the key list shows a prefix, never the full key' ([bool]($list | Where-Object { $_.id -eq $k.Json.data.id -and $_.keyPrefix -eq $raw.Substring(0, 12) }) -and (($list | ConvertTo-Json -Depth 5) -notmatch $raw))
Check 'only a hash of the key is stored' ([int](Sql "SELECT count(*) FROM insight_api_keys WHERE key_hash = '$raw' OR key_prefix = '$raw';") -eq 0 -and [int](Sql "SELECT length(key_hash) FROM insight_api_keys WHERE id = '$($k.Json.data.id)';") -eq 64)
$viaKey = Api Get "/market-insights/v1/commerce?groupBy=city&limit=100" $null $null @{ 'X-API-Key' = $raw }
Check 'the key reads the same report without a login' ($viaKey.Status -eq 200 -and [bool](@($viaKey.Json.data.rows) | Where-Object { $_.key -eq $city5 -and $_.gmvUsd -eq 195 }))
Check 'the key reads hashtags too' ((Api Get '/market-insights/v1/hashtags?limit=100' $null $null @{ 'X-API-Key' = $raw }).Status -eq 200)
Check 'API CSV export works' ((Api Get '/market-insights/v1/commerce?format=csv&groupBy=city&limit=100' $null $null @{ 'X-API-Key' = $raw }).Raw -match $city5)
Check 'a request without a key is refused (401)' ((Api Get '/market-insights/v1/commerce').Status -eq 401)
Check 'a wrong key is refused (401)' ((Api Get '/market-insights/v1/commerce' $null $null @{ 'X-API-Key' = 'smi_wrong' }).Status -eq 401)
Check 'a login token is not accepted as an API key (401)' ((Api Get '/market-insights/v1/commerce' $null $null @{ 'X-API-Key' = $tok.carol }).Status -eq 401)
Check 'last used time is recorded' ([int](Sql "SELECT count(*) FROM insight_api_keys WHERE id = '$($k.Json.data.id)' AND last_used_at IS NOT NULL;") -eq 1)
Check 'key use through the API is audited' ([int](Sql "SELECT count(*) FROM audit_logs WHERE action = 'INSIGHTS_EXPORT' AND metadata->>'via' = 'api_key' AND actor_id = '$($id.carol)';") -ge 1)
Check "another user cannot revoke carol's key (404)" ((Api Delete "/market-insights/api-keys/$($k.Json.data.id)" $sel[$s1]).Status -in 403, 404)
Check 'carol revokes her key' ((Api Delete "/market-insights/api-keys/$($k.Json.data.id)" $tok.carol).Status -eq 200)
Check 'a revoked key stops working (401)' ((Api Get '/market-insights/v1/commerce' $null $null @{ 'X-API-Key' = $raw }).Status -eq 401)
Check 'revoking twice is refused (404)' ((Api Delete "/market-insights/api-keys/$($k.Json.data.id)" $tok.carol).Status -eq 404)
$made = @(); foreach ($i in 1..5) { $made += (Api Post '/market-insights/api-keys' $tok.carol @{ name = "Cap $i" }) }
Check 'five active keys are allowed' (@($made | Where-Object { $_.Status -in 200, 201 }).Count -eq 5)
Check 'a sixth key is refused (400)' ((Api Post '/market-insights/api-keys' $tok.carol @{ name = 'Cap 6' }).Status -eq 400)
foreach ($m in $made) { $null = Api Delete "/market-insights/api-keys/$($m.Json.data.id)" $tok.carol }
$keyAdmin = Api Post '/market-insights/api-keys' $tok.carol @{ name = 'x' }
Check 'a key name that is too short is refused (400)' ($keyAdmin.Status -eq 400)

Section 'Emailed reports'
Check 'an unknown frequency is refused (400)' ((Api Post '/market-insights/subscriptions' $tok.carol @{ report = 'commerce'; frequency = 'hourly' }).Status -eq 400)
Check 'an unknown report is refused (400)' ((Api Post '/market-insights/subscriptions' $tok.carol @{ report = 'users'; frequency = 'weekly' }).Status -eq 400)
$sub = Api Post '/market-insights/subscriptions' $tok.carol @{ report = 'commerce'; frequency = 'weekly'; groupBy = 'city' }
$subId = $sub.Json.data.id
Check 'carol schedules a weekly city report' ($sub.Status -in 200, 201 -and $subId)
Check 'it shows in her list' ([bool]((Api Get '/market-insights/subscriptions' $tok.carol).Json.data | Where-Object { $_.id -eq $subId }))
Check 'the schedule runner is admin only (403)' ((Api Post '/market-insights/subscriptions/run-due' $tok.carol).Status -eq 403)
$before = (Mails 'test_carol@example.com' 'Your weekly market report*').Count
$due = Api Post '/market-insights/subscriptions/run-due' $tok.admin
Check 'the runner sends the due report' ($due.Json.data.sent -eq 1) "(sent $($due.Json.data.sent), skipped $($due.Json.data.skipped))"
Start-Sleep -Seconds 2
$mail = Mails 'test_carol@example.com' 'Your weekly market report*'
Check 'the email arrives in the local inbox' ($mail.Count -eq $before + 1)
Check 'the email carries the CSV attachment' ($mail.Count -gt 0 -and ($mail | Sort-Object Created -Descending | Select-Object -First 1).Attachments -ge 1)
$again = Api Post '/market-insights/subscriptions/run-due' $tok.admin
Check 'running again sends nothing (already sent this week)' ($again.Json.data.sent -eq 0)
$now = Api Post "/market-insights/subscriptions/$subId/send" $tok.carol
Check 'send now delivers on request' ($now.Status -eq 200 -and $now.Json.data.sent -eq $true)
Start-Sleep -Seconds 2
Check 'a second email arrived' ((Mails 'test_carol@example.com' 'Your weekly market report*').Count -eq $before + 2)
Check "another user cannot send carol's report (404)" ((Api Post "/market-insights/subscriptions/$subId/send" $sel[$s1]).Status -in 403, 404)
Check "another user cannot delete carol's schedule (403 or 404)" ((Api Delete "/market-insights/subscriptions/$subId" $sel[$s1]).Status -in 403, 404)
Check 'carol removes the schedule' ((Api Delete "/market-insights/subscriptions/$subId" $tok.carol).Status -eq 200)
Check 'it is gone from her list' (-not ((Api Get '/market-insights/subscriptions' $tok.carol).Json.data | Where-Object { $_.id -eq $subId }))
$cap = @(); foreach ($i in 1..5) { $cap += (Api Post '/market-insights/subscriptions' $tok.carol @{ report = 'hashtags'; frequency = 'monthly' }) }
Check 'a sixth schedule is refused (400)' ((Api Post '/market-insights/subscriptions' $tok.carol @{ report = 'hashtags'; frequency = 'monthly' }).Status -eq 400)
foreach ($c2 in $cap) { $null = Api Delete "/market-insights/subscriptions/$($c2.Json.data.id)" $tok.carol }

# Leave the shared test data as other suites expect it
Sql "UPDATE users SET insights_consent = false, insights_consent_at = NULL WHERE username LIKE 'test\_%'; UPDATE users SET deleted_at = now() WHERE username IN ('$s1', '$s2'); DELETE FROM orders WHERE payment_intent_id = 'smoke5'; DELETE FROM insight_api_keys WHERE user_id IN $testUsers; DELETE FROM insight_subscriptions WHERE user_id IN $testUsers;" | Out-Null

Write-Host "`n==== $($script:pass) passed, $($script:fail) failed ====" -ForegroundColor $(if ($script:fail) { 'Red' } else { 'Green' })
if ($script:fail) { $script:failures | ForEach-Object { Write-Host " - $_" -ForegroundColor Red }; exit 1 }
