# Phase 4 API regression test: ad wallet, campaign validation, review, serving, targeting, frequency caps,
# billing (CPC and CPM), budgets, pausing, hiding, reporting, Pro ad-free.
#   powershell -File scripts\create-test-accounts.ps1
#   powershell -File scripts\smoke-phase4.ps1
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

function Multi($path, $token, $fields, $file = $null, $fileField = 'media') {
  Start-Sleep -Milliseconds 700
  $out = Join-Path $env:TEMP "smoke4-$([guid]::NewGuid()).json"
  $curlArgs = @('-s', '-o', $out, '-w', '%{http_code}', '-X', 'POST', "$Base$path", '-H', "Authorization: Bearer $token")
  foreach ($k in $fields.Keys) { $curlArgs += @('-F', ('{0}={1}' -f $k, ($fields[$k] -replace '"', '\"'))) }
  if ($file) { $curlArgs += @('-F', "$fileField=@$file") }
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
function Near($a, $b) { [math]::Abs([double]$a - [double]$b) -lt 0.0001 }
function Campaign($overrides = @{}) {
  $c = @{ name = "Camp $run"; pricingModel = 'cpc'; bidUsd = 0.5; totalBudgetUsd = 10; headline = "Great deal $run"; body = 'Limited time'; ctaLabel = 'Learn more'; destinationUrl = '/discover'; targeting = @{} }
  foreach ($k in $overrides.Keys) { $c[$k] = $overrides[$k] }
  $c
}
function Approve($admin, $id) { (Api Post "/ads/admin/$id/review" $admin @{ decision = 'approve' }).Json.data.status }

# Clean slate for the test accounts: ads, wallets, Pro state, profiles used for targeting
$testUsers = "(SELECT id FROM users WHERE username LIKE 'test\_%')"
Sql "DELETE FROM ad_impressions WHERE user_id IN $testUsers; DELETE FROM ad_hides WHERE user_id IN $testUsers; DELETE FROM ad_campaigns WHERE advertiser_id IN $testUsers; DELETE FROM ad_wallets WHERE user_id IN $testUsers; UPDATE users SET pro_until = NULL WHERE username LIKE 'test\_%'; UPDATE users SET pro_until = now() + interval '30 days' WHERE username = 'test_dave'; UPDATE users SET location = 'Mumbai, India', date_of_birth = '2005-06-15' WHERE username IN ('test_alice', 'test_admin'); UPDATE users SET location = 'Delhi, India', date_of_birth = '1980-01-01' WHERE username = 'test_bob';" | Out-Null

Section 'Setup'
$tok = @{}; $id = @{}
foreach ($n in 'carol', 'alice', 'bob', 'dave', 'admin') {
  $r = Api Post '/auth/login' $null @{ identifier = "test_$n"; password = $password }
  $tok[$n] = $r.Json.data.tokens.accessToken; $id[$n] = $r.Json.data.user.id
  Check "login test_$n" ([bool]$tok[$n])
}

Section 'Wallet'
Check 'a new advertiser has an empty wallet' ((Api Get '/ads/wallet' $tok.carol).Json.data.balanceUsd -eq 0)
Check 'a top-up below $5 is refused (400)' ((Api Post '/ads/wallet/topup' $tok.carol @{ amountUsd = 2 }).Status -eq 400)
Check 'a top-up above $1000 is refused (400)' ((Api Post '/ads/wallet/topup' $tok.carol @{ amountUsd = 5000 }).Status -eq 400)
Check 'carol adds $100 (test mode)' ((Api Post '/ads/wallet/topup' $tok.carol @{ amountUsd = 100 }).Json.data.balanceUsd -eq 100)
Check 'the top-up is recorded as a payment' ([bool]((Api Get '/commerce/transactions?limit=20' $tok.carol).Json.data | Where-Object { [double]$_.amount -eq 100 -and $_.status -eq 'succeeded' }))

Section 'Campaign validation'
Check 'a CPC bid above the limit is refused (400)' ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ bidUsd = 50 })).Status -eq 400)
Check 'a CPM bid below the limit is refused (400)' ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ pricingModel = 'cpm'; bidUsd = 0.1 })).Status -eq 400)
Check 'policy: banned phrases are refused (400)' ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ headline = 'Get rich with free money' })).Status -eq 400)
Check 'a javascript: destination is refused (400)' ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ destinationUrl = 'javascript:alert(1)' })).Status -eq 400)
Check 'a protocol-relative destination is refused (400)' ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ destinationUrl = '//evil.example' })).Status -eq 400)
Check 'a daily budget above the total is refused (400)' ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ dailyBudgetUsd = 50 })).Status -eq 400)
Check 'an end date in the past is refused (400)' ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ endsAt = (Get-Date).AddDays(-1).ToUniversalTime().ToString('o') })).Status -eq 400)
Check 'a budget under $5 is refused (400)' ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ totalBudgetUsd = 1 })).Status -eq 400)
Check 'min age above max age is refused (400)' ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ targeting = @{ ageMin = 50; ageMax = 30 } })).Status -eq 400)
$alicePost = Multi '/posts' $tok.alice @{ type = 'text'; caption = "Alice post $run" }
Check "promoting someone else's post is refused (404)" ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ postId = $alicePost.Json.data.id })).Status -eq 404)
$carolFollowers = Multi '/posts' $tok.carol @{ type = 'text'; caption = "Followers only $run"; visibility = 'followers' }
Check 'a followers-only post cannot be promoted (400)' ((Api Post '/ads/campaigns' $tok.carol (Campaign @{ postId = $carolFollowers.Json.data.id })).Status -eq 400)
$carolPost = Multi '/posts' $tok.carol @{ type = 'text'; caption = "Public post $run" }

