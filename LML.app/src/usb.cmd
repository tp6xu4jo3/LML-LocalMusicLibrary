@echo off
call "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat" >nul
cd /d "%~dp0"
if not exist "..\..\Android\build" mkdir "..\..\Android\build"
cl /nologo /EHsc /std:c++17 /MT /O2 /LD /utf-8 /Fo"..\..\Android\build\Usb.obj" Usb.cpp /link /IMPLIB:..\..\Android\build\Usb.lib PortableDeviceGuids.lib ole32.lib oleaut32.lib /OUT:..\..\Android\build\LmlUsb.dll
if errorlevel 1 exit /b 1
copy /y "..\..\Android\build\LmlUsb.dll" "..\LmlUsb.dll"
