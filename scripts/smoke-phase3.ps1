# Phase 3 API regression test: Pro subscription, free vs Pro gating, creator insights, pinned posts,
# profile theme and links, drafts, scheduled posts and the scheduler, renewal and expiry.
#   powershell -File scripts\create-test-accounts.ps1
#   powershell -File scripts\smoke-phase3.ps1
param([string]$Base = 'http://localhost/api')

$script:pass = 0; $script:fail = 0; $script:failures = @()
$password = 'Test@12345'
$run = Get-Date -Format 'HHmmss'

function Api($method, $path, $token = $null, $body = $null) {
  for ($try = 0; $try -lt 3; $try++) {
    Start-Sleep -Milliseconds 700 # stay under the global 100 req/min rate limit
    $headers = @{}
    if ($token) { $headers['Authorization'] = "Bearer $token" }
    try {
      $args = @{ Uri = "$Base$path"; Method = $method; Headers = $headers; UseBasicParsing = $true }
      if ($null -ne $body) { $args.ContentType = 'application/json'; $args.Body = ($body | ConvertTo-Json -Depth 8 -Compress) }
      $r = Invoke-WebRequest @args
      $json = $null; try { $json = $r.Content | ConvertFrom-Json } catch {}
      return [pscustomobject]@{ Status = [int]$r.StatusCode; Json = $json }
    } catch {
      $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
      if ($code -eq 429) { Start-Sleep -Seconds 12; continue }
      return [pscustomobject]@{ Status = $code; Json = $null }
    }
  }
  return [pscustomobject]@{ Status = 429; Json = $null }
}

