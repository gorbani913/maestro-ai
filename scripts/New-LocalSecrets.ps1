$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repoRoot '.env'
if (-not (Test-Path -LiteralPath $envPath)) {
    Copy-Item -LiteralPath (Join-Path $repoRoot '.env.example') -Destination $envPath
}
$keys = @(
    'POSTGRES_ADMIN_PASSWORD', 'MORTGAGE_DB_PASSWORD', 'INTEGRATIONS_DB_PASSWORD',
    'AI_DB_PASSWORD', 'RABBITMQ_ADMIN_PASSWORD', 'MORTGAGE_RABBITMQ_PASSWORD',
    'INTEGRATIONS_RABBITMQ_PASSWORD', 'MORTGAGE_SERVICE_TOKEN',
    'INTEGRATIONS_SERVICE_TOKEN', 'AI_SERVICE_TOKEN',
    'REALTY_DB_PASSWORD', 'REALTY_SERVICE_TOKEN'
)
$lines = Get-Content -LiteralPath $envPath
foreach ($key in $keys) {
    if (-not ($lines -match ('^' + [regex]::Escape($key) + '='))) {
        $lines += ($key + '=')
    }
    $pattern = '^' + [regex]::Escape($key) + '=$'
    if ($lines -match $pattern) {
        $bytes = New-Object byte[] 32
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $value = -join ($bytes | ForEach-Object { $_.ToString('x2') })
        $lines = $lines -replace $pattern, ($key + '=' + $value)
    }
}
[System.IO.File]::WriteAllLines($envPath, [string[]]$lines, (New-Object System.Text.UTF8Encoding $false))
Write-Host 'Local .env is ready. Existing non-empty values were preserved.'