Section 'Review'
$A = Api Post '/ads/campaigns' $tok.carol (Campaign @{ name = "A cpc $run"; targeting = @{ locations = @('Mumbai') }; dailyBudgetUsd = 5; postId = $carolPost.Json.data.id; headline = "Mumbai special $run" })
$aId = $A.Json.data.id
Check 'carol creates campaign A (CPC, Mumbai) in pending review' ($A.Status -in 200, 201 -and $A.Json.data.status -eq 'pending_review')
Check 'an unapproved ad is never served' ($null -eq (Api Get '/ads/serve' $tok.alice).Json.data.ad)
Check 'a pending campaign cannot be resumed (400)' ((Api Post "/ads/campaigns/$aId/status" $tok.carol @{ status = 'active' }).Status -eq 400)
Check 'regular users cannot see the review queue (403)' ((Api Get '/ads/admin/review' $tok.alice).Status -eq 403)
Check 'regular users cannot approve ads (403)' ((Api Post "/ads/admin/$aId/review" $tok.carol @{ decision = 'approve' }).Status -eq 403)
Check 'the review queue lists the campaign with the advertiser' ([bool]((Api Get '/ads/admin/review' $tok.admin).Json.data | Where-Object { $_.id -eq $aId -and $_.advertiser.username -eq 'test_carol' }))
Check 'rejecting without a reason is refused (400)' ((Api Post "/ads/admin/$aId/review" $tok.admin @{ decision = 'reject' }).Status -eq 400)
Check 'admin approves campaign A' ((Approve $tok.admin $aId) -eq 'active')
Check 'reviewing twice is refused (409)' ((Api Post "/ads/admin/$aId/review" $tok.admin @{ decision = 'approve' }).Status -eq 409)
Start-Sleep -Seconds 2
Check 'the advertiser is told it was approved' ([bool]((Api Get '/notifications?limit=30' $tok.carol).Json.data | Where-Object { $_.entityType -eq 'AdCampaign' -and $_.message -like 'approved*' }))
$F = Api Post '/ads/campaigns' $tok.carol (Campaign @{ name = "F $run"; headline = "Rejected one $run" })
Check 'admin rejects an ad with a reason' ((Api Post "/ads/admin/$($F.Json.data.id)/review" $tok.admin @{ decision = 'reject'; note = 'Misleading claim' }).Json.data.status -eq 'rejected')
Check 'a rejected campaign cannot be resumed (400)' ((Api Post "/ads/campaigns/$($F.Json.data.id)/status" $tok.carol @{ status = 'active' }).Status -eq 400)
Check 'the advertiser sees the rejection reason' ((Api Get "/ads/campaigns/$($F.Json.data.id)" $tok.carol).Json.data.reviewNote -eq 'Misleading claim')

