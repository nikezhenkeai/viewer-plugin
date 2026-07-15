#!/bin/bash
# iSearch Skill 安装脚本
# 功能：检测当前操作系统和 CPU 架构，安装对应平台的 CLI 二进制文件
#       支持版本检查：从制品库获取最新版本号，本地版本低于远程时自动更新
set -e

# ==================== 配置 ====================
SKILL_DIR="$(cd "$(dirname "$0")" && pwd)"
BIN_DIR="${SKILL_DIR}/bin"
BINARY_NAME="isearch"

# 制品库下载地址（占位符，后续替换为实际地址）
# 下载 URL 格式：${ARTIFACT_BASE_URL}/latest/isearch-{platform}
# 版本文件地址：${ARTIFACT_BASE_URL}/latest/version.txt
ARTIFACT_BASE_URL="https://mirrors.tencent.com/repository/generic/zyp-so/skill-cli/latest"

# ==================== 平台检测 ====================
detect_platform() {
    local os arch

    # 检测操作系统
    case "$(uname -s)" in
        Darwin)  os="darwin"  ;;
        Linux)   os="linux"   ;;
        MINGW*|MSYS*|CYGWIN*) os="windows" ;;
        *)
            echo "❌ 不支持的操作系统: $(uname -s)"
            echo "   当前仅支持: macOS (darwin)、Linux、Windows"
            exit 1
            ;;
    esac

    # 检测 CPU 架构
    case "$(uname -m)" in
        x86_64|amd64)    arch="amd64" ;;
        arm64|aarch64)   arch="arm64" ;;
        *)
            echo "❌ 不支持的 CPU 架构: $(uname -m)"
            echo "   当前仅支持: amd64 (x86_64)、arm64 (aarch64)"
            exit 1
            ;;
    esac

    echo "${os}-${arch}"
}

# ==================== 版本工具函数 ====================

# 从 "isearch v3.0.4-56-g8c6e303 (built ...)" 或 "isearch 3.0.4-56-g8c6e303 (built ...)" 中提取纯语义化版本 "3.0.4"
# 兼容带/不带 v 前缀的版本号
parse_local_version() {
    local raw="$1"
    # 提取 [v]X.Y.Z 部分，去掉可能的 v 前缀和后面的 -xxx 后缀
    echo "${raw}" | grep -oE 'v?[0-9]+\.[0-9]+\.[0-9]+' | head -1 | sed 's/^v//'
}

# 从 version.txt 内容中提取纯语义化版本 "3.0.5"（兼容带/不带 v 前缀）
# 如果内容不符合 [v]X.Y.Z 格式，返回空（调用方会跳过版本判断）
parse_remote_version() {
    local raw="$1"
    local cleaned
    cleaned=$(echo "${raw}" | tr -d '[:space:]')
    # 严格校验：必须是 [v]数字.数字.数字 格式，不允许有其他内容
    if echo "${cleaned}" | grep -qE '^v?[0-9]+\.[0-9]+\.[0-9]+$'; then
        echo "${cleaned}" | sed 's/^v//'
    else
        echo ""
    fi
}

# 语义化版本比较：如果 v1 < v2 返回 0（true），否则返回 1（false）
# 用法: version_lt "3.0.4" "3.0.5" && echo "需要更新"
version_lt() {
    local v1="$1"
    local v2="$2"

    # 相同版本不需要更新
    if [ "${v1}" = "${v2}" ]; then
        return 1
    fi

    # 用 sort -V 做语义化版本排序，取最小的那个
    local smaller
    smaller=$(printf '%s\n%s' "${v1}" "${v2}" | sort -V | head -1)

    # 如果 v1 是较小的那个，说明 v1 < v2
    [ "${v1}" = "${smaller}" ]
}

# ==================== HTTP 下载工具 ====================
# 下载文件到指定路径，成功返回 0，失败返回 1
http_download() {
    local url="$1"
    local dst="$2"

    if command -v curl &> /dev/null; then
        local http_code
        http_code=$(curl -sL -w "%{http_code}" -o "${dst}" "${url}")
        if [ "${http_code}" -ne 200 ]; then
            rm -f "${dst}"
            return 1
        fi
    elif command -v wget &> /dev/null; then
        if ! wget -q -O "${dst}" "${url}"; then
            rm -f "${dst}"
            return 1
        fi
    else
        echo "❌ 未找到 curl 或 wget，无法下载"
        exit 1
    fi
    return 0
}

