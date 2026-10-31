# Phase 6 API regression test: flash deals, loyalty points and badges, affiliate links and commissions, shoppable posts.
#   powershell -File scripts\create-test-accounts.ps1
#   powershell -File scripts\smoke-phase6.ps1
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
  $out = Join-Path $env:TEMP "smoke6-$([guid]::NewGuid()).json"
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
function Ids($arr) { '["' + ($arr -join '","') + '"]' }
function NewOrder($token, $items, $redeem = 0) {
  $body = @{ businessId = $bizId; items = $items }
  if ($redeem -ne 0) { $body.redeemPoints = $redeem }
  Api Post '/commerce/orders' $token $body
}
function Pay($token, $orderId) { (Api Post "/commerce/orders/$orderId/confirm" $token).Json.data.status -eq 'paid' }
function Deliver($orderId) {
  foreach ($s in 'processing', 'shipped', 'delivered') {
    if ((Api Patch "/commerce/orders/$orderId/status" $tok.carol @{ status = $s }).Status -ne 200) { return $false }
  }
  $true
}
function Points($token) { (Api Get '/growth/loyalty' $token).Json.data }

$testUsers = "(SELECT id FROM users WHERE username LIKE 'test\_%')"
Sql "DELETE FROM loyalty_events WHERE user_id IN $testUsers; DELETE FROM loyalty_accounts WHERE user_id IN $testUsers; DELETE FROM affiliate_commissions WHERE affiliate_id IN $testUsers; DELETE FROM affiliate_links WHERE affiliate_id IN $testUsers; UPDATE business_profiles SET affiliate_rate = 0 WHERE user_id IN $testUsers; UPDATE products SET deal_price = NULL, deal_ends_at = NULL WHERE business_id IN (SELECT id FROM business_profiles WHERE user_id IN $testUsers); UPDATE posts SET deleted_at = now() WHERE caption LIKE '%smoke6%' AND deleted_at IS NULL;" | Out-Null

Section 'Setup'
$tok = @{}; $id = @{}
foreach ($n in 'alice', 'bob', 'carol', 'dave') {
  $r = Api Post '/auth/login' $null @{ identifier = "test_$n"; password = $password }
  $tok[$n] = $r.Json.data.tokens.accessToken; $id[$n] = $r.Json.data.user.id
  Check "login test_$n" ([bool]$tok[$n])
}
$bp = Api Post '/business/profile' $tok.carol @{ businessName = "Carol Goods $run"; category = 'retail'; city = 'Mumbai' }
$bizId = (Api Get '/business/profile/me' $tok.carol).Json.data.id
Check 'carol has a business' ([bool]$bizId)
$p1 = (Multi "/business/profile/$bizId/products" $tok.carol @{ name = "Deal Widget $run"; type = 'physical'; price = '100.00'; stockQuantity = '500' }).Json.data.id
$svc = (Multi "/business/profile/$bizId/products" $tok.carol @{ name = "Deal Consult $run"; type = 'service'; price = '50.00' }).Json.data.id
$p2 = (Multi "/business/profile/$bizId/products" $tok.carol @{ name = "Plain Gadget $run"; type = 'physical'; price = '30.00'; stockQuantity = '500' }).Json.data.id
Check 'carol lists two products and a service' ([bool]$p1 -and [bool]$svc -and [bool]$p2)
Sql "DELETE FROM follows WHERE follower_id = '$($id.dave)' AND following_id = (SELECT id FROM users WHERE username = 'test_carol');" | Out-Null

