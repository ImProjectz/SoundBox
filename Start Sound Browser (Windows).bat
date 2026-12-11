@echo off
title Sound Browser
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js is not installed yet.
  echo Install the LTS version from https://nodejs.org, then double-click this file again.
  echo.
  start "" https://nodejs.org
  pause
  exit /b 1
)
call npm start
if errorlevel 1 pause
