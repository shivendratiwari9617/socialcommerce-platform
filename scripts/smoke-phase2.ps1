# Phase 2 API regression test: business setup, products, server-side pricing, orders, stock, payments (mock mode),
# fulfilment workflow, refunds, bookings, commission, tips. Run after smoke-phase1 prerequisites:
#   powershell -File scripts\create-test-accounts.ps1
#   powershell -File scripts\smoke-phase2.ps1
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
  $out = Join-Path $env:TEMP "smoke2-$([guid]::NewGuid()).json"
  $curlArgs = @('-s', '-o', $out, '-w', '%{http_code}', '-X', 'POST', "$Base$path", '-H', "Authorization: Bearer $token")
  foreach ($k in $fields.Keys) { $curlArgs += @('-F', ('{0}={1}' -f $k, ($fields[$k] -replace '"', '\"'))) }
  $status = [int](& curl.exe @curlArgs)
  $json = $null; if (Test-Path $out) { try { $json = Get-Content $out -Raw | ConvertFrom-Json } catch {}; Remove-Item $out -Force }
  [pscustomobject]@{ Status = $status; Json = $json }
}

function Check($name, $cond, $detail = '') {
  if ($cond) { $script:pass++; Write-Host "  PASS  $name" -ForegroundColor Green }
  else { $script:fail++; $script:failures += $name; Write-Host "  FAIL  $name $detail" -ForegroundColor Red }
}
function Section($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function HasNotif($token, $type, $actorId = $null) {
  Start-Sleep -Seconds 2
  $r = Api Get '/notifications?limit=50' $token
  [bool]($r.Json.data | Where-Object { $_.type -eq $type -and ((-not $actorId) -or $_.actorId -eq $actorId) })
}
function Money($v) { [math]::Round([double]$v, 2) }

Section 'Setup'
$tok = @{}; $id = @{}
foreach ($n in 'alice', 'bob', 'carol', 'dave') {
  $r = Api Post '/auth/login' $null @{ identifier = "test_$n"; password = $password }
  $tok[$n] = $r.Json.data.tokens.accessToken; $id[$n] = $r.Json.data.user.id
  Check "login test_$n" ([bool]$tok[$n])
}
$cfg = (Api Get '/commerce/config' $tok.alice).Json.data
Check 'payments run in mock mode locally' ($cfg.mode -eq 'mock')
Check 'commission rate is 5%' ([double]$cfg.commissionRate -eq 0.05)

Section 'Business profile and catalogue'
Check 'a business name that is too short is rejected (400)' ((Api Post '/business/profile' $tok.carol @{ businessName = 'x' }).Status -eq 400)
$bp = Api Post '/business/profile' $tok.carol @{ businessName = "Carol Goods $run"; category = 'retail'; city = 'Mumbai' }
Check 'carol creates a business profile (or already has one)' ($bp.Status -in 200, 201, 409)
$biz = (Api Get '/business/profile/me' $tok.carol).Json.data
$bizId = $biz.id
Check 'business profile is readable' ([bool]$bizId)
Check 'a second profile for the same user is refused (409)' ((Api Post '/business/profile' $tok.carol @{ businessName = 'Another' }).Status -eq 409)

$prod = Multi "/business/profile/$bizId/products" $tok.carol @{ name = "Widget $run"; description = 'A widget'; type = 'physical'; price = '20.00'; stockQuantity = '3' }
$pid1 = $prod.Json.data.id
Check 'carol creates a physical product with stock' ($prod.Status -in 200, 201 -and $pid1) "(status $($prod.Status))"
$svc = Multi "/business/profile/$bizId/products" $tok.carol @{ name = "Consult $run"; type = 'service'; price = '50.00' }
$pidSvc = $svc.Json.data.id
Check 'carol creates a bookable service' ($svc.Status -in 200, 201 -and $pidSvc)
Check 'negative price is rejected (400)' ((Multi "/business/profile/$bizId/products" $tok.carol @{ name = 'Bad'; price = '-5' }).Status -eq 400)
Check "another user cannot add products to carol's business (403)" ((Multi "/business/profile/$bizId/products" $tok.dave @{ name = 'Hijack'; price = '5' }).Status -eq 403)
Check 'storefront lists both products publicly' (@((Api Get "/business/profile/$bizId/products?limit=100" $tok.dave).Json.data | Where-Object { $_.id -in $pid1, $pidSvc }).Count -eq 2)
Check "a non-owner cannot edit a product (403)" ((Api Patch "/business/products/$pid1" $tok.dave @{ price = 1 }).Status -eq 403)
Check 'owner edits the product description' ((Api Patch "/business/products/$pid1" $tok.carol @{ description = 'Updated widget' }).Json.data.description -eq 'Updated widget')
Check 'seller management list is owner-only (403)' ((Api Get "/business/profile/$bizId/products/manage" $tok.dave).Status -eq 403)
Check 'seller management list works for the owner' ((Api Get "/business/profile/$bizId/products/manage" $tok.carol).Status -eq 200)

Section 'Orders: pricing, stock and payment'
$o1 = Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @(@{ productId = $pid1; quantity = 2; price = 0.01 }); shippingAddress = @{ fullName = 'Alice'; line1 = '1 Road'; city = 'Mumbai'; postalCode = '400001'; country = 'IN' } }
$order1 = $o1.Json.data.order
Check 'alice creates an order' ($o1.Status -in 200, 201 -and $order1.id) "(status $($o1.Status))"
Check 'total uses the catalogue price, not the client price (40.00)' ((Money $order1.totalAmount) -eq 40.00)
Check 'platform fee is 5% (2.00) and seller share 38.00' ((Money $order1.platformFee) -eq 2.00 -and (Money $order1.sellerAmount) -eq 38.00)
Check 'ordering more than the stock is refused (409)' ((Api Post '/commerce/orders' $tok.bob @{ businessId = $bizId; items = @(@{ productId = $pid1; quantity = 5 }) }).Status -eq 409)
Check 'a service cannot be ordered (400)' ((Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @(@{ productId = $pidSvc; quantity = 1 }) }).Status -eq 400)
Check 'the seller cannot buy from their own business (400)' ((Api Post '/commerce/orders' $tok.carol @{ businessId = $bizId; items = @(@{ productId = $pid1; quantity = 1 }) }).Status -eq 400)
Check 'an empty order is rejected (400)' ((Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @() }).Status -eq 400)
Check "an unpaid order is not shown to the seller" (-not ((Api Get "/commerce/orders/business/$bizId" $tok.carol).Json.data | Where-Object { $_.id -eq $order1.id }))
Check "another user cannot confirm alice's order (404)" ((Api Post "/commerce/orders/$($order1.id)/confirm" $tok.dave).Status -eq 404)
$c1 = Api Post "/commerce/orders/$($order1.id)/confirm" $tok.alice
Check 'alice pays (mock) and the order becomes paid' ($c1.Json.data.status -eq 'paid')
Check 'paying twice is refused (400)' ((Api Post "/commerce/orders/$($order1.id)/confirm" $tok.alice).Status -eq 400)
Check 'stock dropped from 3 to 1' ((Api Get "/business/products/$pid1" $tok.alice).Json.data.stockQuantity -eq 1)
Check 'seller gets a new-order notification naming the buyer' (HasNotif $tok.carol 'order_update' $id.alice)
Check 'buyer gets an order-confirmed notification' (HasNotif $tok.alice 'order_update')
$o2 = Api Post '/commerce/orders' $tok.bob @{ businessId = $bizId; items = @(@{ productId = $pid1; quantity = 1 }) }
$order2 = $o2.Json.data.order
Check 'bob orders the last unit' ($o2.Status -in 200, 201)
Check 'bob pays and the product sells out' ((Api Post "/commerce/orders/$($order2.id)/confirm" $tok.bob).Json.data.status -eq 'paid')
Check 'product is now out of stock' ((Api Get "/business/products/$pid1" $tok.alice).Json.data.status -eq 'out_of_stock')
Check 'an out-of-stock product cannot be ordered' ((Api Post '/commerce/orders' $tok.alice @{ businessId = $bizId; items = @(@{ productId = $pid1; quantity = 1 }) }).Status -in 400, 409)

