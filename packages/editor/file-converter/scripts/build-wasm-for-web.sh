#!/usr/bin/env bash
# build-wasm-for-web.sh — 把 spark/rust/build-lod-wasm 编译成浏览器 WASM
#
# 与 build-wasm-for-web.ps1 行为对齐的 Linux/macOS 版本。
#
# 使用：
#   bash packages/editor/file-converter/scripts/build-wasm-for-web.sh
#
# 产物：
#   packages/editor/file-converter/web-converter/src/wasm/build-lod/pkg/

set -euo pipefail

# 脚本所在目录的上一级（即 file-converter/）
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

RUST_DIR="$ROOT/spark/rust"
CRATE_DIR="$RUST_DIR/build-lod-wasm"
OUT_DIR="$ROOT/web-converter/src/wasm/build-lod/pkg"

# 工具链检查 1：rustup（CI 环境下自动安装）
if ! command -v rustup >/dev/null 2>&1; then
  echo "rustup not found, installing Rust toolchain..."
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable
  source "$HOME/.cargo/env"
fi

# 确保 wasm32 target 已安装
rustup target add wasm32-unknown-unknown

# 工具链检查 2：wasm-pack（缺失时尝试 cargo install）
if ! command -v wasm-pack >/dev/null 2>&1; then
  echo "wasm-pack not found, installing via cargo..."
  cargo install wasm-pack
fi

mkdir -p "$OUT_DIR"

# 进入 crate 目录构建
cd "$CRATE_DIR"
RUSTFLAGS="-C target-feature=+simd128,+bulk-memory" \
  wasm-pack build --target web --release --out-dir "$OUT_DIR"

echo "build-lod WASM generated at $OUT_DIR"
