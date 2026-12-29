@echo off
REM ─────────────────────────────────────────────────────────────
REM  Hcung · Web Học Tập — chạy trên máy này
REM
REM    run.bat            mở web + bảng quản trị
REM    run.bat push       đẩy web lên GitHub
REM    run.bat export     xuất lại dữ liệu từ nguồn
REM    run.bat check      kiểm tra dữ liệu + giao diện
REM ─────────────────────────────────────────────────────────────
setlocal
cd /d "%~dp0"

if /i "%1"=="push"   goto push
if /i "%1"=="export" goto export
if /i "%1"=="check"  goto check

where node >nul 2>nul
if errorlevel 1 (
  echo [loi] khong thay node. Cai Node 22 tro len tai https://nodejs.org
  pause
  exit /b 1
)
if not exist "docs\index.html" (
  echo [loi] thieu docs\index.html
  pause
  exit /b 1
)
if not exist "admin\index.html" (
  echo [loi] thieu admin\index.html
  pause
  exit /b 1
)

node server.js
if errorlevel 1 pause
exit /b 0

:export
where python >nul 2>nul
if errorlevel 1 (
  echo [loi] khong thay python
  pause
  exit /b 1
)
echo Dang xuat lai du lieu...
python "..\study-and-docs\export_data_js.py"
echo.
echo Xong. Kiem tra docs\data\
pause
exit /b 0

:check
where node >nul 2>nul
if errorlevel 1 (
  echo [loi] khong thay node
  pause
  exit /b 1
)
echo Kiem tra cu phap cac tep js...
node --check server.js
node --check admin\admin.js
node --check docs\app.js
node --check docs\core.js
node --check docs\data.js
node --check docs\status.js
node --check docs\feedback.js
if errorlevel 1 (
  echo.
  echo [loi] co tep js sai cu phap
  pause
  exit /b 1
)
echo Tat ca tep js hop le.
echo.
echo Kiem tra co che cham diem va dao dap an...
where python >nul 2>nul
if errorlevel 1 goto checkdone
python "..\study-and-docs\tests\test_core.py"
python "..\study-and-docs\tests\test_shuffle.py"
:checkdone
pause
exit /b 0

:push
where git >nul 2>nul
if errorlevel 1 (
  echo [loi] khong thay git
  pause
  exit /b 1
)
echo Dang day docs\ len GitHub...
git add docs
git commit -m "cap nhat web" 2>nul
git push
echo.
echo Xong. GitHub Pages tu cap nhat sau khoang mot phut.
pause
exit /b 0
