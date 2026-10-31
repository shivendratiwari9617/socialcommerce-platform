# Creates fixed local test accounts through the public API. Safe to re-run: existing accounts are skipped.
# Usage (from repo root):  powershell -File scripts\create-test-accounts.ps1
param([string]$BaseUrl = 'http://localhost/api')

$password = 'Test@12345'
$accounts = @(
  @{ username = 'test_alice'; displayName = 'Alice Personal'; profileType = 'personal' },
  @{ username = 'test_bob';   displayName = 'Bob Creator';    profileType = 'creator' },
  @{ username = 'test_carol'; displayName = 'Carol Business'; profileType = 'business' },
  @{ username = 'test_dave';  displayName = 'Dave Personal';  profileType = 'personal' },
  @{ username = 'test_admin'; displayName = 'Admin Moderator'; profileType = 'personal' }
)

foreach ($a in $accounts) {
  $body = @{
    email = "$($a.username)@example.com"; username = $a.username; password = $password
    displayName = $a.displayName; profileType = $a.profileType
  } | ConvertTo-Json -Compress
  try {
    Invoke-RestMethod "$BaseUrl/auth/register" -Method Post -ContentType 'application/json' -Body $body | Out-Null
    Write-Host "created  $($a.username) ($($a.profileType))"
  } catch {
    $status = $_.Exception.Response.StatusCode.value__
    if ($status -eq 409) { Write-Host "exists   $($a.username)" }
    else { Write-Host "FAILED   $($a.username): $status $($_.ErrorDetails.Message)" }
  }
}
Write-Host "`nLogin with identifier test_alice / test_bob / test_carol / test_dave / test_admin and password $password"

# Roles cannot be self-assigned through the API, so promote the admin test account directly in the database
cmd /c "docker compose exec -T postgres psql -U scapp -d social_commerce -c ""UPDATE users SET role='admin' WHERE username='test_admin';"" 2>&1" | Out-Null
Write-Host 'test_admin promoted to admin role'
