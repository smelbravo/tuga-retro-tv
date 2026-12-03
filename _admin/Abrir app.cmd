@echo off
where pyw >nul 2>nul
if not errorlevel 1 (
    start "" pyw -3 "%~dp0desktop.py"
    exit /b
)
where pythonw >nul 2>nul
if not errorlevel 1 (
    start "" pythonw "%~dp0desktop.py"
    exit /b
)
echo Instala o Python com Tkinter para abrir a aplicacao.
pause
