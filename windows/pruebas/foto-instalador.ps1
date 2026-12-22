# Abre el instalador fuera de la vista y le saca una foto. Con -Instalar, instala de verdad en -Carpeta y saca
# también una a medias y otra al acabar. No abre Denobo al terminar.
# powershell.exe -NoProfile -ExecutionPolicy Bypass -File foto-instalador.ps1 -Exe <instalador> -Fotos <carpeta> [-Instalar -Carpeta <ruta> -Mas "/ESCRITORIO=no /NOICONS"]
param([string]$Exe,[string]$Fotos,[switch]$Instalar,[string]$Carpeta,[string]$Mas)
Add-Type -ReferencedAssemblies System.Drawing @"
using System; using System.Text; using System.Runtime.InteropServices; using System.Drawing; using System.Collections.Generic;
public static class I {
 public delegate bool E(IntPtr h, IntPtr l);
 [StructLayout(LayoutKind.Sequential)] public struct R { public int L,T,Ri,B; }
 [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);
 [DllImport("user32.dll")] public static extern bool EnumWindows(E e, IntPtr l);
 [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, E e, IntPtr l);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int m, IntPtr a, IntPtr b);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr d, int x,int y,int w,int a,uint f);
 public static string T(IntPtr h){ var s=new StringBuilder(300); GetWindowText(h,s,300); return s.ToString(); }
 public static string C(IntPtr h){ var s=new StringBuilder(100); GetClassName(h,s,100); return s.ToString(); }
 public static IntPtr Wizard(){ IntPtr r=IntPtr.Zero; EnumWindows((h,l)=>{ if(C(h)=="TWizardForm"&&IsWindowVisible(h)) r=h; return true;},IntPtr.Zero); return r; }
 public static List<string> Hijos(IntPtr w){ var o=new List<string>(); EnumChildWindows(w,(h,l)=>{ if(IsWindowVisible(h)) o.Add(h+"|"+C(h)+"|"+T(h)); return true;},IntPtr.Zero); return o; }
 public static void Foto(IntPtr h, string f){ R r; GetWindowRect(h,out r); using(var b=new Bitmap(r.Ri-r.L,r.B-r.T)) using(var g=Graphics.FromImage(b)){ var dc=g.GetHdc(); PrintWindow(h,dc,2); g.ReleaseHdc(dc); b.Save(f);} }
}
"@
[void][I]::SetProcessDpiAwarenessContext([IntPtr]-4)
$p = if ($Carpeta) { Start-Process $Exe -ArgumentList "/DIR=`"$Carpeta`" $Mas" -PassThru } else { Start-Process $Exe -PassThru }
$w = [IntPtr]::Zero
# Norton puede tardar un minuto en examinar un instalador nuevo
foreach ($i in 1..480) { $w = [I]::Wizard(); if ($w -ne [IntPtr]::Zero) { break }; Start-Sleep -Milliseconds 250 }
if ($w -eq [IntPtr]::Zero) { "El instalador no se ha abierto"; Stop-Process -Id $p.Id -ErrorAction SilentlyContinue; exit 1 }
[void][I]::SetWindowPos($w, [IntPtr]::Zero, 6000, 100, 0, 0, 0x15)
Start-Sleep -Milliseconds 700
[I]::Foto($w, "$Fotos\instalador-1.png")
if ($Instalar) {
  $boton = [I]::Hijos($w) | Where-Object { $_ -match '\|TNewButton\|&?Instalar' } | Select-Object -First 1
  [void][I]::PostMessage([IntPtr][int64]$boton.Split('|')[0], 0xF5, [IntPtr]::Zero, [IntPtr]::Zero)
  $media = $false
  foreach ($i in 1..1200) {
    Start-Sleep -Milliseconds 100
    $h = [I]::Hijos($w)
    if (-not $media -and ($h -match 'Instalando… ([3-9]\d) %')) { foreach ($n in 1..3) { [I]::Foto($w, "$Fotos\instalador-2-$n.png"); Start-Sleep -Milliseconds 170 }; $media = $true }
    if ($h -match 'Abrir Denobo') { Start-Sleep -Milliseconds 300; [I]::Foto($w, "$Fotos\instalador-3.png"); break }
  }
}
Get-CimInstance Win32_Process -Filter "ParentProcessId=$($p.Id)" | ForEach-Object { Stop-Process -Id $_.ProcessId }
Stop-Process -Id $p.Id -ErrorAction SilentlyContinue
