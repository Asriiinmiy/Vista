param([string]$MySqlBin = 'C:\Program Files\MySQL\MySQL Server 8.0\bin')
$ErrorActionPreference = 'Stop'
$server = Join-Path $MySqlBin 'mysqld.exe'
if (!(Test-Path -LiteralPath $server)) { throw 'Specify MySQL 8 via -MySqlBin' }
$root = Split-Path -Parent $PSScriptRoot
$work = Join-Path $root '.tools\vista-local'
$data = Join-Path $work 'data'
$init = Join-Path $work 'bootstrap.sql'
$config = Join-Path $work 'application-local.properties'
$base = Split-Path -Parent $MySqlBin
New-Item -ItemType Directory -Force $work | Out-Null
function New-VistaSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [Convert]::ToBase64String($bytes)
}
$common = @('--no-defaults', "--basedir=$base", "--datadir=$data", '--character-set-server=utf8mb4', '--collation-server=utf8mb4_0900_ai_ci')
if (!(Test-Path -LiteralPath $data)) {
    if (Test-Path -LiteralPath $config) { throw 'Local config already exists without its data directory.' }
    $appPassword = New-VistaSecret
    $adminPassword = New-VistaSecret
    $key = New-VistaSecret
    @(
        "ALTER USER 'root'@'localhost' IDENTIFIED BY '$adminPassword';"
        "CREATE DATABASE IF NOT EXISTS vista CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
        "CREATE USER IF NOT EXISTS 'vista_app'@'127.0.0.1' IDENTIFIED BY '$appPassword';"
        "GRANT SELECT,INSERT,UPDATE,DELETE,CREATE,ALTER,INDEX,REFERENCES ON vista.* TO 'vista_app'@'127.0.0.1';"
    ) | Set-Content -Encoding ascii $init
    @("spring.datasource.password=$appPassword","vista.jwt-key=$key") | Set-Content -Encoding ascii $config
    @('[client]','user=root',"password=$adminPassword",'host=127.0.0.1','port=3307','protocol=tcp') | Set-Content -Encoding ascii "$work\admin.cnf"
    & $server @common --initialize-insecure "--log-error=$work\initialize.log"
    if ($LASTEXITCODE) { throw "Database initialization failed. Check $work\initialize.log" }
}
if (!(Test-Path -LiteralPath $config)) { throw 'Local DB credentials missing. Existing data left intact.' }
if (!(Test-Path -LiteralPath "$data\vista")) {
    if (!(Test-Path -LiteralPath $init)) { throw 'Missing local bootstrap SQL.' }
    $common += "--init-file=$init"
}
& $server @common --bind-address=127.0.0.1 --port=3307 --mysqlx=OFF --local-infile=OFF --secure-file-priv=NULL --console
exit $LASTEXITCODE
