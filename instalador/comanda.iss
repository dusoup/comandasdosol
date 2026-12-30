; Instalador do Comandas do Sol (Inno Setup 6). A versão chega por /DVersao=x.y.z
#ifndef Versao
  #define Versao "0.0.0"
#endif
[Setup]
AppId={{6B0B0F3B-3A0D-4C52-9C5E-6D3E0B7C1A54}
AppName=Comandas do Sol
AppVersion={#Versao}
AppPublisher=dusoup
AppPublisherURL=https://github.com/dusoup/comandasdosol
DefaultDirName={autopf}\Comandas do Sol
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\dist
OutputBaseFilename=ComandasDoSol-Instalador
LicenseFile=..\LICENSE.txt
SetupIconFile=comanda.ico
UninstallDisplayIcon={app}\ComandasDoSol.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=no
[Languages]
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
[Tasks]
Name: "desktop"; Description: "Criar atalho na área de trabalho"
Name: "inicio"; Description: "Abrir o Comandas do Sol junto com o Windows"
; Restos da primeira versão, que se chamava "Comanda". Os dados ficam em outra pasta e não são tocados.
[InstallDelete]
Type: files; Name: "{app}\Comanda.exe"
Type: files; Name: "{autoprograms}\Comanda.lnk"
Type: files; Name: "{autoprograms}\Comanda - redefinir senha do administrador.lnk"
Type: files; Name: "{autodesktop}\Comanda.lnk"
Type: files; Name: "{commonstartup}\Comanda.lnk"
[Files]
Source: "..\dist\ComandasDoSol.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LEIA-ME.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\licencas\*"; DestDir: "{app}\licencas"; Flags: ignoreversion
[Icons]
Name: "{autoprograms}\Comandas do Sol"; Filename: "{app}\ComandasDoSol.exe"
Name: "{autoprograms}\Comandas do Sol - redefinir senha do administrador"; Filename: "{app}\ComandasDoSol.exe"; Parameters: "--redefinir-senha"
Name: "{autodesktop}\Comandas do Sol"; Filename: "{app}\ComandasDoSol.exe"; Tasks: desktop
Name: "{commonstartup}\Comandas do Sol"; Filename: "{app}\ComandasDoSol.exe"; Parameters: "--quieto"; Tasks: inicio
[Run]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Comanda"""; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Comandas do Sol"""; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""Comandas do Sol"" dir=in action=allow program=""{app}\ComandasDoSol.exe"" protocol=TCP remoteip=localsubnet profile=private,public enable=yes"; Flags: runhidden; StatusMsg: "Liberando os celulares da rede local..."
Filename: "{app}\ComandasDoSol.exe"; Description: "Abrir o Comandas do Sol agora"; Flags: postinstall nowait skipifsilent runasoriginaluser
[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/IM ComandasDoSol.exe /F"; Flags: runhidden; RunOnceId: "parar"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Comandas do Sol"""; Flags: runhidden; RunOnceId: "firewall"
[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var R: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM Comanda.exe /F', '', SW_HIDE, ewWaitUntilTerminated, R);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM ComandasDoSol.exe /F', '', SW_HIDE, ewWaitUntilTerminated, R);
  Sleep(800);
  Result := '';
end;
