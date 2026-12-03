@echo off
REM 安装可选 Python 在线源依赖（maigret / holehe）
REM 离线底座无需此步骤。建议先创建并激活虚拟环境。

where python >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 python，请先安装 Python 3.10+ 并加入 PATH。
  exit /b 1
)

python -m pip install --upgrade pip
python -m pip install -r "%~dp0..\requirements.txt"

echo.
echo 安装完成。可在界面“环境检测”查看 maigret / holehe 是否就绪。
pause