Section 'Flash deals'
$in2h = (Get-Date).AddHours(2).ToUniversalTime().ToString('o')
Check "a non-owner cannot put someone else's product on deal (403)" ((Api Put "/growth/deals/$p1" $tok.alice @{ dealPrice = 80; endsAt = $in2h }).Status -eq 403)
Check 'a deal price at or above the regular price is refused (400)' ((Api Put "/growth/deals/$p1" $tok.carol @{ dealPrice = 100; endsAt = $in2h }).Status -eq 400)
Check 'a deal shorter than 5 minutes is refused (400)' ((Api Put "/growth/deals/$p1" $tok.carol @{ dealPrice = 80; endsAt = (Get-Date).AddMinutes(1).ToUniversalTime().ToString('o') }).Status -eq 400)
Check 'a deal longer than 14 days is refused (400)' ((Api Put "/growth/deals/$p1" $tok.carol @{ dealPrice = 80; endsAt = (Get-Date).AddDays(30).ToUniversalTime().ToString('o') }).Status -eq 400)
Check 'a bad end date is refused (400)' ((Api Put "/growth/deals/$p1" $tok.carol @{ dealPrice = 80; endsAt = 'tomorrow' }).Status -eq 400)
Check 'an unknown product returns 404' ((Api Put "/growth/deals/00000000-0000-4000-8000-000000000000" $tok.carol @{ dealPrice = 80; endsAt = $in2h }).Status -eq 404)
$set = Api Put "/growth/deals/$p1" $tok.carol @{ dealPrice = 80; endsAt = $in2h }
Check 'carol starts a $80 deal on the $100 product' ($set.Status -eq 200 -and (D $set.Json.data.dealPrice) -eq 80)
$deals = (Api Get '/growth/deals?limit=50' $tok.alice).Json.data
Check 'the deals list shows it with both prices' ([bool]($deals | Where-Object { $_.id -eq $p1 -and (D $_.dealPrice) -eq 80 -and (D $_.price) -eq 100 }))
Check 'products without a deal are not listed' (-not ($deals | Where-Object { $_.id -eq $p2 }))
$o = NewOrder $tok.alice @(@{ productId = $p1; quantity = 2; price = 0.01 })
Check 'a deal is charged at the deal price whatever the client sends (2 x 80 = 160)' ((D $o.Json.data.order.subtotal) -eq 160 -and (D $o.Json.data.order.items[0].price) -eq 80)
Check 'the order keeps the regular price for reference' ((D $o.Json.data.order.items[0].listPrice) -eq 100)
$null = Api Patch "/commerce/orders/$($o.Json.data.order.id)/status" $tok.alice @{ status = 'cancelled' }
$in30 = Api Put "/growth/deals/$svc" $tok.carol @{ dealPrice = 40; endsAt = $in2h }
$bk = Api Post '/commerce/bookings' $tok.alice @{ productId = $svc; scheduledAt = (Get-Date).AddDays(1).ToUniversalTime().ToString('o') }
Check 'a service on deal is booked at the deal price ($40)' ($bk.Status -in 200, 201 -and (D $bk.Json.data.amount) -eq 40) "(status $($bk.Status))"
$null = Api Delete "/growth/deals/$svc" $tok.carol
Sql "UPDATE products SET deal_ends_at = now() - interval '1 minute' WHERE id = '$p1';" | Out-Null
$o2 = NewOrder $tok.alice @(@{ productId = $p1; quantity = 1 })
Check 'after the deal ends the regular price applies again' ((D $o2.Json.data.order.subtotal) -eq 100)
$null = Api Patch "/commerce/orders/$($o2.Json.data.order.id)/status" $tok.alice @{ status = 'cancelled' }
Check 'an ended deal drops off the deals list' (-not ((Api Get '/growth/deals?limit=50' $tok.alice).Json.data | Where-Object { $_.id -eq $p1 }))
$null = Api Put "/growth/deals/$p1" $tok.carol @{ dealPrice = 70; endsAt = $in2h }
Check "a non-owner cannot end someone else's deal (403)" ((Api Delete "/growth/deals/$p1" $tok.alice).Status -eq 403)
Check 'carol ends the deal early' ((Api Delete "/growth/deals/$p1" $tok.carol).Json.data.cleared -eq $true)
Check 'the product is back to a single price' ($null -eq (Api Get "/business/products/$p1" $tok.alice).Json.data.dealPrice)

