$splatDir = "D:\Project\CodeBuddy\sparkLOD\model\sanyapo_v3"
$sparkDir = "D:\Project\CodeBuddy\sparkLOD\spark"

# 获取所有 splat 文件
$splatFiles = Get-ChildItem -Path $splatDir -Filter "*.splat"
$total = $splatFiles.Count
$current = 0

Write-Host "===== 共发现 $total 个 splat 文件 =====" -ForegroundColor Cyan

foreach ($file in $splatFiles) {
    $current++
    $baseName = $file.BaseName  # e.g. grid_0_point_cloud_translated
    $fullPath = $file.FullName
    
    Write-Host ""
    Write-Host "[$current/$total] 正在处理: $($file.Name)" -ForegroundColor Yellow

    # 步骤1: 执行 build-lod 转换
    Set-Location $sparkDir
    npm run build-lod -- $fullPath --quality --rad-chunked
    
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  [错误] 转换失败: $($file.Name)" -ForegroundColor Red
        continue
    }

    # 步骤2: 创建同名文件夹
    $targetFolder = Join-Path $splatDir $baseName
    if (!(Test-Path $targetFolder)) {
        New-Item -ItemType Directory -Path $targetFolder -Force | Out-Null
    }

    # 步骤3: 移动生成的 rad 和 radc 文件到同名文件夹
    # rad 文件: {baseName}-lod.rad
    $radFile = Join-Path $splatDir "$baseName-lod.rad"
    if (Test-Path $radFile) {
        Move-Item -Path $radFile -Destination $targetFolder -Force
        Write-Host "  已移动: $baseName-lod.rad" -ForegroundColor Green
    }

    # radc 文件: {baseName}-lod-*.radc
    $radcFiles = Get-ChildItem -Path $splatDir -Filter "$baseName-lod-*.radc"
    foreach ($radc in $radcFiles) {
        Move-Item -Path $radc.FullName -Destination $targetFolder -Force
        Write-Host "  已移动: $($radc.Name)" -ForegroundColor Green
    }

    Write-Host "  [完成] 输出文件已整理到: $targetFolder" -ForegroundColor Green
}

Write-Host ""
Write-Host "===== 全部处理完成! =====" -ForegroundColor Cyan
