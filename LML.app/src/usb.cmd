@echo off
call "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat" >nul
cd /d "%~dp0"
cl /nologo /EHsc /std:c++17 /MT /O2 /LD /utf-8 Usb.cpp /link PortableDeviceGuids.lib ole32.lib oleaut32.lib /OUT:..\LmlUsb.dll