Section 'Loyalty points'
$l0 = Points $tok.alice
Check 'a new member starts with 0 points in the Bronze tier' ($l0.points -eq 0 -and $l0.tier.name -eq 'Bronze')
Check 'points-based and affiliate badges are not earned yet' (@($l0.badges | Where-Object { $_.earned -and $_.key -in 'big_spender', 'affiliate' }).Count -eq 0)
Check 'the loyalty summary lists the rules' ($l0.rules.pointsPerDollar -eq 1 -and $l0.rules.pointValueUsd -eq 0.01)
Check 'redeeming with no points is refused (409)' ((NewOrder $tok.alice @(@{ productId = $p1; quantity = 1 }) 10).Status -eq 409)
$oa = NewOrder $tok.alice @(@{ productId = $p1; quantity = 1 })
$oa1 = $oa.Json.data.order.id
Check 'alice orders the $100 product' ($oa.Status -in 200, 201)
Check 'unpaid orders earn nothing' ((Points $tok.alice).points -eq 0)
Check 'alice pays' (Pay $tok.alice $oa1)
Check 'paid orders still earn nothing until delivered' ((Points $tok.alice).points -eq 0)
Check 'carol delivers the order' (Deliver $oa1)
$l1 = Points $tok.alice
Check 'delivery earns 100 points (1 per dollar)' ($l1.points -eq 100 -and $l1.lifetimePoints -eq 100)
Check 'the history shows the earn event' ([bool]($l1.history | Where-Object { $_.reason -eq 'earn' -and $_.delta -eq 100 -and $_.orderId -eq $oa1 }))
Check 'the First purchase badge is earned' ([bool]($l1.badges | Where-Object { $_.key -eq 'first_purchase' -and $_.earned }))
Check 'points are awarded once per order' ([int](Sql "SELECT count(*) FROM loyalty_events WHERE order_id = '$oa1' AND reason = 'earn';") -eq 1)
Check 'a negative redeem amount is refused (400)' ((NewOrder $tok.alice @(@{ productId = $p1; quantity = 1 }) -5).Status -eq 400)
Check 'a fractional redeem amount is refused (400)' ((NewOrder $tok.alice @(@{ productId = $p1; quantity = 1 }) 1.5).Status -eq 400)
$orr = NewOrder $tok.alice @(@{ productId = $p1; quantity = 1 }) 100
$ord = $orr.Json.data.order
Check '100 points take $1 off: total $99.00 on a $100.00 subtotal' ((D $ord.totalAmount) -eq 99 -and (D $ord.subtotal) -eq 100 -and (D $ord.discountAmount) -eq 1 -and $ord.loyaltyPointsUsed -eq 100)
Check 'the discount is funded by the platform: seller still nets $95.00 after the 5% fee' ((D $ord.platformFee) -eq 5 -and (D $ord.sellerAmount) -eq 95)
Check 'the points leave the balance at once' ((Points $tok.alice).points -eq 0)
Check 'paying the discounted order works' (Pay $tok.alice $ord.id)
$cx = Api Patch "/commerce/orders/$($ord.id)/status" $tok.alice @{ status = 'cancelled' }
Check 'cancelling a paid order refunds it' ($cx.Json.data.status -eq 'refunded')
Check 'the spent points come back' ((Points $tok.alice).points -eq 100)
Check 'points are restored once only' ([int](Sql "SELECT count(*) FROM loyalty_events WHERE order_id = '$($ord.id)' AND reason = 'restore';") -eq 1)
Sql "UPDATE loyalty_accounts SET points = 100000 WHERE user_id = '$($id.alice)';" | Out-Null
Check 'points can pay for at most half of an order (6000 on $100 is refused, 400)' ((NewOrder $tok.alice @(@{ productId = $p1; quantity = 1 }) 6000).Status -eq 400)
$half = NewOrder $tok.alice @(@{ productId = $p1; quantity = 1 }) 5000
Check '5000 points is allowed and halves the price ($50.00)' ((D $half.Json.data.order.totalAmount) -eq 50)
Check 'cancelling an unpaid order also gives the points back' ((Api Patch "/commerce/orders/$($half.Json.data.order.id)/status" $tok.alice @{ status = 'cancelled' }).Status -eq 200 -and (Points $tok.alice).points -eq 100000)
Sql "UPDATE loyalty_accounts SET points = 100, lifetime_points = 600 WHERE user_id = '$($id.alice)';" | Out-Null
$l2 = Points $tok.alice
Check '600 lifetime points is the Silver tier, 1400 short of Gold' ($l2.tier.name -eq 'Silver' -and $l2.tier.next.name -eq 'Gold' -and $l2.tier.next.pointsNeeded -eq 1400)
# Two orders racing for the same 100 points: exactly one may win
$jobs = 1..2 | ForEach-Object {
  Start-Job -ArgumentList $Base, $tok.alice, $bizId, $p1 -ScriptBlock {
    param($base, $token, $biz, $prod)
    try {
      $r = Invoke-WebRequest "$base/commerce/orders" -Method Post -UseBasicParsing -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json' -Body (@{ businessId = $biz; items = @(@{ productId = $prod; quantity = 1 }); redeemPoints = 100 } | ConvertTo-Json -Depth 5 -Compress)
      [int]$r.StatusCode
    } catch { [int]$_.Exception.Response.StatusCode }
  }
}
$codes = $jobs | Wait-Job | Receive-Job
$jobs | Remove-Job
Check 'two orders cannot both spend the same points' ((@($codes | Where-Object { $_ -in 200, 201 }).Count -eq 1) -and (@($codes | Where-Object { $_ -eq 409 }).Count -eq 1)) "(got $($codes -join ','))"
Check 'the balance never goes negative' ((Points $tok.alice).points -eq 0)
Sql "UPDATE orders SET status = 'cancelled' WHERE customer_id = '$($id.alice)' AND status = 'payment_pending';" | Out-Null

