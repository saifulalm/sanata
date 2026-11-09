$proc = Get-Process -Name postgres -ErrorAction SilentlyContinue
if ($proc) {
    Write-Host "Postgres running: $($proc.Id -join ', ')"
    $proc | Select-Object Id, CommandLine | Format-Table -AutoSize
} else {
    Write-Host "No postgres process"
}
