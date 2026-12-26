@echo off
cd /d "%~dp0"
python -c "import webbrowser,threading,runpy; threading.Timer(1,lambda:webbrowser.open('http://127.0.0.1:5174/')).start();runpy.run_path('serve.py',run_name='__main__')"
if errorlevel 1 pause