Section 'Affiliate programme'
Check 'a user without a business cannot open a programme (404)' ((Api Put '/growth/affiliate/programme' $tok.bob @{ ratePercent = 10 }).Status -eq 404)
Check 'the rate cannot exceed 30% (400)' ((Api Put '/growth/affiliate/programme' $tok.carol @{ ratePercent = 40 }).Status -eq 400)
Check 'the rate cannot be negative (400)' ((Api Put '/growth/affiliate/programme' $tok.carol @{ ratePercent = -1 }).Status -eq 400)
Check 'a business starts with no programme' ((Api Get '/growth/affiliate/programme' $tok.carol).Json.data.ratePercent -eq 0)
Check 'bob cannot link to a seller with no programme (400)' ((Api Post '/growth/affiliate/links' $tok.bob @{ productId = $p1 }).Status -eq 400)
Check 'carol turns on a 10% programme' ((Api Put '/growth/affiliate/programme' $tok.carol @{ ratePercent = 10 }).Json.data.ratePercent -eq 10)
Check 'bob sees carol products he can promote' ([bool]((Api Get '/growth/affiliate/products?limit=50' $tok.bob).Json.data | Where-Object { $_.id -eq $p1 }))
Check "carol does not see her own products in the list" (-not ((Api Get '/growth/affiliate/products?limit=50' $tok.carol).Json.data | Where-Object { $_.id -eq $p1 }))
$lk = Api Post '/growth/affiliate/links' $tok.bob @{ productId = $p1 }
$code = $lk.Json.data.code
Check 'bob gets a tracked link' ($lk.Status -in 200, 201 -and $code -and $code.Length -ge 6)
Check 'asking again returns the same link' ((Api Post '/growth/affiliate/links' $tok.bob @{ productId = $p1 }).Json.data.code -eq $code)
Check 'carol cannot make a link for her own product (400)' ((Api Post '/growth/affiliate/links' $tok.carol @{ productId = $p1 }).Status -eq 400)
Check 'services cannot be promoted (404)' ((Api Post '/growth/affiliate/links' $tok.bob @{ productId = $svc }).Status -eq 404)
$v = Api Post "/growth/affiliate/visit/$code" $tok.alice
Check 'alice opens the link and it resolves to the product' ($v.Json.data.productId -eq $p1 -and $v.Json.data.businessId -eq $bizId -and $v.Json.data.active -eq $true)
Check 'bob opening his own link is not counted' ((Api Post "/growth/affiliate/visit/$code" $tok.bob).Status -eq 200)
Check 'the visit counter shows one click' (((Api Get '/growth/affiliate/links' $tok.bob).Json.data | Where-Object { $_.code -eq $code }).clicks -eq 1)
Check 'an unknown code returns 404' ((Api Post '/growth/affiliate/visit/nope1234' $tok.alice).Status -eq 404)

