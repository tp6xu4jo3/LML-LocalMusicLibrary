@echo off
call "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat" >nul
cd /d "%~dp0"
if not exist "..\build" mkdir "..\build"
cl /nologo /EHsc /std:c++17 /MT /O2 /LD /utf-8 /Fo"..\build\Usb.obj" Usb.cpp /link /IMPLIB:..\build\Usb.lib PortableDeviceGuids.lib ole32.lib oleaut32.lib /OUT:..\build\LmlUsb.dll
if errorlevel 1 exit /b 1
copy /y "..\build\LmlUsb.dll" "..\LmlUsb.dll"
