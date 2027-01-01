# ─────────────────────────────────────────────────────────────
#  Hcung · Web Học Tập — chạy trên máy này
#
#    .\run.ps1            mở web + bảng quản trị
#    .\run.ps1 build      dong goi web vao dist/site
#    .\run.ps1 push       đẩy web lên GitHub
#    .\run.ps1 export     xuất lại dữ liệu từ nguồn
#    .\run.ps1 check      kiểm tra dữ liệu + chạy test
#
#  PowerShell không chạy tệp ở thư mục hiện tại nếu thiếu ".\" — đó là lý do
#  gõ `run.bat` báo "not recognized", còn `.\run.bat` thì chạy.
#  Nếu Windows chặn script: powershell -ExecutionPolicy Bypass -File .\run.ps1
# ─────────────────────────────────────────────────────────────

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Need($cmd, $hint) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Write-Host "[loi] khong thay $cmd. $hint" -ForegroundColor Red
        exit 1
    }
}

$todo = if ($args.Count -gt 0) { $args[0].ToLower() } else { 'serve' }

switch ($todo) {

    { $_ -in @('export', 'check', 'build') } {
        Need 'node' 'Cai Node 22 tro len tai https://nodejs.org'
        npm.cmd run $todo
        exit $LASTEXITCODE
    }

    'push' {
        Need 'git' 'Cai git tai https://git-scm.com'
        Write-Host 'Dang day docs\ len GitHub...' -ForegroundColor Cyan
        git add docs
        git commit -m 'cap nhat web' 2>$null
        git push
        Write-Host ''
        Write-Host 'Xong. GitHub Pages tu cap nhat sau khoang mot phut.' -ForegroundColor Green
        break
    }

    default {
        Need 'node' 'Cai Node 22 tro len tai https://nodejs.org'
        if (-not (Test-Path 'docs\index.html')) {
            Write-Host '[loi] thieu docs\index.html' -ForegroundColor Red
            exit 1
        }
        if (-not (Test-Path 'admin\index.html')) {
            Write-Host '[loi] thieu admin\index.html' -ForegroundColor Red
            exit 1
        }
        node server.js
    }
}
