@echo off
title Antigravity PC Bridge
cd /d "%~dp0"
echo Iniciando Antigravity PC Bridge...
python server.py
if errorlevel 1 (
  echo.
  echo Erro ao iniciar. Verifique se Python, Flask, Requests e Psutil estao instalados.
  pause
)
