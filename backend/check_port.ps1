Write-Host '=== Port 5432 listeners ==='
try {
    $tcp = Get-NetTCPConnection -LocalPort 5432 -ErrorAction Stop
    $tcp | Format-Table -AutoSize
} catch {
    Write-Host 'No listener on port 5432'
}
Write-Host '=== Postgres processes ==='
Get-Process | Where-Object { $_.Name -match 'postgres|postmaster' } | Select-Object Id, Name, Path | Format-Table -AutoSize
