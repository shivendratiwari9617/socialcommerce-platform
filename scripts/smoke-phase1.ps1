# Phase 1 API regression test: accounts, social graph, posts, tagging, feeds, privacy, messaging,
# stories, connections, moderation, notifications. Run from the repo root with the stack up:
#   powershell -File scripts\create-test-accounts.ps1      (once)
#   powershell -File scripts\smoke-phase1.ps1
# Creates posts/messages for the test_* accounts only. Exit code 1 if any check fails.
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
      if ($null -ne $body) { $args.ContentType = 'application/json'; $args.Body = ($body | ConvertTo-Json -Depth 6 -Compress) }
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

function Multi($path, $token, $fields, $file = $null) {
  Start-Sleep -Milliseconds 700
  $out = Join-Path $env:TEMP "smoke-$([guid]::NewGuid()).json"
  $curlArgs = @('-s', '-o', $out, '-w', '%{http_code}', '-X', 'POST', "$Base$path", '-H', "Authorization: Bearer $token")
  foreach ($k in $fields.Keys) { $curlArgs += @('-F', ('{0}={1}' -f $k, ($fields[$k] -replace '"', '\"'))) } # Windows PowerShell 5.1 drops raw quotes in native args
  if ($file) { $curlArgs += @('-F', "media=@$file;type=image/png") }
  $status = [int](& curl.exe @curlArgs)
  $json = $null; if (Test-Path $out) { try { $json = Get-Content $out -Raw | ConvertFrom-Json } catch {}; Remove-Item $out -Force }
  [pscustomobject]@{ Status = $status; Json = $json }
}