# 下载文本内容到 stdout，失败返回空
http_get_text() {
    local url="$1"

    if command -v curl &> /dev/null; then
        curl -sL --fail "${url}" 2>/dev/null || echo ""
    elif command -v wget &> /dev/null; then
        wget -qO- "${url}" 2>/dev/null || echo ""
    else
        echo ""
    fi
}

# ==================== SHA256 校验 ====================
# 计算文件的 SHA256 哈希值
compute_sha256() {
    local file="$1"

    if command -v sha256sum &> /dev/null; then
        sha256sum "${file}" | awk '{print $1}'
    elif command -v shasum &> /dev/null; then
        shasum -a 256 "${file}" | awk '{print $1}'
    elif command -v openssl &> /dev/null; then
        openssl dgst -sha256 "${file}" | awk '{print $NF}'
    else
        echo ""
    fi
}

# 校验下载文件的 SHA256 哈希
# 参数: $1=文件路径  $2=远程文件名（用于在 checksums.txt 中匹配）
# 返回: 0=校验通过  1=校验失败  2=无法校验（跳过）
verify_sha256() {
    local file="$1"
    local remote_name="$2"

    # 下载 checksums.txt
    local checksums_content
    checksums_content=$(http_get_text "${ARTIFACT_BASE_URL}/checksums.txt")

    if [ -z "${checksums_content}" ]; then
        echo "⚠️  无法获取 checksums.txt，跳过完整性校验" >&2
        return 2
    fi

    # 从 checksums.txt 中提取期望的哈希值
    # 格式: <sha256hash>  <filename>  或  <sha256hash> <filename>
    local expected_hash
    expected_hash=$(echo "${checksums_content}" | grep -F "${remote_name}" | awk '{print $1}' | head -1)

    if [ -z "${expected_hash}" ]; then
        echo "⚠️  checksums.txt 中未找到 ${remote_name} 的校验值，跳过完整性校验" >&2
        return 2
    fi

    # 计算本地文件哈希
    local actual_hash
    actual_hash=$(compute_sha256 "${file}")

    if [ -z "${actual_hash}" ]; then
        echo "⚠️  未找到 sha256sum/shasum/openssl 工具，无法进行完整性校验" >&2
        return 2
    fi

    # 比较哈希值
    if [ "${actual_hash}" = "${expected_hash}" ]; then
        echo "🔐 SHA256 校验通过" >&2
        return 0
    else
        echo "❌ SHA256 校验失败！文件可能已被篡改！" >&2
        echo "   期望: ${expected_hash}" >&2
        echo "   实际: ${actual_hash}" >&2
        return 1
    fi
}

# ==================== 版本检查 ====================
# 返回值：
#   "install"  - 需要全新安装
#   "update"   - 需要更新
#   "skip"     - 已是最新，无需操作
check_version() {
    local bin="${BIN_DIR}/${BINARY_NAME}"

    # Windows 平台使用 .exe 后缀
    case "$(uname -s)" in
        MINGW*|MSYS*|CYGWIN*) bin="${bin}.exe" ;;
    esac

    # 如果 CLI 还没安装，直接返回需要安装
    # Windows 下只检查文件是否存在，非 Windows 还需检查可执行权限
    if [ ! -f "${bin}" ]; then
        echo "install"
        return
    fi
    case "$(uname -s)" in
        MINGW*|MSYS*|CYGWIN*) ;;
        *)
            if [ ! -x "${bin}" ]; then
                echo "install"
                return
            fi
            ;;
    esac

    # 获取本地版本
    local local_raw local_ver
    local_raw=$("${bin}" --version 2>&1 || true)
    local_ver=$(parse_local_version "${local_raw}")

    if [ -z "${local_ver}" ]; then
        echo "⚠️  无法解析本地版本，将重新安装" >&2
        echo "install"
        return
    fi

    echo "   本地版本: v${local_ver}" >&2

    # 获取远程版本
    local remote_raw remote_ver
    remote_raw=$(http_get_text "${ARTIFACT_BASE_URL}/version.txt")

    if [ -z "${remote_raw}" ]; then
        echo "⚠️  无法获取远程版本信息，跳过更新检查" >&2
        echo "skip"
        return
    fi

    remote_ver=$(parse_remote_version "${remote_raw}")

    if [ -z "${remote_ver}" ]; then
        echo "⚠️  远程版本号格式不合法: ${remote_raw}（期望 [v]X.Y.Z），跳过版本判断" >&2
        echo "skip"
        return
    fi

    echo "   远程版本: v${remote_ver}" >&2

    # 比较版本
    if version_lt "${local_ver}" "${remote_ver}"; then
        echo "update"
    else
        echo "skip"
    fi
}

