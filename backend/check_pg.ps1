$PG_BIN = 'D:/laragon/bin/postgresql/postgresql-16.1-1-windows-x64-binaries/bin'
$PG_DATA = 'D:/laragon/data/postgresql-16'
Write-Host '=== pg_controldata ==='
$env:PATH = $PG_BIN + ';' + $env:PATH
& "$PG_BIN\pg_controldata.exe" "$PG_DATA" 2>&1 | Select-Object -First 20
Write-Host '=== pg_ctl status ==='
& "$PG_BIN\pg_ctl.exe" -D "$PG_DATA" status 2>&1 | Select-Object -First 5
Write-Host '=== check pg_control exists ==='
Test-Path "$PG_DATA\global\pg_control"