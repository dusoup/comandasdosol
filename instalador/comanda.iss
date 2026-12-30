; Instalador do Comanda (Inno Setup 6). A versão chega por /DVersao=x.y.z
#ifndef Versao
  #define Versao "0.0.0"
#endif
[Setup]
AppId={{6B0B0F3B-3A0D-4C52-9C5E-6D3E0B7C1A54}
AppName=Comanda
AppVersion={#Versao}
AppPublisher=dusoup
AppPublisherURL=https://github.com/dusoup/comandasdosol
DefaultDirName={autopf}\Comanda
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\dist
OutputBaseFilename=Comanda-Instalador
LicenseFile=..\LICENSE.txt
SetupIconFile=comanda.ico
UninstallDisplayIcon={app}\Comanda.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=no
[Languages]
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
[Tasks]
Name: "desktop"; Description: "Criar atalho na área de trabalho"
Name: "inicio"; Description: "Abrir o Comanda junto com o Windows"
[Files]
Source: "..\dist\Comanda.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LEIA-ME.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\licencas\*"; DestDir: "{app}\licencas"; Flags: ignoreversion
[Icons]
Name: "{autoprograms}\Comanda"; Filename: "{app}\Comanda.exe"
Name: "{autoprograms}\Comanda - redefinir senha do administrador"; Filename: "{app}\Comanda.exe"; Parameters: "--redefinir-senha"
Name: "{autodesktop}\Comanda"; Filename: "{app}\Comanda.exe"; Tasks: desktop
Name: "{commonstartup}\Comanda"; Filename: "{app}\Comanda.exe"; Parameters: "--quieto"; Tasks: inicio
[Run]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Comanda"""; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""Comanda"" dir=in action=allow program=""{app}\Comanda.exe"" protocol=TCP remoteip=localsubnet profile=private,public enable=yes"; Flags: runhidden; StatusMsg: "Liberando os celulares da rede local..."
Filename: "{app}\Comanda.exe"; Description: "Abrir o Comanda agora"; Flags: postinstall nowait skipifsilent runasoriginaluser
[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/IM Comanda.exe /F"; Flags: runhidden; RunOnceId: "parar"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Comanda"""; Flags: runhidden; RunOnceId: "firewall"
[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var R: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM Comanda.exe /F', '', SW_HIDE, ewWaitUntilTerminated, R);
  Sleep(800);
  Result := '';
end;
