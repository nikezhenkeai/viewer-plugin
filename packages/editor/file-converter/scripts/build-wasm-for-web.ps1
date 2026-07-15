$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$RustDir = Join-Path $Root "spark\rust"
$CrateDir = Join-Path $RustDir "build-lod-wasm"
$OutDir = Join-Path $Root "web-converter\src\wasm\build-lod\pkg"

if (-not (Get-Command rustup -ErrorAction SilentlyContinue)) {
    throw "Rust tool 'rustup' not found. Please install Rust first: https://www.rust-lang.org/tools/install"
}

rustup target add wasm32-unknown-unknown

if (-not (Get-Command wasm-pack -ErrorAction SilentlyContinue)) {
    cargo install wasm-pack
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
Push-Location $CrateDir
try {
    $env:RUSTFLAGS = "-C target-feature=+simd128,+bulk-memory"
    wasm-pack build --target web --release --out-dir $OutDir
    if ($LASTEXITCODE -ne 0) {
        throw "wasm-pack build failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

Write-Host "build-lod WASM generated at $OutDir"
