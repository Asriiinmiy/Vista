param(
    [Parameter(Mandatory=$true)]
    [ValidatePattern('^[a-zA-Z0-9_]{3,32}$')]
    [string]$Username,
    [string]$MySqlBin = 'C:\Program Files\MySQL\MySQL Server 8.0\bin'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$config = Join-Path $root '.tools\vista-local\application-local.properties'
$client = Join-Path $MySqlBin 'mysql.exe'
$oldPassword = $env:MYSQL_PWD
try {
    $env:MYSQL_PWD = ((Get-Content -LiteralPath $config -TotalCount 1) -split '=', 2)[1]
    $sql = @"
START TRANSACTION;
INSERT INTO staff(actor,level_name)
SELECT a.id,'admin' FROM account a LEFT JOIN account_state s ON s.actor=a.id
WHERE BINARY a.username='$Username' AND s.closed IS NULL AND NOT COALESCE(s.suspended,FALSE)
ON DUPLICATE KEY UPDATE level_name='admin';
INSERT INTO operation_log(actor,operation,target,reason,performed)
SELECT a.id,'admin',a.id,'Local CLI',ROUND(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000)
FROM account a JOIN staff f ON a.id=f.actor LEFT JOIN account_state s ON a.id=s.actor
WHERE BINARY a.username='$Username' AND s.closed IS NULL AND NOT COALESCE(s.suspended,FALSE) AND f.level_name='admin';
SELECT ROW_COUNT();
COMMIT;
"@
    $changed = & $client --no-defaults --ssl-mode=REQUIRED --host=127.0.0.1 --port=3307 --user=vista_app --batch --skip-column-names --default-character-set=utf8mb4 vista --execute $sql
    if ($LASTEXITCODE -ne 0 -or $changed -ne '1') {
        throw 'Unable to grant local administrator access. Check the exact username and account status.'
    }
    Write-Output 'Local administrator enabled. Sign in with this account and visit http://127.0.0.1:5173/ops'
} finally {
    $env:MYSQL_PWD = $oldPassword
}