# ==================== 从制品库下载 ====================
download_binary() {
    local platform="$1"
    local dst="$2"
    local remote_name="${BINARY_NAME}-${platform}"

    # Windows 平台的远程文件名带 .exe 后缀
    case "${platform}" in
        windows-*) remote_name="${remote_name}.exe" ;;
    esac

    local url="${ARTIFACT_BASE_URL}/${remote_name}"

    echo "🌐 从制品库下载..."
    echo "   URL: ${url}"
    echo ""

    mkdir -p "${BIN_DIR}"

    if ! http_download "${url}" "${dst}"; then
        echo "❌ 下载失败"
        echo "   请检查制品库地址是否正确，或联系管理员"
        exit 1
    fi

    # SHA256 完整性校验
    verify_sha256 "${dst}" "${remote_name}"
    local verify_result=$?
    if [ ${verify_result} -eq 1 ]; then
        echo "❌ 安全校验失败，已删除下载的文件"
        echo "   该文件可能已被篡改，请联系管理员确认制品库安全性"
        rm -f "${dst}"
        exit 1
    fi

    # Windows 下不需要 chmod
    case "${platform}" in
        windows-*) ;;
        *) chmod +x "${dst}" ;;
    esac

    echo "✅ 下载完成: ${dst}"
}

# ==================== 安装/更新 ====================
install_binary() {
    local platform="$1"
    local action="$2"  # install / update
    local dst="${BIN_DIR}/${BINARY_NAME}"

    # Windows 平台使用 .exe 后缀
    case "${platform}" in
        windows-*) dst="${dst}.exe" ;;
    esac

    mkdir -p "${BIN_DIR}"

    if [ "${action}" = "update" ]; then
        echo "⬆️  检测到新版本，正在更新..."
    else
        echo "📦 开始安装..."
    fi
    echo ""
    download_binary "${platform}" "${dst}"
}

# ==================== 验证 ====================
verify_installation() {
    local bin="${BIN_DIR}/${BINARY_NAME}"

    # Windows 平台使用 .exe 后缀
    case "$(uname -s)" in
        MINGW*|MSYS*|CYGWIN*) bin="${bin}.exe" ;;
    esac

    if [ ! -f "${bin}" ]; then
        echo "❌ 验证失败：${bin} 不存在"
        exit 1
    fi

    echo ""
    echo "🧪 验证安装..."
    local version_output
    version_output=$("${bin}" --version 2>&1 || true)
    if [ -n "${version_output}" ]; then
        echo "   版本: ${version_output}"
    fi
    echo "   路径: ${bin}"
    echo ""
}

# ==================== 主流程 ====================
main() {
    echo "🚀 iSearch CLI 安装"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo ""

    # 1. 检测平台
    local platform
    platform=$(detect_platform)
    echo "🔍 检测到平台: ${platform}"
    echo ""

    # 2. 版本检查
    echo "🔄 检查版本..."
    local action
    action=$(check_version)

    case "${action}" in
        install)
            echo "   状态: 未安装，开始全新安装"
            echo ""
            install_binary "${platform}" "install"
            ;;
        update)
            echo "   状态: 发现新版本，开始更新"
            echo ""
            install_binary "${platform}" "update"
            ;;
        skip)
            echo "   状态: 已是最新版本，无需更新 ✅"
            echo ""
            ;;
    esac

    # 3. 验证
    verify_installation

    # 4. 完成提示
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo "🎉 完成！"
    echo ""
    echo "📖 使用方法："
    echo "   ${BIN_DIR}/${BINARY_NAME} --type staff --query \"姓名\" --format table"
    echo "   ${BIN_DIR}/${BINARY_NAME} --type doc --query \"关键词\" --size 10"
    echo "   ${BIN_DIR}/${BINARY_NAME} --type entry --query \"工具名\" --size 3"
    echo ""
    echo "💡 提示：CLI 会自动从 SKILL.md 读取 API 地址，无需额外配置"
    echo ""
}

main "$@"
