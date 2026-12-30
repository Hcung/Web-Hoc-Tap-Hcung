# ─────────────────────────────────────────────────────────────
#  Hcung · Web Học Tập — chạy trên máy này
#
#    .\run.ps1            mở web + bảng quản trị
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

    'export' {
        Need 'python' 'Cai Python tai https://python.org'
        Write-Host 'Dang xuat lai du lieu...' -ForegroundColor Cyan
        python '..\study-and-docs\export_data_js.py'
        Write-Host ''
        Write-Host 'Xong. Kiem tra docs\data\' -ForegroundColor Green
        break
    }

    'check' {
        Need 'node' 'Cai Node 22 tro len tai https://nodejs.org'
        Write-Host 'Kiem tra cu phap cac tep js...' -ForegroundColor Cyan
        $files = @('server.js', 'admin\admin.js', 'docs\app.js', 'docs\core.js',
                   'docs\data.js', 'docs\status.js', 'docs\feedback.js')
        foreach ($f in $files) {
            node --check $f
            if ($LASTEXITCODE -ne 0) {
                Write-Host "[loi] $f sai cu phap" -ForegroundColor Red
                exit 1
            }
            Write-Host "  ok  $f"
        }
        Write-Host 'Tat ca tep js hop le.' -ForegroundColor Green

        if (Get-Command python -ErrorAction SilentlyContinue) {
            Write-Host ''
            Write-Host 'Chay bo test cham diem...' -ForegroundColor Cyan
            python '..\study-and-docs\tests\test_core.py'
            python '..\study-and-docs\tests\test_shuffle.py'
        }
        break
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
