@echo off
chcp 65001 >nul
echo Closing WeChat DevTools...
taskkill /F /IM wechatdevtools.exe >nul 2>&1
timeout /t 2 /nobreak >nul
echo Clearing compile caches...
set "CACHE=%LOCALAPPDATA%\微信开发者工具\User Data\80d774828fc67c7dafc59cd74ce70db0"
if exist "%CACHE%\WeappCache" rd /s /q "%CACHE%\WeappCache"
mkdir "%CACHE%\WeappCache" >nul 2>&1
echo Done. Re-open DevTools and open ONLY the miniprogram folder.
pause
