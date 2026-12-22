$ErrorActionPreference = "Stop"

$envPath = Join-Path (Get-Location) ".env"
if (-not (Test-Path $envPath)) {
  throw ".env was not found in the project root."
}

$lines = Get-Content $envPath
$databaseLines = @($lines | Where-Object { $_ -match "^\s*DATABASE_URL=" })
if ($databaseLines.Count -ne 1) {
  throw ".env must contain exactly one DATABASE_URL line."
}

$securePassword = Read-Host "Paste the NEW Supabase database password" -AsSecureString
$password = [Net.NetworkCredential]::new("", $securePassword).Password
if ([string]::IsNullOrWhiteSpace($password)) {
  throw "Database password cannot be empty."
}

$encodedPassword = [Uri]::EscapeDataString($password)
$databaseUrl = ($databaseLines[0] -replace "^\s*DATABASE_URL=", "").Trim()
if ($databaseUrl -notmatch "^(?<prefix>postgres(?:ql)?://[^:@/]+):[^@]*(?<suffix>@.+)$") {
  throw "DATABASE_URL is not a valid PostgreSQL URI."
}

$updatedUrl = "DATABASE_URL=$($Matches.prefix):$encodedPassword$($Matches.suffix)"
$updatedLines = $lines | ForEach-Object {
  if ($_ -match "^\s*DATABASE_URL=") { $updatedUrl } else { $_ }
}
$updatedLines | Set-Content $envPath
Write-Output "DATABASE_URL password updated securely."
