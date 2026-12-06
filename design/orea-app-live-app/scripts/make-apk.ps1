# One-shot Android toolchain + debug APK builder.
#   powershell -ExecutionPolicy Bypass -File scripts/make-apk.ps1
# Downloads JDK 21, Android cmdline-tools, platform 37 + build-tools 37, then builds the APK.
# Idempotent: already-downloaded pieces are skipped.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Root = Split-Path -Parent $PSScriptRoot
$Tools = Join-Path $Root '.android-toolchain'
$Sdk = Join-Path $Tools 'sdk'
$Jdk = Join-Path $Tools 'jdk'

New-Item -ItemType Directory -Force -Path $Tools | Out-Null

function Get-File($Url, $Out) {
  if (Test-Path $Out) {
    Write-Host "have $(Split-Path -Leaf $Out), skip"
    return
  }
  Write-Host "downloading $Url"
  & curl.exe -L --fail --retry 3 --retry-delay 2 -o $Out $Url
  if (-not (Test-Path $Out)) { throw "download failed: $Url" }
}

# 1) JDK 21 (Corretto)
if (-not (Test-Path $Jdk)) {
  $zip = Join-Path $Tools 'jdk21.zip'
  Get-File 'https://corretto.aws/downloads/latest/amazon-corretto-21-x64-windows-jdk.zip' $zip
  Write-Host 'extracting JDK...'
  Expand-Archive $zip -DestinationPath $Tools -Force
  $inner = Get-ChildItem $Tools -Directory | Where-Object { $_.Name -like 'jdk21*' -or $_.Name -like 'amazon-corretto*' } | Select-Object -First 1
  Move-Item $inner.FullName $Jdk
  Remove-Item $zip -Force
}

# 2) Android cmdline-tools
$SdkManager = Join-Path $Sdk 'cmdline-tools\latest\bin\sdkmanager.bat'
if (-not (Test-Path $SdkManager)) {
  $zip = Join-Path $Tools 'cmdline-tools.zip'
  Get-File 'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip' $zip
  Write-Host 'extracting cmdline-tools...'
  $tmp = Join-Path $Tools 'cmdline-extract'
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  Expand-Archive $zip -DestinationPath $tmp -Force
  New-Item -ItemType Directory -Force -Path (Join-Path $Sdk 'cmdline-tools') | Out-Null
  Move-Item (Join-Path $tmp 'cmdline-tools') (Join-Path $Sdk 'cmdline-tools\latest') -Force
  Remove-Item $tmp -Recurse -Force
  Remove-Item $zip -Force
}

$env:JAVA_HOME = $Jdk
$env:ANDROID_HOME = $Sdk
$env:ANDROID_SDK_ROOT = $Sdk
$env:PATH = "$Jdk\bin;$Sdk\platform-tools;$env:PATH"

# 3) SDK packages
if (-not (Test-Path (Join-Path $Sdk 'platforms\android-37'))) {
  Write-Host 'installing platform-tools / platforms;android-37 / build-tools;37.0.0 ...'
  $yes = @('y','y','y','y','y','y','y','y','y','y','y','y','y','y','y','y','y','y','y','y')
  $yes | & $SdkManager "--sdk_root=$Sdk" --licenses | Out-Null
  & $SdkManager "--sdk_root=$Sdk" 'platform-tools' 'platforms;android-37' 'build-tools;37.0.0'
}

# 4) build
Write-Host 'building web bundle...'
Push-Location $Root
& pnpm build
Write-Host 'syncing to android...'
& (Join-Path $Root 'node_modules\.bin\cap.cmd') sync android

$AndroidDir = Join-Path $Root 'android'
$sdkEscaped = $Sdk -replace '\\', '\\'
Set-Content -Path (Join-Path $AndroidDir 'local.properties') -Value "sdk.dir=$sdkEscaped" -Encoding ASCII

Write-Host 'gradle assembleDebug...'
Push-Location $AndroidDir
& .\gradlew.bat assembleDebug --no-daemon
Pop-Location
Pop-Location

$apk = Join-Path $AndroidDir 'app\build\outputs\apk\debug\app-debug.apk'
if (Test-Path $apk) {
  Write-Host ("APK: {0} ({1:N1} MB)" -f $apk, ((Get-Item $apk).Length / 1MB))
} else {
  throw 'no APK produced, check gradle output above'
}