Section 'Serving and targeting'
$s1 = (Api Get '/ads/serve' $tok.alice).Json.data.ad
Check 'alice (Mumbai) is served campaign A' ($s1.campaignId -eq $aId)
Check 'the ad explains why it is shown' ($s1.reason -like '*location*')
Check 'the ad carries the advertiser and creative' ($s1.advertiser.username -eq 'test_carol' -and $s1.headline -like 'Mumbai special*' -and $s1.ctaLabel -eq 'Learn more')
Check 'bob (Delhi) is not targeted' ($null -eq (Api Get '/ads/serve' $tok.bob).Json.data.ad)
Check 'advertisers never see their own ads' ($null -eq (Api Get '/ads/serve' $tok.carol).Json.data.ad)
Check 'Pro members see no ads' ($null -eq (Api Get '/ads/serve' $tok.dave).Json.data.ad)
$s1b = (Api Get '/ads/serve' $tok.alice).Json.data.ad
Check 'refreshing reuses the unviewed impression' ($s1b.impressionId -eq $s1.impressionId)

Section 'Tracking and CPC billing'
Check "another user cannot report alice's view" ((Api Post "/ads/impressions/$($s1.impressionId)/view" $tok.bob).Json.data.counted -eq $false)
Check "another user cannot click alice's impression (404)" ((Api Post "/ads/impressions/$($s1.impressionId)/click" $tok.bob).Status -eq 404)
Check 'a click before the ad was viewed is refused (400)' ((Api Post "/ads/impressions/$($s1.impressionId)/click" $tok.alice).Status -eq 400)
Check 'alice views the ad' ((Api Post "/ads/impressions/$($s1.impressionId)/view" $tok.alice).Json.data.counted -eq $true)
Check 'viewing twice counts once' ((Api Post "/ads/impressions/$($s1.impressionId)/view" $tok.alice).Json.data.counted -eq $false)
Check 'a CPC view costs nothing' (Near (Api Get '/ads/wallet' $tok.carol).Json.data.balanceUsd 100)
$click = Api Post "/ads/impressions/$($s1.impressionId)/click" $tok.alice
Check 'alice clicks: charged and sent to the destination' ($click.Json.data.charged -eq $true -and $click.Json.data.destinationUrl -eq '/discover')
Check 'the wallet dropped by the $0.50 CPC' (Near (Api Get '/ads/wallet' $tok.carol).Json.data.balanceUsd 99.5)
Check 'a second click is free' ((Api Post "/ads/impressions/$($s1.impressionId)/click" $tok.alice).Json.data.charged -eq $false)
Check 'the wallet did not change again' (Near (Api Get '/ads/wallet' $tok.carol).Json.data.balanceUsd 99.5)
$cA = (Api Get "/ads/campaigns/$aId" $tok.carol).Json.data
Check 'campaign A shows 1 impression, 1 click, $0.50 spent, 100% CTR' ($cA.impressions -eq 1 -and $cA.clicks -eq 1 -and (Near $cA.spentUsd 0.5) -and $cA.ctr -eq 100)

Section 'Frequency cap'
for ($i = 0; $i -lt 2; $i++) { $x = (Api Get '/ads/serve' $tok.alice).Json.data.ad; if ($x) { Api Post "/ads/impressions/$($x.impressionId)/view" $tok.alice | Out-Null } }
Check 'after three views in a day alice stops seeing campaign A' ($null -eq (Api Get '/ads/serve' $tok.alice).Json.data.ad)
Check 'three views were counted' ((Api Get "/ads/campaigns/$aId" $tok.carol).Json.data.impressions -eq 3)