Section 'Seller order management'
$bo = (Api Get "/commerce/orders/business/$bizId" $tok.carol).Json.data
Check 'seller sees the paid orders with buyer details' ($bo | Where-Object { $_.id -eq $order1.id -and $_.customer.username -eq 'test_alice' })
Check "another user cannot list the business's orders (403)" ((Api Get "/commerce/orders/business/$bizId" $tok.dave).Status -eq 403)
Check 'seller cannot skip straight to shipped (400)' ((Api Patch "/commerce/orders/$($order1.id)/status" $tok.carol @{ status = 'shipped' }).Status -eq 400)
Check 'a buyer cannot mark an order shipped (400)' ((Api Patch "/commerce/orders/$($order1.id)/status" $tok.alice @{ status = 'shipped' }).Status -eq 400)
Check 'seller moves the order to processing' ((Api Patch "/commerce/orders/$($order1.id)/status" $tok.carol @{ status = 'processing' }).Json.data.status -eq 'processing')
Check 'buyer can no longer cancel once processing (400)' ((Api Patch "/commerce/orders/$($order1.id)/status" $tok.alice @{ status = 'cancelled' }).Status -eq 400)
Check 'seller ships it' ((Api Patch "/commerce/orders/$($order1.id)/status" $tok.carol @{ status = 'shipped' }).Json.data.status -eq 'shipped')
Check 'buyer is told it shipped' (HasNotif $tok.alice 'order_update' $id.carol)
Check 'seller marks it delivered' ((Api Patch "/commerce/orders/$($order1.id)/status" $tok.carol @{ status = 'delivered' }).Json.data.status -eq 'delivered')
Check 'a delivered order cannot be cancelled (400)' ((Api Patch "/commerce/orders/$($order1.id)/status" $tok.carol @{ status = 'cancelled' }).Status -eq 400)
Check "buyer reads their own order" ((Api Get "/commerce/orders/$($order1.id)" $tok.alice).Json.data.id -eq $order1.id)
Check "a stranger cannot read the order (404)" ((Api Get "/commerce/orders/$($order1.id)" $tok.dave).Status -eq 404)
Check 'order history shows the business name' ((Api Get '/commerce/orders/me?limit=50' $tok.alice).Json.data | Where-Object { $_.id -eq $order1.id -and $_.business.businessName -like 'Carol Goods*' })

