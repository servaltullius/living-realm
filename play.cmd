@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 이 게임을 켜려면 Node.js가 필요합니다. https://nodejs.org 에서 받아 설치한 뒤 다시 눌러 주세요.
  pause
  exit /b 1
)
start "living-realm" /min node tools\serve.mjs --open
