$PG_BIN = 'D:/laragon/bin/postgresql/postgresql-16.1-1-windows-x64-binaries/bin'
$PG_DATA = 'D:/laragon/data/postgresql-16'
$log = "$PG_DATA\server5.log"
if (Test-Path $log) { Remove-Item $log -Force }
& "$PG_BIN\postgres.exe" -D "$PG_DATA" -p 5433 -l "$log"
$exit = $LASTEXITCODE
Write-Host "postgres.exe exit: $exit"
Write-Host '=== server5.log ==='
Get-Content $log -Tail 15
Write-Host '=== postgres procs ==='
Get-Process | Where-Object { $_.Name -eq 'postgres' } | Select-Object Id, ProcessName