Section 'CPM billing and hiding'
$B = Api Post '/ads/campaigns' $tok.carol (Campaign @{ name = "B cpm $run"; pricingModel = 'cpm'; bidUsd = 5; headline = "Everyone offer $run" })
$bId = $B.Json.data.id
Approve $tok.admin $bId | Out-Null
$before = [double](Api Get '/ads/wallet' $tok.carol).Json.data.balanceUsd
$sb = (Api Get '/ads/serve' $tok.bob).Json.data.ad
Check 'bob is served the untargeted campaign B' ($sb.campaignId -eq $bId)
Check 'the reason is generic when nothing was targeted' ($sb.reason -notlike '*location*')
Check 'bob views it' ((Api Post "/ads/impressions/$($sb.impressionId)/view" $tok.bob).Json.data.counted -eq $true)
Check 'a $5 CPM costs $0.005 per view' (Near (Api Get '/ads/wallet' $tok.carol).Json.data.balanceUsd ($before - 0.005))
$cB = (Api Get "/ads/campaigns/$bId" $tok.carol).Json.data
Check 'campaign B shows 1 impression and $0.005 spent' ($cB.impressions -eq 1 -and (Near $cB.spentUsd 0.005))
Check 'bob hides campaign B' ((Api Post "/ads/campaigns/$bId/hide" $tok.bob).Json.data.hidden -eq $true)
Check 'hidden campaigns are not served to bob again' ($null -eq (Api Get '/ads/serve' $tok.bob).Json.data.ad)
Check 'hiding twice is harmless' ((Api Post "/ads/campaigns/$bId/hide" $tok.bob).Status -eq 200)

Section 'Age and profile targeting'
$C = Api Post '/ads/campaigns' $tok.carol (Campaign @{ name = "C age $run"; pricingModel = 'cpm'; bidUsd = 10; headline = "Over thirty $run"; targeting = @{ ageMin = 30; ageMax = 60 } })
$cId = $C.Json.data.id
Approve $tok.admin $cId | Out-Null
Check 'bob (46) matches the 30 to 60 campaign' ((Api Get '/ads/serve' $tok.bob).Json.data.ad.campaignId -eq $cId)
Check 'alice (21) does not match it' ((Api Get '/ads/serve' $tok.alice).Json.data.ad.campaignId -ne $cId)
$D = Api Post '/ads/campaigns' $tok.carol (Campaign @{ name = "D type $run"; pricingModel = 'cpm'; bidUsd = 20; headline = "Business only $run"; targeting = @{ profileTypes = @('business') } })
Approve $tok.admin $D.Json.data.id | Out-Null
Check 'a business-only ad is not shown to personal accounts' ((Api Get '/ads/serve' $tok.bob).Json.data.ad.campaignId -ne $D.Json.data.id)

Section 'Pause, edit, funds'
Check 'carol pauses campaign C' ((Api Post "/ads/campaigns/$cId/status" $tok.carol @{ status = 'paused' }).Json.data.status -eq 'paused')
Check 'a paused campaign is not served' ((Api Get '/ads/serve' $tok.bob).Json.data.ad.campaignId -ne $cId)
Check 'carol resumes it' ((Api Post "/ads/campaigns/$cId/status" $tok.carol @{ status = 'active' }).Json.data.status -eq 'active')
Check "another user cannot edit carol's campaign (404)" ((Api Patch "/ads/campaigns/$cId" $tok.bob @{ name = 'hijack' }).Status -eq 404)
Check 'raising the bid needs no review' ((Api Patch "/ads/campaigns/$cId" $tok.carol @{ bidUsd = 12 }).Json.data.status -eq 'active')
Check 'a creative change sends the ad back to review' ((Api Patch "/ads/campaigns/$cId" $tok.carol @{ headline = "New headline $run" }).Json.data.status -eq 'pending_review')
Check 'it is not served while in review' ((Api Get '/ads/serve' $tok.bob).Json.data.ad.campaignId -ne $cId)
Check 'a banned phrase in an edit is refused (400)' ((Api Patch "/ads/campaigns/$cId" $tok.carol @{ headline = 'Guaranteed profit now' }).Status -eq 400)
Check 'admin approves the edited creative' ((Approve $tok.admin $cId) -eq 'active')
Sql "UPDATE ad_wallets SET balance_usd = 0.001 WHERE user_id = '$($id.carol)';" | Out-Null
$sc = (Api Get '/ads/serve' $tok.bob).Json.data.ad
if ($sc) { Api Post "/ads/impressions/$($sc.impressionId)/view" $tok.bob | Out-Null }
Check 'an empty wallet stops the campaign it cannot pay for' ((Sql "SELECT count(*) FROM ad_campaigns WHERE advertiser_id = '$($id.carol)' AND status = 'out_of_funds';") -ge 1)
Check 'a campaign without funds cannot be resumed by hand (400)' ((Api Post "/ads/campaigns/$cId/status" $tok.carol @{ status = 'active' }).Status -eq 400)
Api Post '/ads/wallet/topup' $tok.carol @{ amountUsd = 50 } | Out-Null
Check 'topping up restarts campaigns that ran out of funds' ((Sql "SELECT count(*) FROM ad_campaigns WHERE advertiser_id = '$($id.carol)' AND status = 'out_of_funds';") -eq 0)

