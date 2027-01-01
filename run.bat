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
if /i "%1"=="build" goto build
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

:build
call npm.cmd run build
exit /b %errorlevel%

:export
call npm.cmd run export
exit /b %errorlevel%

:check
call npm.cmd run check
exit /b %errorlevel%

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