function Multi($path, $token, $fields) {
  Start-Sleep -Milliseconds 700
  $out = Join-Path $env:TEMP "smoke3-$([guid]::NewGuid()).json"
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
function InFuture($minutes) { (Get-Date).AddMinutes($minutes).ToUniversalTime().ToString('o') }

# Reset Pro state of the test accounts so each run starts as a free user
$testUsers = "(SELECT id FROM users WHERE username LIKE 'test\_%')"
Sql "UPDATE users SET pro_until = NULL, profile_theme = 'default', profile_links = '[]'::jsonb WHERE username LIKE 'test\_%'; DELETE FROM subscriptions WHERE user_id IN $testUsers; DELETE FROM scheduled_posts WHERE user_id IN $testUsers; UPDATE posts SET pinned_at = NULL WHERE user_id IN $testUsers; UPDATE posts SET deleted_at = now() WHERE user_id IN $testUsers AND deleted_at IS NULL AND (likes_count + comments_count + shares_count + saves_count) > 0;" | Out-Null

Section 'Setup'
$tok = @{}; $id = @{}
foreach ($n in 'alice', 'bob', 'admin') {
  $r = Api Post '/auth/login' $null @{ identifier = "test_$n"; password = $password }
  $tok[$n] = $r.Json.data.tokens.accessToken; $id[$n] = $r.Json.data.user.id
  Check "login test_$n" ([bool]$tok[$n])
}
$plans = (Api Get '/subscriptions/plans' $tok.alice).Json.data
Check 'plans list Pro at $9.99 with perks' ($plans.plans[0].id -eq 'pro' -and [double]$plans.plans[0].priceUsd -eq 9.99 -and $plans.plans[0].perks.Count -ge 4)
Check 'alice starts as a free user' ((Api Get '/subscriptions/me' $tok.alice).Json.data.isPro -eq $false)

$p1 = Multi '/posts' $tok.alice @{ type = 'text'; caption = "Insights post one $run" }
$p2 = Multi '/posts' $tok.alice @{ type = 'text'; caption = "Insights post two $run" }
$p3 = Multi '/posts' $tok.alice @{ type = 'text'; caption = "Insights post three $run" }
$p4 = Multi '/posts' $tok.alice @{ type = 'text'; caption = "Insights post four $run" }
$post = @($p1.Json.data.id, $p2.Json.data.id, $p3.Json.data.id, $p4.Json.data.id)
Check 'alice has four posts to work with' (@($post | Where-Object { $_ }).Count -eq 4)
Api Post "/social/like/$($post[0])" $tok.bob | Out-Null
Api Post "/social/comment/$($post[0])" $tok.bob @{ content = 'great' } | Out-Null

Section 'Free account limits'
Check 'creator insights need Pro (402)' ((Api Get '/analytics/me/insights' $tok.alice).Status -eq 402)
Check 'scheduling needs Pro (402)' ((Api Post '/scheduled-posts' $tok.alice @{ caption = 'later'; scheduledAt = (InFuture 10) }).Status -eq 402)
$draft = Api Post '/scheduled-posts' $tok.alice @{ caption = "Draft $run" }
Check 'saving a draft is free' ($draft.Status -in 200, 201 -and $draft.Json.data.status -eq 'draft')
Check 'a theme needs Pro (402)' ((Api Patch '/subscriptions/profile' $tok.alice @{ profileTheme = 'ocean' }).Status -eq 402)
Check 'link-in-bio needs Pro (402)' ((Api Patch '/subscriptions/profile' $tok.alice @{ profileLinks = @(@{ label = 'Site'; url = 'https://example.com' }) }).Status -eq 402)
Check 'switching back to the default theme is always allowed' ((Api Patch '/subscriptions/profile' $tok.alice @{ profileTheme = 'default' }).Status -eq 200)
Check 'free accounts can pin one post' ((Api Post "/posts/$($post[0])/pin" $tok.alice).Status -in 200, 201)
Check 'a second pin is refused for free accounts (400)' ((Api Post "/posts/$($post[1])/pin" $tok.alice).Status -eq 400)
Check "nobody can pin another user's post" ((Api Post "/posts/$($post[1])/pin" $tok.bob).Status -eq 404)
Check 'cancelling without a subscription is refused (404)' ((Api Delete '/subscriptions/pro' $tok.alice).Status -eq 404)

Section 'Subscribe'
$sub = Api Post '/subscriptions/pro' $tok.alice
Check 'alice subscribes to Pro' ($sub.Status -in 200, 201 -and $sub.Json.data.isPro -eq $true)
Check 'proUntil is about 30 days away' ([math]::Abs(([datetime]$sub.Json.data.proUntil - (Get-Date).ToUniversalTime()).TotalDays - 30) -lt 1)
Check 'a $9.99 payment was recorded' ([bool]((Api Get '/commerce/transactions?limit=20' $tok.alice).Json.data | Where-Object { $_.type -eq 'payment' -and [double]$_.amount -eq 9.99 -and $_.status -eq 'succeeded' }))
Check 'subscribing twice is refused (409)' ((Api Post '/subscriptions/pro' $tok.alice).Status -eq 409)
Check 'the profile shows the Pro until date to everyone' ((Api Get '/users/username/test_alice' $tok.bob).Json.data.proUntil)
Check 'bob is still free' ((Api Get '/subscriptions/me' $tok.bob).Json.data.isPro -eq $false)

Section 'Creator insights'
$ins = (Api Get '/analytics/me/insights?days=30' $tok.alice)
Check 'insights open for Pro' ($ins.Status -eq 200)
Check 'insights count the posts and engagement' ($ins.Json.data.totals.posts -ge 4 -and $ins.Json.data.totals.likes -ge 1 -and $ins.Json.data.totals.comments -ge 1)
Check 'top posts are ranked by engagement and include the engaged post' ((@($ins.Json.data.topPosts | Where-Object { $_.id -eq $post[0] }).Count -eq 1) -and (@($ins.Json.data.topPosts | ForEach-Object { [int]$_.engagement }) -join ',') -eq ((@($ins.Json.data.topPosts | ForEach-Object { [int]$_.engagement }) | Sort-Object -Descending) -join ','))
Check 'interactions equal likes plus comments plus shares plus saves' ($ins.Json.data.totals.interactions -eq ($ins.Json.data.totals.likes + $ins.Json.data.totals.comments + $ins.Json.data.totals.shares + $ins.Json.data.totals.saves))
Check 'an out-of-range window is clamped, not an error' ((Api Get '/analytics/me/insights?days=99999' $tok.alice).Json.data.period.days -eq 365)
Check 'bob still cannot open insights (402)' ((Api Get '/analytics/me/insights' $tok.bob).Status -eq 402)

Section 'Pinned posts'
Check 'Pro accounts can pin a second post' ((Api Post "/posts/$($post[1])/pin" $tok.alice).Status -in 200, 201)
Check 'and a third' ((Api Post "/posts/$($post[2])/pin" $tok.alice).Status -in 200, 201)
Check 'a fourth is refused (400)' ((Api Post "/posts/$($post[3])/pin" $tok.alice).Status -eq 400)
$feed = (Api Get "/feed/user/$($id.alice)?limit=10" $tok.bob).Json.data
Check 'pinned posts come first on the profile feed' (@($feed[0].id, $feed[1].id, $feed[2].id | Where-Object { $_ -in $post[0], $post[1], $post[2] }).Count -eq 3 -and $feed[3].id -eq $post[3])
Check 'unpinning removes the pin' ((Api Delete "/posts/$($post[2])/pin" $tok.alice).Json.data.pinned -eq $false)

Section 'Profile theme and links'
Check 'Pro sets a theme and two links' ((Api Patch '/subscriptions/profile' $tok.alice @{ profileTheme = 'ocean'; profileLinks = @(@{ label = 'Shop'; url = 'https://example.com/shop' }, @{ label = 'Blog'; url = 'https://example.com/blog' }) }).Json.data.profileTheme -eq 'ocean')
$view = (Api Get '/users/username/test_alice' $tok.bob).Json.data
Check 'visitors see the theme and links' ($view.profileTheme -eq 'ocean' -and @($view.profileLinks).Count -eq 2)
Check 'an unknown theme is rejected (400)' ((Api Patch '/subscriptions/profile' $tok.alice @{ profileTheme = 'neon' }).Status -eq 400)
Check 'a javascript: link is rejected (400)' ((Api Patch '/subscriptions/profile' $tok.alice @{ profileLinks = @(@{ label = 'x'; url = 'javascript:alert(1)' }) }).Status -eq 400)
$many = 1..9 | ForEach-Object { @{ label = "L$_"; url = "https://example.com/$_" } }
Check 'more than 8 links are rejected (400)' ((Api Patch '/subscriptions/profile' $tok.alice @{ profileLinks = $many }).Status -eq 400)

Section 'Drafts and scheduled posts'
$sch = Api Post '/scheduled-posts' $tok.alice @{ caption = "Scheduled $run"; scheduledAt = (InFuture 120) }
$schId = $sch.Json.data.id
Check 'Pro schedules a post' ($sch.Status -in 200, 201 -and $sch.Json.data.status -eq 'scheduled')
Check 'a time in the past is rejected (400)' ((Api Post '/scheduled-posts' $tok.alice @{ caption = 'x'; scheduledAt = (InFuture -10) }).Status -eq 400)
Check 'more than a year ahead is rejected (400)' ((Api Post '/scheduled-posts' $tok.alice @{ caption = 'x'; scheduledAt = (Get-Date).AddDays(400).ToUniversalTime().ToString('o') }).Status -eq 400)
Check 'an empty caption is rejected (400)' ((Api Post '/scheduled-posts' $tok.alice @{ caption = '' }).Status -eq 400)
Check 'the list shows the draft and the scheduled post' (@((Api Get '/scheduled-posts' $tok.alice).Json.data | Where-Object { $_.id -in $draft.Json.data.id, $schId }).Count -eq 2)
Check "another user cannot edit it (404)" ((Api Patch "/scheduled-posts/$schId" $tok.bob @{ caption = 'hacked' }).Status -eq 404)
Check 'the owner edits the caption' ((Api Patch "/scheduled-posts/$schId" $tok.alice @{ caption = "Scheduled edited $run" }).Json.data.caption -like 'Scheduled edited*')
Check 'scheduledAt null turns it back into a draft' ((Api Patch "/scheduled-posts/$schId" $tok.alice @{ scheduledAt = $null }).Json.data.status -eq 'draft')
Check 'a draft can be scheduled again' ((Api Patch "/scheduled-posts/$schId" $tok.alice @{ scheduledAt = (InFuture 90) }).Json.data.status -eq 'scheduled')
$now = Api Post "/scheduled-posts/$($draft.Json.data.id)/publish" $tok.alice
Check 'a draft can be published right now' ($now.Status -in 200, 201 -and $now.Json.data.id)
Check 'the published draft is a real post on the feed' ([bool]((Api Get "/feed/user/$($id.alice)?limit=20" $tok.bob).Json.data | Where-Object { $_.id -eq $now.Json.data.id }))
Check 'publishing the same draft again is refused (409)' ((Api Post "/scheduled-posts/$($draft.Json.data.id)/publish" $tok.alice).Status -eq 409)

Section 'Scheduler'
Sql "UPDATE scheduled_posts SET scheduled_at = now() - interval '1 minute' WHERE id = '$schId';" | Out-Null
Check 'regular users cannot run the scheduler (403)' ((Api Post '/scheduled-posts/admin/run-due' $tok.alice).Status -eq 403)
$run1 = Api Post '/scheduled-posts/admin/run-due' $tok.admin
Check 'the due post gets published (by this run or the minute scheduler)' (($run1.Json.data.published -ge 1) -or ((Sql "SELECT status FROM scheduled_posts WHERE id = '$schId';") -eq 'published'))
Check 'the post now exists on the profile feed' ([bool]((Api Get "/feed/user/$($id.alice)?limit=20" $tok.bob).Json.data | Where-Object { $_.caption -like "Scheduled edited $run*" }))
Check 'running again does not publish it twice' ((Api Post '/scheduled-posts/admin/run-due' $tok.admin).Json.data.published -eq 0)
Check 'exactly one post exists for it' ((Sql "SELECT count(*) FROM posts WHERE caption LIKE 'Scheduled edited $run%';") -eq '1')
$old = Api Post '/scheduled-posts' $tok.alice @{ caption = "Remove me $run" }
Check 'a draft can be deleted' ((Api Delete "/scheduled-posts/$($old.Json.data.id)" $tok.alice).Status -in 200, 204)
Check 'a published item can no longer be edited (404 or 409)' ((Api Patch "/scheduled-posts/$schId" $tok.alice @{ caption = 'late' }).Status -in 404, 409)

Section 'Cancel, renew, expire'
$cancel = Api Delete '/subscriptions/pro' $tok.alice
Check 'cancelling keeps Pro until the period ends' ($cancel.Json.data.isPro -eq $true -and $cancel.Json.data.subscription.cancelAtPeriodEnd -eq $true)
Check 'subscribing again resumes without a new charge' ((Api Post '/subscriptions/pro' $tok.alice).Json.data.subscription.cancelAtPeriodEnd -eq $false)
$before = [int](Sql "SELECT count(*) FROM transactions WHERE user_id = '$($id.alice)' AND stripe_metadata->>'kind' = 'pro_subscription';")
Sql "UPDATE subscriptions SET current_period_end = now() - interval '1 hour' WHERE user_id = '$($id.alice)';" | Out-Null
$renew = (Api Post '/subscriptions/admin/run-renewals' $tok.admin).Json.data
Check 'renewal extends an auto-renewing subscription' ($renew.renewed -ge 1)
Check 'renewal charged once more' ([int](Sql "SELECT count(*) FROM transactions WHERE user_id = '$($id.alice)' AND stripe_metadata->>'kind' = 'pro_subscription';") -eq $before + 1)
Api Delete '/subscriptions/pro' $tok.alice | Out-Null
Sql "UPDATE subscriptions SET current_period_end = now() - interval '1 hour' WHERE user_id = '$($id.alice)'; UPDATE users SET pro_until = now() - interval '1 hour' WHERE id = '$($id.alice)';" | Out-Null
$exp = (Api Post '/subscriptions/admin/run-renewals' $tok.admin).Json.data
Check 'a cancelled subscription expires instead of renewing' ($exp.expired -ge 1)
Check 'Pro access ends' ((Api Get '/subscriptions/me' $tok.alice).Json.data.isPro -eq $false)
Check 'insights are locked again (402)' ((Api Get '/analytics/me/insights' $tok.alice).Status -eq 402)
Check 'a lapsed Pro user can reset the theme and links' ((Api Patch '/subscriptions/profile' $tok.alice @{ profileTheme = 'default'; profileLinks = @() }).Status -eq 200)
Check 'a lapsed user can subscribe again' ((Api Post '/subscriptions/pro' $tok.alice).Json.data.isPro -eq $true)

Write-Host "`n==== $($script:pass) passed, $($script:fail) failed ====" -ForegroundColor $(if ($script:fail) { 'Red' } else { 'Green' })
if ($script:fail) { $script:failures | ForEach-Object { Write-Host " - $_" -ForegroundColor Red }; exit 1 }
