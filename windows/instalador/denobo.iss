; Instalador de Denobo Studio (Inno Setup 6.7 o posterior).
;   servidor\.venv\Scripts\python.exe windows\construir.py --base
;   ISCC windows\instalador\denobo.iss
;
; Se instala para cada usuario, sin pedir permisos de administrador, en %LOCALAPPDATA%\Programs.
; Las canciones y los mashups viven en otra carpeta y no se tocan al instalar, actualizar ni desinstalar.
; El motor de IA no va aquí: lo descarga Denobo al abrirlo (carpeta «partes», que una actualización conserva).
;
; El asistente es el de Inno, pero encima lleva una sola pantalla dibujada aquí. Sus imágenes salen de dibujo.html.

#ifndef Version
  #define Version "0.2.0"
#endif
#define Carpeta "..\salida\Denobo Studio base"

[Setup]
AppId={{5E0C7A52-1D8B-4C36-9F4E-D3B06057D10A}
AppName=Denobo Studio
AppVersion={#Version}
AppVerName=Denobo Studio {#Version}
AppPublisher=Denobo Studio
VersionInfoVersion={#Version}
DefaultDirName={localappdata}\Programs\Denobo Studio
DisableWelcomePage=yes
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\salida
OutputBaseFilename=Denobo-Studio-{#Version}
SetupIconFile=..\ventana\denobo.ico
UninstallDisplayIcon={app}\Denobo.exe
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes
LZMANumBlockThreads=2
WizardStyle=modern dark hidebevels
WizardBackColor=#1b1d1f
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
CloseApplications=yes

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[InstallDelete]
; Al actualizar no pueden quedar piezas de la versión anterior
Type: filesandordirs; Name: "{app}\motor"
Type: filesandordirs; Name: "{app}\licencias"

[Files]
Source: "img\*.png"; Flags: dontcopy
Source: "{#Carpeta}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Denobo Studio"; Filename: "{app}\Denobo.exe"
Name: "{autodesktop}\Denobo Studio"; Filename: "{app}\Denobo.exe"; Check: EnEscritorio

[Run]
Filename: "{app}\Denobo.exe"; Description: "Abrir Denobo Studio"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}\motor"
Type: filesandordirs; Name: "{app}\partes"

[Code]
const
  Fondo = $1F1D1B;
  Claro = $F4F3F1;
  Apagado = $B3ADA6;
  Lima = $3CF5D4;
  AnchoPistas = 580;

var
  Lienzo, Avance: TPanel;
  Instalar, Abrir, Cerrar, Palanca: TBitmapButton;
  Grande, Detalle, Cambiar: TNewStaticText;
  Escritorio: Boolean;
  Escala: Integer;

function GetDpiForSystem(): Integer;
external 'GetDpiForSystem@user32.dll stdcall';

// De píxeles del dibujo a píxeles de esta pantalla. ScaleX mide según la letra y no da el tamaño justo de las imágenes.
function P(N: Integer): Integer;
begin
  if Escala = 0 then
    Escala := (GetDpiForSystem() * 100) div 96;
  Result := (N * Escala + 50) div 100;
end;

// La pantalla la dibuja WebView2, de Microsoft. Windows 11 siempre lo trae; algún Windows 10, no.
function HayWebView2(): Boolean;
var
  V: String;
begin
  Result :=
    RegQueryStringValue(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V) or
    RegQueryStringValue(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V);
  Result := Result and (V <> '') and (V <> '0.0.0.0');
end;

function InitializeSetup(): Boolean;
var
  Codigo: Integer;
begin
  Result := HayWebView2();
  if not Result then
    if SuppressibleMsgBox('A este PC le falta WebView2, una pieza gratuita de Microsoft que Denobo necesita.' + #13#10#13#10 +
        '¿Abro su página? Instálala y vuelve a abrir este instalador.', mbConfirmation, MB_YESNO, IDNO) = IDYES then
      ShellExec('open', 'https://developer.microsoft.com/microsoft-edge/webview2/', '', '', SW_SHOWNORMAL, ewNoWait, Codigo);
end;

function EnEscritorio(): Boolean;
begin
  Result := Escritorio;
end;

// La imagen dibujada para el tamaño de pantalla de este PC (o la siguiente más grande, que se encoge)
function Imagen(Nombre: String): String;
var
  Tamano: Integer;
begin
  Tamano := P(100);
  if Tamano <= 100 then Tamano := 100
  else if Tamano <= 125 then Tamano := 125
  else if Tamano <= 150 then Tamano := 150
  else if Tamano <= 175 then Tamano := 175
  else Tamano := 200;
  Nombre := Nombre + '-' + IntToStr(Tamano) + '.png';
  if not FileExists(ExpandConstant('{tmp}\') + Nombre) then
    ExtractTemporaryFile(Nombre);
  Result := ExpandConstant('{tmp}\') + Nombre;
end;

function Dibujo(Donde: TWinControl; Nombre: String; X, Y, Ancho, Alto: Integer): TBitmapImage;
begin
  Result := TBitmapImage.Create(Lienzo);
  Result.Parent := Donde;
  Result.Stretch := True;
  Result.SetBounds(P(X), P(Y), P(Ancho), P(Alto));
  Result.PngImage.LoadFromFile(Imagen(Nombre));
end;

// Los botones llevan 2 píxeles alrededor, donde se dibuja el marco al moverse con el teclado
function Boton(Nombre, Texto: String; X, Y, Ancho, Alto: Integer; AlPulsar: TNotifyEvent): TBitmapButton;
begin
  Result := TBitmapButton.Create(Lienzo);
  Result.Parent := Lienzo;
  Result.BackColor := Fondo;
  Result.Stretch := True;
  Result.SetBounds(P(X) - 2, P(Y) - 2, P(Ancho) + 4, P(Alto) + 4);
  Result.PngImage.LoadFromFile(Imagen(Nombre));
  Result.Caption := Texto;
  Result.Cursor := crHand;
  Result.OnClick := AlPulsar;
end;

function Texto(X, Y, Ancho, Alto, Tamano, Color: Integer): TNewStaticText;
begin
  Result := TNewStaticText.Create(Lienzo);
  Result.Parent := Lienzo;
  Result.AutoSize := False;
  Result.WordWrap := True;
  Result.SetBounds(P(X), P(Y), P(Ancho), P(Alto));
  Result.StyleElements := [];
  Result.Color := Fondo;
  Result.Font.Size := Tamano;
  Result.Font.Color := Color;
end;

procedure DecirDonde();
begin
  Detalle.Caption := 'Solo para ti y sin permisos de administrador, en ' + WizardForm.DirEdit.Text;
end;

procedure AlSeguir(Quien: TObject);
begin
  WizardForm.NextButton.OnClick(WizardForm.NextButton);
end;

// En la última pantalla: cerrar sin abrir Denobo
procedure AlCerrar(Quien: TObject);
begin
  if WizardForm.RunList.Items.Count > 0 then
    WizardForm.RunList.Checked[0] := False;
  AlSeguir(Quien);
end;

procedure AlCambiarPalanca(Quien: TObject);
begin
  Escritorio := not Escritorio;
  if Escritorio then
  begin
    Palanca.PngImage.LoadFromFile(Imagen('palanca-si'));
    Palanca.Caption := 'Icono en el escritorio: sí';
  end
  else
  begin
    Palanca.PngImage.LoadFromFile(Imagen('palanca-no'));
    Palanca.Caption := 'Icono en el escritorio: no';
  end;
end;

procedure AlCambiarCarpeta(Quien: TObject);
var
  Ruta: String;
begin
  Ruta := ExtractFileDir(WizardForm.DirEdit.Text);
  if BrowseForFolder('Denobo se instala dentro de la carpeta que elijas:', Ruta, True) then
  begin
    if CompareText(ExtractFileName(Ruta), 'Denobo Studio') <> 0 then
      Ruta := AddBackslash(Ruta) + 'Denobo Studio';
    WizardForm.DirEdit.Text := Ruta;
    DecirDonde();
  end;
end;

procedure InitializeWizard();
begin
  WizardForm.ClientWidth := P(660);
  WizardForm.ClientHeight := P(440);
  WizardForm.CenterOnShow := True;

  Lienzo := TPanel.Create(WizardForm);
  Lienzo.Parent := WizardForm;
  Lienzo.StyleElements := [];
  Lienzo.ParentBackground := False;
  Lienzo.BevelOuter := bvNone;
  Lienzo.Color := Fondo;
  Lienzo.SetBounds(0, 0, WizardForm.ClientWidth, WizardForm.ClientHeight);
  Lienzo.Anchors := [akLeft, akTop, akRight, akBottom];

  Dibujo(Lienzo, 'marca', 40, 30, 420, 64);
  Dibujo(Lienzo, 'pistas-gris', 40, 120, AnchoPistas, 172);
  // El avance es la misma imagen a color, que se va destapando
  Avance := TPanel.Create(Lienzo);
  Avance.Parent := Lienzo;
  Avance.StyleElements := [];
  Avance.ParentBackground := False;
  Avance.BevelOuter := bvNone;
  Avance.Color := Fondo;
  Avance.SetBounds(P(40), P(120), 0, P(172));
  Dibujo(Avance, 'pistas-color', 0, 0, AnchoPistas, 172);

  Instalar := Boton('instalar', 'Instalar', 40, 324, 220, 50, @AlSeguir);
  Abrir := Boton('abrir', 'Abrir Denobo', 40, 324, 220, 50, @AlSeguir);
  Cerrar := Boton('cerrar', 'Cerrar', 276, 324, 120, 50, @AlCerrar);
  Escritorio := not (ExpandConstant('{param:escritorio|' + GetPreviousData('Escritorio', 'si') + '}') = 'si');
  Palanca := Boton('palanca-no', '', 290, 333, 270, 32, @AlCambiarPalanca);
  AlCambiarPalanca(nil);

  Grande := Texto(40, 318, 580, 30, 14, Claro);
  Grande.Font.Style := [fsBold];
  Detalle := Texto(40, 392, 500, 36, 9, Apagado);
  Cambiar := Texto(548, 392, 72, 18, 9, Lima);
  Cambiar.Caption := 'Cambiar…';
  Cambiar.Cursor := crHand;
  Cambiar.OnClick := @AlCambiarCarpeta;
  DecirDonde();
end;

procedure CurPageChanged(Pagina: Integer);
begin
  // Si Inno tiene algo que preguntar (por ejemplo, Denobo está abierto), se ve su propia página
  Lienzo.Visible := (Pagina = wpReady) or (Pagina = wpInstalling) or (Pagina = wpFinished);
  Instalar.Visible := Pagina = wpReady;
  Palanca.Visible := Pagina = wpReady;
  Cambiar.Visible := Pagina = wpReady;
  Abrir.Visible := Pagina = wpFinished;
  Cerrar.Visible := Pagina = wpFinished;
  Grande.Visible := Pagina = wpInstalling;
  if Pagina = wpInstalling then
  begin
    Grande.Caption := 'Instalando…';
    Detalle.Top := P(350);
    Detalle.Caption := 'Puedes seguir a lo tuyo: no hay nada más que contestar.';
  end;
  if Pagina = wpFinished then
  begin
    Avance.Width := P(AnchoPistas);
    Detalle.Top := P(392);
    Detalle.Caption := 'Ya está instalado. Al abrirlo eliges con qué prepara tus canciones, y lo descarga él mismo.';
  end;
  // Debajo siguen los botones de Inno: el teclado solo puede caer en ellos cuando se ven
  WizardForm.NextButton.TabStop := not Lienzo.Visible;
  WizardForm.CancelButton.TabStop := not Lienzo.Visible;
  if Lienzo.Visible then
    Lienzo.BringToFront;
  if Pagina = wpReady then
    WizardForm.ActiveControl := Instalar;
  if Pagina = wpFinished then
    WizardForm.ActiveControl := Abrir;
end;

procedure CurInstallProgressChanged(Va, Total: Integer);
var
  Parte: Integer;
begin
  if Total <= 0 then
    Exit;
  Parte := Round(100.0 * Va / Total);
  if Grande.Caption = 'Instalando… ' + IntToStr(Parte) + ' %' then
    Exit;
  Grande.Caption := 'Instalando… ' + IntToStr(Parte) + ' %';
  Avance.Width := Round(1.0 * P(AnchoPistas) * Va / Total);
  // Al momento: Inno está copiando archivos y, si no, se vería el hueco sin las pistas
  Avance.Repaint;
end;

procedure RegisterPreviousData(Clave: Integer);
begin
  if Escritorio then
    SetPreviousData(Clave, 'Escritorio', 'si')
  else
    SetPreviousData(Clave, 'Escritorio', 'no');
end;