$oc = (Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @(@{ productId = $p1; quantity = 2; affiliateCode = $code }) }).Json.data.order
Check 'an order with the code earns bob 10% of the item total ($20.00)' ((D $oc.affiliateCommission) -eq 20)
Check 'the commission comes out of the seller share: fee $10.00, seller $170.00' ((D $oc.platformFee) -eq 10 -and (D $oc.sellerAmount) -eq 170 -and (D $oc.totalAmount) -eq 200)
Check 'the commission starts as pending' ((Api Get '/growth/affiliate/earnings' $tok.bob).Json.data.pendingUsd -eq 20)
Check 'alice pays' (Pay $tok.alice $oc.id)
Check 'it is still pending while the order is in progress' ((Api Get '/growth/affiliate/earnings' $tok.bob).Json.data.earnedUsd -eq 0)
Check 'carol delivers' (Deliver $oc.id)
$e = (Api Get '/growth/affiliate/earnings' $tok.bob).Json.data
Check 'delivery makes the commission earned' ($e.earnedUsd -eq 20 -and $e.pendingUsd -eq 0 -and $e.sales -eq 1)
Check 'a pending payout appears in bob transactions' ([bool]((Api Get '/commerce/transactions?limit=20' $tok.bob).Json.data | Where-Object { $_.type -eq 'payout' -and (D $_.amount) -eq 20 -and $_.status -eq 'pending' }))
Check 'the link list shows clicks, sales and earnings' ([bool]((Api Get '/growth/affiliate/links' $tok.bob).Json.data | Where-Object { $_.code -eq $code -and $_.orders -eq 1 -and $_.earnedUsd -eq 20 }))
Check 'bob gets the Affiliate badge' ([bool]((Points $tok.bob).badges | Where-Object { $_.key -eq 'affiliate' -and $_.earned }))
$ox = (Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @(@{ productId = $p1; quantity = 1; affiliateCode = $code }) }).Json.data.order
$null = Pay $tok.alice $ox.id
$null = Api Patch "/commerce/orders/$($ox.id)/status" $tok.alice @{ status = 'cancelled' }
Check 'a cancelled order voids its commission' ([int](Sql "SELECT count(*) FROM affiliate_commissions WHERE order_id = '$($ox.id)' AND status = 'cancelled';") -eq 1 -and (Api Get '/growth/affiliate/earnings' $tok.bob).Json.data.earnedUsd -eq 20)
$ob = (Api Post '/commerce/orders' $tok.bob @{ businessId = $bizId; items = @(@{ productId = $p1; quantity = 1; affiliateCode = $code }) }).Json.data.order
Check 'bob buying through his own link earns nothing' ((D $ob.affiliateCommission) -eq 0)
$ow = (Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @(@{ productId = $p2; quantity = 1; affiliateCode = $code }) }).Json.data.order
Check "a code for a different product is ignored, the purchase still works" ($ow.id -and (D $ow.affiliateCommission) -eq 0)
$og = Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @(@{ productId = $p1; quantity = 1; affiliateCode = 'garbage1' }) }
Check 'a made-up code is ignored, the purchase still works' ($og.Status -in 200, 201 -and (D $og.Json.data.order.affiliateCommission) -eq 0)
$null = Api Put '/growth/affiliate/programme' $tok.carol @{ ratePercent = 0 }
$on = (Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @(@{ productId = $p1; quantity = 1; affiliateCode = $code }) }).Json.data.order
Check 'with the programme switched off the code earns nothing' ((D $on.affiliateCommission) -eq 0)
Check 'the link reports as inactive' ((Api Post "/growth/affiliate/visit/$code" $tok.alice).Json.data.active -eq $false)
$null = Api Put '/growth/affiliate/programme' $tok.carol @{ ratePercent = 10 }
Sql "UPDATE orders SET status = 'cancelled' WHERE customer_id IN ('$($id.alice)', '$($id.bob)') AND status = 'payment_pending';" | Out-Null