Section 'Cancellation and refund'
$cancel = Api Patch "/commerce/orders/$($order2.id)/status" $tok.bob @{ status = 'cancelled' }
Check 'buyer cancels a paid order and it is refunded' ($cancel.Json.data.status -eq 'refunded')
Check 'stock is restored and the product is active again' ((Api Get "/business/products/$pid1" $tok.alice).Json.data.status -eq 'active')
Check 'a refund transaction exists for the buyer' ([bool]((Api Get '/commerce/transactions?limit=50' $tok.bob).Json.data | Where-Object { $_.type -eq 'refund' -and $_.orderId -eq $order2.id }))
Check 'seller is told about the cancellation' (HasNotif $tok.carol 'order_update' $id.bob)

Section 'Commission and analytics'
$dash = (Api Get "/analytics/business/$bizId/dashboard" $tok.carol).Json.data
Check 'dashboard counts the delivered order' ($dash.orders.total -ge 1)
Check 'dashboard shows platform fees from delivered orders' ([double]$dash.orders.platformFees -ge 2.0)
Check 'net revenue plus fees and affiliate commissions equals gross revenue' ((Money ([double]$dash.orders.netRevenue + [double]$dash.orders.platformFees + [double]$dash.orders.affiliateCommissions)) -eq (Money $dash.orders.revenue))
Check "another user cannot read the business dashboard" ((Api Get "/analytics/business/$bizId/dashboard" $tok.dave).Status -in 403, 404)