Section 'Budget cap'
Sql "UPDATE ad_campaigns SET status = 'paused' WHERE advertiser_id = '$($id.carol)' AND id <> '$aId';" | Out-Null
$E = Api Post '/ads/campaigns' $tok.carol (Campaign @{ name = "E cap $run"; bidUsd = 4; totalBudgetUsd = 5; headline = "Capped offer $run"; targeting = @{ locations = @('Mumbai') } })
$eId = $E.Json.data.id
Approve $tok.admin $eId | Out-Null
$e1 = (Api Get '/ads/serve' $tok.alice).Json.data.ad
Check 'alice is served the capped campaign' ($e1.campaignId -eq $eId)
Api Post "/ads/impressions/$($e1.impressionId)/view" $tok.alice | Out-Null
Check 'the first $4 click is charged' ((Api Post "/ads/impressions/$($e1.impressionId)/click" $tok.alice).Json.data.charged -eq $true)
$e2 = (Api Get '/ads/serve' $tok.admin).Json.data.ad
Check 'a second Mumbai viewer is served it too' ($e2.campaignId -eq $eId)
Api Post "/ads/impressions/$($e2.impressionId)/view" $tok.admin | Out-Null
Check 'a click that would pass the budget is not charged' ((Api Post "/ads/impressions/$($e2.impressionId)/click" $tok.admin).Json.data.charged -eq $false)
$cE = (Api Get "/ads/campaigns/$eId" $tok.carol).Json.data
Check 'the campaign completes and spend never exceeds the budget' ($cE.status -eq 'completed' -and $cE.spentUsd -le 5)
Check 'a finished campaign cannot be edited (409)' ((Api Patch "/ads/campaigns/$eId" $tok.carol @{ name = 'late' }).Status -eq 409)

Section 'Reporting and creative'
$rep = (Api Get "/ads/campaigns/$aId/report?days=7" $tok.carol).Json.data
Check 'the report totals match the campaign' ($rep.totals.impressions -eq 3 -and $rep.totals.clicks -eq 1 -and (Near $rep.totals.spendUsd 0.5))
Check 'the report has a daily breakdown' (@($rep.daily).Count -ge 1 -and $rep.daily[0].impressions -ge 1)
Check 'average CPC is $0.50' (Near $rep.totals.avgCpcUsd 0.5)
Check "other users cannot read the report (404)" ((Api Get "/ads/campaigns/$aId/report" $tok.bob).Status -eq 404)
Check 'my campaigns list shows every campaign' (@((Api Get '/ads/campaigns' $tok.carol).Json.data).Count -ge 5)
$png = Join-Path $env:TEMP 'ad.png'
[IO.File]::WriteAllBytes($png, [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='))
$img = Multi "/ads/campaigns/$cId/image" $tok.carol @{} $png 'image'
Check 'uploading an image works and needs review again' ($img.Status -in 200, 201 -and $img.Json.data.imageUrl -and $img.Json.data.status -eq 'pending_review')
$txt = Join-Path $env:TEMP 'ad.txt'; Set-Content $txt 'not an image'
Check 'a non-image upload is refused (400)' ((Multi "/ads/campaigns/$cId/image" $tok.carol @{} $txt 'image').Status -eq 400)
Remove-Item $png, $txt -Force -ErrorAction SilentlyContinue

Write-Host "`n==== $($script:pass) passed, $($script:fail) failed ====" -ForegroundColor $(if ($script:fail) { 'Red' } else { 'Green' })
if ($script:fail) { $script:failures | ForEach-Object { Write-Host " - $_" -ForegroundColor Red }; exit 1 }
