# Copies the app's "comdx" schema from one PostgreSQL database to another.
#   .\scripts\move-database.ps1 save   (from the old database to a file)
#   .\scripts\move-database.ps1 load   (from that file into the new, empty database)
# The copy holds patient data, so it is kept in Documents, outside the project.
param(
  [Parameter(Mandatory = $true)][ValidateSet("save", "load")][string]$Step,
  [string]$ConnectionString,
  [string]$Folder = (Join-Path ([Environment]::GetFolderPath("MyDocuments")) "comdx-move"),
  [string]$PgBin = "C:\Program Files\PostgreSQL\18\bin"
)
$ErrorActionPreference = "Stop"
$dump = Join-Path $Folder "comdx.dump"
$countsFile = Join-Path $Folder "row-counts.txt"

if (-not $ConnectionString) {
  $which = if ($Step -eq "save") { "OLD (Tokyo)" } else { "NEW (Singapore)" }
  $ConnectionString = Read-Host "Paste the Session pooler connection string of the $which database"
}
# The password is typed separately, so drop it from the address if it is there.
if ($ConnectionString.Trim() -notmatch '^(postgres(?:ql)?://[^:@/]+)(?::.*)?@([^@]+)$') {
  throw "That is not a connection string. It should start with postgresql://"
}
$url = "$($Matches[1])@$($Matches[2])"

$typed = -not $env:PGPASSWORD
if ($typed) {
  $secure = Read-Host "Database password (nothing shows while you type)" -AsSecureString
  $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}
if ($url -notmatch '@(127\.0\.0\.1|localhost)[:/]') { $env:PGSSLMODE = "require" }

function Invoke-Query([string]$Sql) {
  $rows = & "$PgBin\psql.exe" --no-psqlrc --tuples-only --no-align --set=ON_ERROR_STOP=1 "--dbname=$url" "--command=$Sql"
  if ($LASTEXITCODE -ne 0) { throw "Could not reach the database. Check the connection string and password." }
  $rows
}

# Sign-ins and reset codes are temporary and are not copied.
function Get-RowCounts {
  Invoke-Query @"
select table_name || '=' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from comdx.%I', table_name), false, true, '')))[1]::text
from information_schema.tables
where table_schema = 'comdx' and table_type = 'BASE TABLE' and table_name not in ('user_sessions', 'password_reset_tokens')
order by table_name
"@
}

try {
  if ($Step -eq "save") {
    $counts = @(Get-RowCounts)
    if (-not $counts) { throw "There is no comdx data in that database." }
    New-Item -ItemType Directory -Force -Path $Folder | Out-Null
    & "$PgBin\pg_dump.exe" --format=custom --no-owner --no-privileges --schema=comdx `
      --exclude-table-data=comdx.user_sessions --exclude-table-data=comdx.password_reset_tokens `
      "--file=$dump" "--dbname=$url"
    if ($LASTEXITCODE -ne 0) { throw "The copy failed. Nothing was changed." }
    Set-Content -LiteralPath $countsFile -Value $counts -Encoding utf8
    Write-Host "Saved $($counts.Count) tables to $dump"
  } else {
    if (-not (Test-Path -LiteralPath $dump)) { throw "Run the save step first; $dump does not exist." }
    if (Invoke-Query "select 1 from information_schema.schemata where schema_name = 'comdx'") {
      throw "That database already has a comdx schema, so nothing was loaded. Use a new, empty project."
    }
    & "$PgBin\pg_restore.exe" --no-owner --no-privileges --single-transaction --exit-on-error "--dbname=$url" $dump
    if ($LASTEXITCODE -ne 0) { throw "Loading failed and was rolled back." }
    $difference = Compare-Object @(Get-Content -LiteralPath $countsFile) @(Get-RowCounts)
    if ($difference) {
      $difference | Format-Table | Out-String | Write-Host
      throw "Row counts do not match. Keep using the old database and ask for help."
    }
    Write-Host "Loaded. Every table has the same number of rows as the old database."
  }
} finally {
  if ($typed) { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
  Remove-Item Env:PGSSLMODE -ErrorAction SilentlyContinue
}