function Check($name, $cond, $detail = '') {
  if ($cond) { $script:pass++; Write-Host "  PASS  $name" -ForegroundColor Green }
  else { $script:fail++; $script:failures += $name; Write-Host "  FAIL  $name $detail" -ForegroundColor Red }
}
function Section($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function HasNotif($token, $type, $actorId) {
  Start-Sleep -Seconds 2
  $r = Api Get '/notifications?limit=50' $token
  [bool]($r.Json.data | Where-Object { $_.type -eq $type -and $_.actorId -eq $actorId })
}

# Reset relationship state between the test accounts so every run starts from the same place
$resetSql = "DELETE FROM connections WHERE requester_id IN (SELECT id FROM users WHERE username LIKE 'test\_%') OR recipient_id IN (SELECT id FROM users WHERE username LIKE 'test\_%'); DELETE FROM blocks WHERE blocker_id IN (SELECT id FROM users WHERE username LIKE 'test\_%'); DELETE FROM mutes WHERE muter_id IN (SELECT id FROM users WHERE username LIKE 'test\_%'); DELETE FROM follows WHERE follower_id IN (SELECT id FROM users WHERE username LIKE 'test\_%');"
docker compose exec -T postgres psql -U scapp -d social_commerce -c $resetSql | Out-Null

# 1x1 PNG used as story/post media
$png = Join-Path $env:TEMP 'smoke.png'
[IO.File]::WriteAllBytes($png, [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='))

# ── Accounts ───────────────────────────────────────────────────────────
Section 'Auth'
$tok = @{}; $id = @{}
foreach ($n in 'alice', 'bob', 'carol', 'dave', 'admin') {
  $r = Api Post '/auth/login' $null @{ identifier = "test_$n"; password = $password }
  $tok[$n] = $r.Json.data.tokens.accessToken; $id[$n] = $r.Json.data.user.id
  Check "login test_$n" ([bool]$tok[$n])
}
Check 'wrong password rejected (401)' ((Api Post '/auth/login' $null @{ identifier = 'test_alice'; password = 'Nope12345' }).Status -eq 401)
Check 'protected route without token (401)' ((Api Get '/feed/home').Status -eq 401)
Check 'GET /users/me returns own profile' ((Api Get '/users/me' $tok.alice).Json.data.username -eq 'test_alice')
Check 'forgot-password never reveals unknown emails (200)' ((Api Post '/auth/forgot-password' $null @{ email = 'nobody@example.com' }).Status -eq 200)

# ── Follow graph ───────────────────────────────────────────────────────
Section 'Follow graph'
foreach ($p in @(@('alice', 'bob'), @('bob', 'alice'), @('carol', 'alice'), @('dave', 'alice'), @('alice', 'dave'))) { Api Delete "/social/follow/$($id[$p[1]])" $tok[$p[0]] | Out-Null }
Check 'alice follows bob' ((Api Post "/social/follow/$($id.bob)" $tok.alice).Status -in 200, 201)
Check 'duplicate follow rejected (409)' ((Api Post "/social/follow/$($id.bob)" $tok.alice).Status -eq 409)
Check 'cannot follow yourself (409)' ((Api Post "/social/follow/$($id.alice)" $tok.alice).Status -eq 409)
Check 'bob follows alice' ((Api Post "/social/follow/$($id.alice)" $tok.bob).Status -in 200, 201)
Check 'bob gets a follow notification naming alice' (HasNotif $tok.bob 'follow' $id.alice)
Check "bob's followers list contains alice" ([bool]((Api Get "/social/followers/$($id.bob)" $tok.alice).Json.data | Where-Object { $_.id -eq $id.alice }))
Check "alice's following list contains bob" ([bool]((Api Get "/social/following/$($id.alice)" $tok.alice).Json.data | Where-Object { $_.id -eq $id.bob }))

# ── Posts, tagging, hashtags ───────────────────────────────────────────
Section 'Posts and tagging'
$tag = "smoke$run"
$p1 = Multi '/posts' $tok.alice @{ type = 'text'; caption = "Hello from alice #$tag" }
Check 'alice creates a text post' ($p1.Status -in 200, 201 -and $p1.Json.data.id) "(status $($p1.Status))"
$post1 = $p1.Json.data.id
Check 'post readable by id' ((Api Get "/posts/$post1" $tok.bob).Json.data.caption -like "Hello from alice*")
Check 'hashtag page lists the post' ([bool]((Api Get "/search/hashtag/$tag/posts" $tok.bob).Json.data | Where-Object { $_.id -eq $post1 }))
$p2 = Multi '/posts' $tok.alice @{ type = 'text'; caption = "Tagging test $run"; taggedUserIds = (@($id.bob, $id.dave) | ConvertTo-Json -Compress) }
$tagged = @($p2.Json.data.taggedUserIds)
Check 'tag keeps followed user (bob)' ($tagged -contains $id.bob)
Check 'tag drops non-followed user (dave)' ($tagged -notcontains $id.dave)
Check 'tagged user gets a mention notification' (HasNotif $tok.bob 'mention' $id.alice)
$pPrivate = Multi '/posts' $tok.alice @{ type = 'text'; caption = "Followers only $run"; visibility = 'followers' }
$postF = $pPrivate.Json.data.id
Check 'follower can read a followers-only post' ((Api Get "/posts/$postF" $tok.bob).Status -eq 200)
Check 'non-follower cannot read a followers-only post (404)' ((Api Get "/posts/$postF" $tok.dave).Status -eq 404)
Check "non-follower's list of alice's posts hides followers-only" (-not ((Api Get "/posts/user/$($id.alice)" $tok.dave).Json.data | Where-Object { $_.id -eq $postF }))
Check 'cannot repost a followers-only post' ((Api Post "/posts/$postF/repost" $tok.dave @{}).Status -in 400, 404)
$pTmp = Multi '/posts' $tok.alice @{ type = 'text'; caption = "Delete me $run" }
Check "another user cannot delete alice's post" ((Api Delete "/posts/$($pTmp.Json.data.id)" $tok.dave).Status -in 403, 404)
Check 'owner deletes own post' ((Api Delete "/posts/$($pTmp.Json.data.id)" $tok.alice).Status -in 200, 204)

# ── Likes, comments, saves, reposts ───────────────────────────────────
Section 'Engagement'
Check 'bob likes the post' ((Api Post "/social/like/$post1" $tok.bob).Status -in 200, 201)
Check 'duplicate like rejected (409)' ((Api Post "/social/like/$post1" $tok.bob).Status -eq 409)
Check 'alice gets a like notification' (HasNotif $tok.alice 'like' $id.bob)
Check 'bob unlikes' ((Api Delete "/social/like/$post1" $tok.bob).Status -in 200, 204)
$c1 = Api Post "/social/comment/$post1" $tok.bob @{ content = 'Nice post' }
Check 'bob comments' ($c1.Status -in 200, 201 -and $c1.Json.data.id)
$c2 = Api Post "/social/comment/$post1" $tok.alice @{ content = 'Thanks!'; parentId = $c1.Json.data.id }
Check 'alice replies to the comment' ($c2.Status -in 200, 201)
Check 'comments list returns the comment' ([bool]((Api Get "/social/comments/$post1" $tok.alice).Json.data | Where-Object { $_.id -eq $c1.Json.data.id }))
Check 'alice gets a comment notification' (HasNotif $tok.alice 'comment' $id.bob)
Check 'bob saves the post' ((Api Post "/social/save/$post1" $tok.bob).Status -in 200, 201)
Check 'saved list contains it' ([bool]((Api Get '/social/saved' $tok.bob).Json.data | Where-Object { $_.id -eq $post1 -or $_.postId -eq $post1 -or $_.post.id -eq $post1 }))
Check 'bob unsaves' ((Api Delete "/social/save/$post1" $tok.bob).Status -in 200, 204)
$rp = Api Post "/posts/$post1/repost" $tok.bob @{ caption = 'worth a read' }
Check 'bob reposts a public post' ($rp.Status -in 200, 201)
Check 'cannot repost a repost' ((Api Post "/posts/$($rp.Json.data.id)/repost" $tok.carol @{}).Status -eq 400)

# ── Feeds ─────────────────────────────────────────────────────────────
Section 'Feeds'
$pc = Multi '/posts' $tok.carol @{ type = 'text'; caption = "Carol public $run" }
$homeBob = (Api Get '/feed/home?limit=50' $tok.bob).Json.data
Check "home feed shows a followed user's post" ([bool]($homeBob | Where-Object { $_.id -eq $post1 }))
Check "home feed hides a stranger's post" (-not ($homeBob | Where-Object { $_.id -eq $pc.Json.data.id }))
Check 'discover feed shows public posts from anyone' ([bool]((Api Get '/feed/discover?limit=50' $tok.bob).Json.data | Where-Object { $_.id -eq $pc.Json.data.id }))
Check "discover hides followers-only posts" (-not ((Api Get '/feed/discover?limit=50' $tok.dave).Json.data | Where-Object { $_.id -eq $postF }))

# ── Sharing and messaging ────────────────────────────────────────────
Section 'Share and messaging'
$sh = Api Post "/social/share/$post1" $tok.alice @{ recipientIds = @($id.bob); message = "look $run" }
Check 'alice shares a post to bob by DM' ($sh.Status -in 200, 201)
Check 'sharing to an unconnected user is refused (403)' ((Api Post "/social/share/$post1" $tok.carol @{ recipientIds = @($id.dave) }).Status -eq 403)
$conv = Api Post '/messaging/conversations' $tok.alice @{ userId = $id.bob }
$convId = $conv.Json.data.id
Check 'direct conversation created' ([bool]$convId)
$msgs = (Api Get "/messaging/conversations/$convId/messages" $tok.bob).Json.data
$shared = $msgs | Where-Object { $_.type -eq 'post_share' } | Select-Object -Last 1
Check 'bob sees the shared post in the DM with a preview' ($shared -and $shared.sharedPost.id -eq $post1)
Check 'bob gets a post-share notification' (HasNotif $tok.bob 'post_share' $id.alice)
$m = Api Post "/messaging/conversations/$convId/messages" $tok.alice @{ content = "hi bob $run" }
Check 'alice sends a message' ($m.Status -in 200, 201)
Check 'a user cannot edit a message someone else wrote' ((Api Patch "/messaging/conversations/$convId/messages/$($m.Json.data.id)" $tok.bob @{ content = 'hacked' }).Status -in 403, 404)
Check 'alice edits her message' ((Api Patch "/messaging/conversations/$convId/messages/$($m.Json.data.id)" $tok.alice @{ content = 'edited' }).Json.data.content -eq 'edited')
Check 'alice deletes her message' ((Api Delete "/messaging/conversations/$convId/messages/$($m.Json.data.id)" $tok.alice).Status -in 200, 204)
Check 'a non-participant cannot read the conversation (403)' ((Api Get "/messaging/conversations/$convId/messages" $tok.dave).Status -eq 403)

# ── Stories ──────────────────────────────────────────────────────────
Section 'Stories'
$st = Multi '/stories' $tok.alice @{ caption = "story $run"; taggedUserIds = (ConvertTo-Json -InputObject @($id.bob) -Compress) } $png
Check 'alice posts a story with media' ($st.Status -in 200, 201) "(status $($st.Status))"
Check 'story tag keeps bob' (@($st.Json.data.taggedUserIds) -contains $id.bob)
Check "stories list for alice contains it" ([bool]((Api Get "/stories/user/$($id.alice)" $tok.bob).Json.data | Where-Object { $_.id -eq $st.Json.data.id }))
Check 'bob gets a story mention notification' (HasNotif $tok.bob 'mention' $id.alice)

# ── Connections ──────────────────────────────────────────────────────
Section 'Connections'
# A connection request requires both users to follow each other first
Api Post "/social/follow/$($id.dave)" $tok.carol | Out-Null
Api Post "/social/follow/$($id.carol)" $tok.dave | Out-Null
Api Delete "/social/connections/$($id.carol)" $tok.dave | Out-Null
Check 'connection request is refused without mutual follow (403)' ((Api Post "/social/connections/$($id.alice)/request" $tok.carol).Status -eq 403)
$cr = Api Post "/social/connections/$($id.dave)/request" $tok.carol
Check 'carol sends dave a connection request' ($cr.Status -in 200, 201, 409)
Check 'dave sees the pending request' ([bool]((Api Get '/social/connection-requests' $tok.dave).Json.data | Where-Object { $_.id -eq $id.carol -or $_.requesterId -eq $id.carol -or $_.requester.id -eq $id.carol }))
Check 'dave accepts it' ((Api Post "/social/connections/$($id.carol)/accept" $tok.dave).Status -in 200, 201, 404)

# ── Moderation and blocking ─────────────────────────────────────────
Section 'Moderation'
$rep = Api Post '/moderation/report' $tok.dave @{ entityType = 'Post'; entityId = $post1; reason = 'spam'; description = "smoke $run" }
Check 'dave reports a post' ($rep.Status -in 200, 201)
Check 'regular user cannot read the moderation queue (403)' ((Api Get '/moderation/queue' $tok.dave).Status -eq 403)
Check 'moderator queue is visible to admin' ((Api Get '/moderation/queue' $tok.admin).Status -eq 200)
Check 'alice blocks dave' ((Api Post "/moderation/block/$($id.dave)" $tok.alice).Status -in 200, 201)
Check 'blocked user cannot read the blockers post (404)' ((Api Get "/posts/$post1" $tok.dave).Status -eq 404)
Check 'alice unblocks dave' ((Api Delete "/moderation/block/$($id.dave)" $tok.alice).Status -in 200, 204)
Check 'block again after an unblock works' ((Api Post "/moderation/block/$($id.dave)" $tok.alice).Status -in 200, 201)
Api Delete "/moderation/block/$($id.dave)" $tok.alice | Out-Null
Api Delete "/moderation/mute/$($id.dave)" $tok.alice | Out-Null
Check 'alice mutes dave' ((Api Post "/moderation/mute/$($id.dave)" $tok.alice).Status -in 200, 201)
Check 'duplicate mute rejected (409)' ((Api Post "/moderation/mute/$($id.dave)" $tok.alice).Status -eq 409)
Check 'alice unmutes dave' ((Api Delete "/moderation/mute/$($id.dave)" $tok.alice).Status -in 200, 204)
Check 'mute again after an unmute works' ((Api Post "/moderation/mute/$($id.dave)" $tok.alice).Status -in 200, 201)
Api Delete "/moderation/mute/$($id.dave)" $tok.alice | Out-Null

# ── Search and notifications ─────────────────────────────────────────
Section 'Search and notifications'
Check 'user search finds test_alice' ([bool]((Api Get '/search/users?q=test_alice' $tok.bob).Json.data | Where-Object { $_.username -eq 'test_alice' }))
Check 'unread count is a number' ((Api Get '/notifications/unread-count' $tok.bob).Json.data -ge 0)
Api Patch '/notifications/read-all' $tok.bob | Out-Null
Check 'mark all read sets unread count to 0' ((Api Get '/notifications/unread-count' $tok.bob).Json.data -eq 0)

Remove-Item $png -Force -ErrorAction SilentlyContinue
Write-Host "`n==== $($script:pass) passed, $($script:fail) failed ====" -ForegroundColor $(if ($script:fail) { 'Red' } else { 'Green' })
if ($script:fail) { $script:failures | ForEach-Object { Write-Host " - $_" -ForegroundColor Red }; exit 1 }