Section 'Bookings'
$past = (Get-Date).AddDays(-1).ToString('o')
$future = (Get-Date).AddDays(2).ToString('o')
Check 'booking in the past is refused (400)' ((Api Post '/commerce/bookings' $tok.alice @{ productId = $pidSvc; scheduledAt = $past }).Status -eq 400)
Check 'a physical product cannot be booked (400)' ((Api Post '/commerce/bookings' $tok.alice @{ productId = $pid1; scheduledAt = $future }).Status -eq 400)
Check 'the seller cannot book their own service (400)' ((Api Post '/commerce/bookings' $tok.carol @{ productId = $pidSvc; scheduledAt = $future }).Status -eq 400)
$bk = Api Post '/commerce/bookings' $tok.alice @{ productId = $pidSvc; scheduledAt = $future; notes = 'morning please' }
$bookingId = $bk.Json.data.id
Check 'alice books the service' ($bk.Status -in 200, 201 -and $bookingId)
Check 'booking carries the 5% fee (2.50)' ((Money $bk.Json.data.platformFee) -eq 2.50)
Check 'seller is notified of the booking request' (HasNotif $tok.carol 'booking_update' $id.alice)
Check 'seller sees the booking with customer and service names' ((Api Get "/commerce/bookings/business/$bizId?limit=100" $tok.carol).Json.data | Where-Object { $_.id -eq $bookingId -and $_.customer.username -eq 'test_alice' -and $_.product.name -like 'Consult*' })
Check "another user cannot list the business's bookings (403)" ((Api Get "/commerce/bookings/business/$bizId" $tok.dave).Status -eq 403)
Check 'the customer cannot confirm their own booking (400)' ((Api Patch "/commerce/bookings/$bookingId/status" $tok.alice @{ status = 'confirmed' }).Status -eq 400)
Check 'seller confirms' ((Api Patch "/commerce/bookings/$bookingId/status" $tok.carol @{ status = 'confirmed' }).Json.data.status -eq 'confirmed')
Check 'customer is told it was confirmed' (HasNotif $tok.alice 'booking_update' $id.carol)
Check 'seller completes it' ((Api Patch "/commerce/bookings/$bookingId/status" $tok.carol @{ status = 'completed' }).Json.data.status -eq 'completed')
Check 'a completed booking cannot be cancelled (400)' ((Api Patch "/commerce/bookings/$bookingId/status" $tok.alice @{ status = 'cancelled' }).Status -eq 400)
$bk2 = Api Post '/commerce/bookings' $tok.alice @{ productId = $pidSvc; scheduledAt = $future }
Check 'customer cancels an upcoming booking' ((Api Patch "/commerce/bookings/$($bk2.Json.data.id)/status" $tok.alice @{ status = 'cancelled' }).Json.data.status -eq 'cancelled')
Check "customer's booking list shows service and business names" ((Api Get '/commerce/bookings/me?limit=50' $tok.alice).Json.data | Where-Object { $_.id -eq $bookingId -and $_.product.name -like 'Consult*' -and $_.business.businessName })
Check "a stranger cannot change a booking (404)" ((Api Patch "/commerce/bookings/$bookingId/status" $tok.dave @{ status = 'cancelled' }).Status -eq 404)

Section 'Product lifecycle'
Check 'owner archives the service' ((Api Delete "/business/products/$pidSvc" $tok.carol).Status -in 200, 204)
Check 'archived product disappears from the storefront' (-not ((Api Get "/business/profile/$bizId/products?limit=100" $tok.dave).Json.data | Where-Object { $_.id -eq $pidSvc }))
Check 'archived product cannot be booked (404)' ((Api Post '/commerce/bookings' $tok.alice @{ productId = $pidSvc; scheduledAt = $future }).Status -eq 404)
Check 'past orders still reference the archived/changed catalogue' ((Api Get "/commerce/orders/$($order1.id)" $tok.alice).Status -eq 200)

Section 'Tips'
$tip = Api Post '/commerce/tips' $tok.alice @{ recipientId = $id.bob; amount = 10 }
Check 'alice creates a $10 tip with a $0.50 fee' ((Money $tip.Json.data.tip.platformFee) -eq 0.50 -and $tip.Json.data.tip.status -eq 'pending')
Check 'the recipient cannot confirm it (403)' ((Api Post "/commerce/tips/$($tip.Json.data.tip.id)/confirm" $tok.bob).Status -eq 403)
Check 'the tipper confirms it' ((Api Post "/commerce/tips/$($tip.Json.data.tip.id)/confirm" $tok.alice).Json.data.status -eq 'succeeded')
Check 'the recipient is notified of the tip' (HasNotif $tok.bob 'system' $id.alice)
Check 'a tip over the limit is refused (400)' ((Api Post '/commerce/tips' $tok.alice @{ recipientId = $id.bob; amount = 1000 }).Status -eq 400)

Write-Host "`n==== $($script:pass) passed, $($script:fail) failed ====" -ForegroundColor $(if ($script:fail) { 'Red' } else { 'Green' })
if ($script:fail) { $script:failures | ForEach-Object { Write-Host " - $_" -ForegroundColor Red }; exit 1 }
