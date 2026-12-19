param([switch]$Build)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    if (!(Test-Path -LiteralPath '.tools\vista-local\application-local.properties')) {
        throw 'Start database/start-local.ps1 first, or configure your own environment per docs/backend.md.'
    }
    $jar = 'backend/target/vista-0.1.0.jar'
    if ($Build -or !(Test-Path -LiteralPath $jar)) {
        $maven = Join-Path $root '.tools\apache-maven-3.9.11\bin\mvn.cmd'
        if (!(Test-Path -LiteralPath $maven)) { $maven = 'mvn.cmd' }
        & $maven -B -ntp "-Dmaven.repo.local=$root\.tools\m2" -f backend/pom.xml package
        if ($LASTEXITCODE) { throw 'Maven build failed' }
    }
    if (!$env:VISTA_FFMPEG) {
        $binary = Join-Path $root '.tools\video\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v7.1.exe'
        if (Test-Path -LiteralPath $binary) { $env:VISTA_FFMPEG = $binary }
    }
    & java -jar $jar --spring.profiles.active=local --spring.config.additional-location=file:./.tools/vista-local/
} finally {
    Pop-Location
}
