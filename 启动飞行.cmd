@echo off
cd /d "%~dp0"
node scripts\preview.mjs --flight
if errorlevel 1 pause
