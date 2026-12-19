param([string]$Name='Vista-source')
$ErrorActionPreference='Stop'
if ($Name -notmatch '^[A-Za-z0-9_-]+$') {throw 'Use a simple archive name.'}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = $PSScriptRoot
$dir = Join-Path $root 'delivery'
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$out = Join-Path $dir ($Name+'.zip')
if(Test-Path -LiteralPath $out){throw 'Archive already exists. Pass -Name with another archive name.'}
$singles = @(
 'Vista-Review/START-HERE.md','AGENTS.md','README.md','PRODUCT.md','Vista-Codex-Start.md','Vista-Codex-UI-Journal.md','.gitignore','package-source.ps1',
 'frontend/package.json','frontend/package-lock.json','frontend/tsconfig.json','frontend/vite.config.ts',
 'frontend/src/vendor/glasswork/LICENSE','frontend/.prettierrc','frontend/eslint.config.js','frontend/index.html',
 'backend/pom.xml','backend/start-local.ps1','backend/src/main/resources/application.yml',
 'database/start-local.ps1','database/grant-local-admin.ps1'
)
$folders = @{
 'database/migrations'=@('.sql')
 'backend/src/main/java'=@('.java')
 'backend/src/test/java'=@('.java')
 'frontend/src'=@('.ts','.vue','.js','.css')
 'frontend/test'=@('.ts','.mjs')
 'frontend/public'=@('.webp','.svg')
 'docs'=@('.md')
}
$paths=New-Object 'System.Collections.Generic.List[string]'
foreach($nameInZip in $singles){$paths.Add($nameInZip)}
foreach($folder in $folders.Keys){
 $files = Get-ChildItem -LiteralPath (Join-Path $root $folder) -File -Recurse:($folder -ne 'docs')
 foreach($file in $files){
  if($folders[$folder] -contains $file.Extension){
   if($file.Attributes -band [System.IO.FileAttributes]::ReparsePoint){throw 'Do not package links.'}
   $paths.Add($file.FullName.Substring($root.Length+1).Replace('\','/'))
  }
 }
}
$archive=[IO.Compression.ZipFile]::Open($out,[IO.Compression.ZipArchiveMode]::Create)
try{
 foreach($entry in $paths){
  $level=if($entry -match '\.(png|webp)$'){[IO.Compression.CompressionLevel]::NoCompression}else{[IO.Compression.CompressionLevel]::Optimal}
  [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,(Join-Path $root $entry),'Vista/'+$entry,$level) | Out-Null
 }
}finally{$archive.Dispose()}
$check=[IO.Compression.ZipFile]::OpenRead($out)
try{
 if($check.Entries.Count -ne $paths.Count){throw 'Archive entry count mismatch.'}
 foreach($file in $check.Entries){
  if($file.FullName -match '/(\.tools|node_modules|target|dist|\.env|application-local|\.git/|data/)|\.\./'){throw 'Unexpected archive entry.'}
  if($file.Length -ne (Get-Item -LiteralPath (Join-Path $root $file.FullName.Substring(6))).Length){throw 'Archive file size mismatch.'}
 }
 Write-Output ("Verified {0} source and documentation files." -f $check.Entries.Count)
}finally{$check.Dispose()}
(Get-FileHash -Algorithm SHA256 -LiteralPath $out).Hash | Set-Content -Encoding ascii -LiteralPath ($out+'.sha256')
Get-Item -LiteralPath $out | Select-Object FullName,Length