Section 'Shoppable posts'
$cp = Multi '/posts' $tok.carol @{ type = 'text'; caption = "Shop my picks smoke6 $run"; productIds = (Ids @($p1, $p2)) }
Check 'carol tags two of her own products in a post' ($cp.Status -in 200, 201 -and @($cp.Json.data.productIds).Count -eq 2)
$tp = (Api Get "/posts/$($cp.Json.data.id)/products" $tok.alice).Json.data
Check 'viewers get the tagged products with prices and the store name' (@($tp).Count -eq 2 -and ($tp | Where-Object { $_.id -eq $p1 }).businessName -like 'Carol Goods*' -and (D ($tp | Where-Object { $_.id -eq $p1 }).price) -eq 100)
Check "the seller's own post carries no affiliate code" (-not ($tp | Where-Object { $_.affiliateCode }))
Check 'the post itself lists the tagged product ids' (@((Api Get "/posts/$($cp.Json.data.id)" $tok.alice).Json.data.productIds).Count -eq 2)
$null = Api Put "/growth/deals/$p1" $tok.carol @{ dealPrice = 75; endsAt = $in2h }
$tp2 = (Api Get "/posts/$($cp.Json.data.id)/products" $tok.alice).Json.data
Check 'a running deal shows on the tagged product' ((D ($tp2 | Where-Object { $_.id -eq $p1 }).dealPrice) -eq 75)
$null = Api Delete "/growth/deals/$p1" $tok.carol
$bp2 = Multi '/posts' $tok.bob @{ type = 'text'; caption = "Bob recommends smoke6 $run"; productIds = (Ids @($p1)) }
Check "a creator can tag a seller's product when the seller pays affiliates" ($bp2.Status -in 200, 201)
$btp = (Api Get "/posts/$($bp2.Json.data.id)/products" $tok.alice).Json.data
Check "the creator's post carries bob's affiliate code" (@($btp).Count -eq 1 -and $btp[0].affiliateCode -eq $code)
$os = (Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @(@{ productId = $btp[0].id; quantity = 1; affiliateCode = $btp[0].affiliateCode }) }).Json.data.order
Check 'buying from the creator post pays the creator a commission ($10.00)' ((D $os.affiliateCommission) -eq 10)
$null = Api Patch "/commerce/orders/$($os.id)/status" $tok.alice @{ status = 'cancelled' }
Check 'a creator cannot tag a service they do not own (400)' ((Multi '/posts' $tok.bob @{ type = 'text'; caption = "x smoke6"; productIds = (Ids @($svc)) }).Status -eq 400)
Check "tagging more than 5 products is refused (400)" ((Multi '/posts' $tok.carol @{ type = 'text'; caption = "x smoke6"; productIds = (Ids @($p1, $p2, $svc, $p1, $p2, '00000000-0000-4000-8000-000000000001')) }).Status -eq 400)
Check 'a malformed product id is refused (400)' ((Multi '/posts' $tok.carol @{ type = 'text'; caption = "x smoke6"; productIds = (Ids @('not-a-uuid')) }).Status -eq 400)
Check 'a product that does not exist is refused (400)' ((Multi '/posts' $tok.carol @{ type = 'text'; caption = "x smoke6"; productIds = (Ids @('00000000-0000-4000-8000-000000000001')) }).Status -eq 400)
$null = Api Put '/growth/affiliate/programme' $tok.carol @{ ratePercent = 0 }
Check 'once the programme ends, others cannot tag the seller products (400)' ((Multi '/posts' $tok.dave @{ type = 'text'; caption = "x smoke6"; productIds = (Ids @($p1)) }).Status -eq 400)
Check 'an existing creator post stops carrying the code' (-not ((Api Get "/posts/$($bp2.Json.data.id)/products" $tok.alice).Json.data[0].affiliateCode))
$null = Api Put '/growth/affiliate/programme' $tok.carol @{ ratePercent = 10 }
Sql "UPDATE products SET status = 'archived' WHERE id = '$p2';" | Out-Null
Check 'archived products drop out of the tagged list' (@((Api Get "/posts/$($cp.Json.data.id)/products" $tok.alice).Json.data).Count -eq 1)
Sql "UPDATE products SET status = 'active' WHERE id = '$p2';" | Out-Null
$fp = Multi '/posts' $tok.carol @{ type = 'text'; caption = "Followers only smoke6 $run"; visibility = 'followers'; productIds = (Ids @($p1)) }
Check 'a followers-only shoppable post can be created' ($fp.Status -in 200, 201)
Check 'a non-follower cannot see its products (404)' ((Api Get "/posts/$($fp.Json.data.id)/products" $tok.dave).Status -eq 404)
Check 'the author can' ((Api Get "/posts/$($fp.Json.data.id)/products" $tok.carol).Status -eq 200)

Sql "DELETE FROM loyalty_events WHERE user_id IN $testUsers; DELETE FROM loyalty_accounts WHERE user_id IN $testUsers; UPDATE business_profiles SET affiliate_rate = 0 WHERE user_id IN $testUsers; UPDATE products SET deal_price = NULL, deal_ends_at = NULL WHERE business_id = '$bizId'; UPDATE orders SET status = 'cancelled' WHERE customer_id IN $testUsers AND status = 'payment_pending';" | Out-Null

Write-Host "`n==== $($script:pass) passed, $($script:fail) failed ====" -ForegroundColor $(if ($script:fail) { 'Red' } else { 'Green' })
if ($script:fail) { $script:failures | ForEach-Object { Write-Host " - $_" -ForegroundColor Red }; exit 1 }
