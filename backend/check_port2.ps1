try {
    $p = Get-Process -Id 11364 -ErrorAction Stop
    $p | Select-Object Id, ProcessName, Path, FileVersionInfo | Format-List
    Write-Host '---'
} catch {
    Write-Host 'PID 11364 not found'
}

Write-Host '=== All processes with postgres/postmaster in Path ==='
Get-Process | Where-Object { $_.Path -like '*postgres*' } | Select-Object Id, ProcessName, Path | Format-Table -AutoSize

Write-Host '=== All listening TCP ports ==='
Get-NetTCPConnection | Where-Object { $_.State -eq 'Listen' } | Select-Object LocalAddress, LocalPort, OwningProcess | Format-Table -AutoSize
