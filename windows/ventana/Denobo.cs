// La ventana de Denobo Studio.
//
// Este programa es pequeño a propósito: abre una ventana (WebView2, la de Microsoft Edge), enciende el
// servidor de Python que va al lado y enseña el estudio. No lleva nada comprimido dentro, no pide permisos
// de administrador, no toca el registro y no descarga nada.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Denobo Studio")]
[assembly: AssemblyDescription("Estudio para hacer mashups a mano")]
[assembly: AssemblyProduct("Denobo Studio")]
[assembly: AssemblyCompany("bernat.lol")]
[assembly: AssemblyCopyright("© 2026 bernat.lol")]
[assembly: AssemblyVersion("0.2.0.0")]
[assembly: AssemblyFileVersion("0.2.0.0")]
[assembly: AssemblyInformationalVersion("0.2.0")]

namespace Denobo
{
    static class Programa
    {
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        static extern int RegisterWindowMessage(string nombre);
        [DllImport("user32.dll")]
        static extern bool PostMessage(IntPtr ventana, int mensaje, IntPtr a, IntPtr b);

        // Uno por carpeta de datos: con los mismos, solo puede haber un Denobo abierto
        static readonly string Nombre = "DenoboStudio." + Rutas.Datos.ToLowerInvariant().GetHashCode().ToString("x8", CultureInfo.InvariantCulture);
        public static readonly int MostrarVentana = RegisterWindowMessage(Nombre + ".Mostrar");

        [STAThread]
        static void Main()
        {
            bool primera;
            using (new Mutex(true, Nombre, out primera))
            {
                if (!primera)
                {
                    // Ya está abierto: se trae delante en lugar de abrir otro
                    PostMessage(new IntPtr(0xFFFF), MostrarVentana, IntPtr.Zero, IntPtr.Zero);
                    return;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new Ventana());
            }
        }
    }

    /// <summary>Dónde está cada cosa.</summary>
    static class Rutas
    {
        public static readonly string Base = AppDomain.CurrentDomain.BaseDirectory;
        public static readonly string Motor = Path.Combine(Base, "motor");
        public static readonly bool DatosPropios;
        public static readonly string Datos;

        static Rutas()
        {
            // datos.txt (opcional, al lado del programa) dice en qué carpeta están las canciones y los mashups
            string aparte = Path.Combine(Base, "datos.txt");
            string ruta = File.Exists(aparte) ? File.ReadAllText(aparte, Encoding.UTF8).Trim() : "";
            DatosPropios = ruta.Length > 0;
            Datos = DatosPropios
                ? Path.GetFullPath(ruta)
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Denobo Studio");
            Directory.CreateDirectory(Datos);
        }
    }

    /// <summary>El servidor de Python: se enciende con la ventana y se apaga con ella.</summary>
    sealed class Servidor
    {
        const int PuertoDeSiempre = 5170;
        Process proceso;
        public string Direccion { get; private set; }

        public async Task Encender()
        {
            Direccion = "http://127.0.0.1:" + PuertoDeSiempre + "/";
            // Si ya hay uno en marcha con estos mismos datos, se usa: dos a la vez se pisarían
            string quien = await Preguntar();
            if (quien != null && MismosDatos(quien)) return;
            if (quien != null || !Libre(PuertoDeSiempre)) Direccion = "http://127.0.0.1:" + PuertoLibre() + "/";

            string motor = Rutas.Motor;
            var como = new ProcessStartInfo(Path.Combine(motor, "python", "python.exe"), "-m estudio");
            como.WorkingDirectory = Path.Combine(motor, "servidor");
            como.UseShellExecute = false;
            como.CreateNoWindow = true;
            var v = como.EnvironmentVariables;
            v["ESTUDIO_PUERTO"] = new Uri(Direccion).Port.ToString(CultureInfo.InvariantCulture);
            v["ESTUDIO_PADRE"] = Process.GetCurrentProcess().Id.ToString(CultureInfo.InvariantCulture);
            v["ESTUDIO_DATOS"] = Rutas.Datos;
            // Los modelos y el motor de IA pueden venir dentro o descargarse desde Denobo en «partes»
            string partes = Path.Combine(Rutas.Base, "partes"), modelos = Path.Combine(motor, "modelos");
            v["ESTUDIO_PARTES"] = partes;
            if (!Directory.Exists(modelos)) modelos = Path.Combine(partes, "modelos-1");
            v["ESTUDIO_MODELOS"] = modelos;
            v["ESTUDIO_FFMPEG"] = Path.Combine(motor, "herramientas", "ffmpeg.exe");
            v["ESTUDIO_NODE"] = Path.Combine(motor, "herramientas", "node.exe");
            v["TORCH_HOME"] = Path.Combine(modelos, "torch");
            v["TQDM_DISABLE"] = "1";
            v["PYTHONIOENCODING"] = "utf-8";
            if (!Rutas.DatosPropios)
                v["ESTUDIO_EXPORTADOS"] = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyMusic), "Denobo Studio");
            proceso = Process.Start(como);

            // Hay antivirus que la primera vez tienen el motor parado unos minutos mientras lo miran: se le espera
            for (var reloj = Stopwatch.StartNew(); reloj.Elapsed.TotalSeconds < 600; await Task.Delay(150))
            {
                if (proceso.HasExited) throw new Exception("El motor se ha cerrado nada más encenderse (código " + proceso.ExitCode + ").");
                if (await Preguntar() != null) return;
            }
            throw new Exception("El motor está tardando demasiado en encenderse.");
        }

        /// <summary>El motor se ha apagado para volver a encenderse (después de cambiar de motor de IA).</summary>
        public bool PideReinicio { get { return SeHaCaido && proceso.ExitCode == 75; } }

        public bool SeHaCaido { get { return proceso != null && proceso.HasExited; } }

        public void Apagar()
        {
            try { if (proceso != null && !proceso.HasExited) proceso.Kill(); }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
            proceso = null;
        }

        /// <summary>Lo que contesta /api/vivo, o null si ahí no hay un Denobo.</summary>
        async Task<string> Preguntar()
        {
            string url = Direccion + "api/vivo";
            return await Task.Run(() =>
            {
                try
                {
                    var p = (HttpWebRequest)WebRequest.Create(url);
                    p.Proxy = null;
                    p.Timeout = 1500;
                    using (var r = p.GetResponse())
                    using (var l = new StreamReader(r.GetResponseStream(), Encoding.UTF8))
                    {
                        string texto = l.ReadToEnd();
                        return texto.Contains("denobo-studio") ? texto : null;
                    }
                }
                catch (WebException) { return null; }
                catch (IOException) { return null; }
            });
        }

        static bool MismosDatos(string respuesta)
        {
            string ruta = Rutas.Datos.TrimEnd('\\').Replace("\\", "\\\\") + "\"";
            return respuesta.IndexOf(ruta, StringComparison.OrdinalIgnoreCase) >= 0;
        }

        static bool Libre(int puerto)
        {
            try { var t = new TcpListener(IPAddress.Loopback, puerto); t.ExclusiveAddressUse = true; t.Start(); t.Stop(); return true; }
            catch (SocketException) { return false; }
        }

        static int PuertoLibre()
        {
            var t = new TcpListener(IPAddress.Loopback, 0);
            t.Start();
            int puerto = ((IPEndPoint)t.LocalEndpoint).Port;
            t.Stop();
            return puerto;
        }
    }

    sealed class Ventana : Form
    {
        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr ventana, int atributo, ref int valor, int tamano);
        [DllImport("user32.dll")]
        static extern bool ReleaseCapture();
        [DllImport("user32.dll")]
        static extern IntPtr SendMessage(IntPtr ventana, int mensaje, IntPtr a, IntPtr b);
        [DllImport("user32.dll")]
        static extern bool IsZoomed(IntPtr ventana);
        [DllImport("user32.dll")]
        static extern int GetSystemMetrics(int cual);
        [DllImport("user32.dll")]
        static extern bool SetWindowPos(IntPtr ventana, IntPtr detras, int x, int y, int ancho, int alto, uint como);

        const int WM_NCCALCSIZE = 0x83, WM_WINDOWPOSCHANGING = 0x46, WM_WINDOWPOSCHANGED = 0x47, WM_NCLBUTTONDOWN = 0xA1, HTTOP = 12;

        static readonly Color Fondo = Color.FromArgb(0x1b, 0x1d, 0x1f);
        readonly WebView2 web = new WebView2();
        readonly Servidor servidor = new Servidor();
        readonly System.Windows.Forms.Timer vigia = new System.Windows.Forms.Timer { Interval = 2000 };
        readonly string recuerdo = Path.Combine(Rutas.Datos, "ventana.txt");
        static readonly double[] Tamanos = { 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2 };
        double zoom = 1;
        bool enElEstudio, puedeCerrarse;

        public Ventana()
        {
            Text = "Denobo Studio";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            BackColor = Fondo;
            MinimumSize = new Size(900, 600);
            Colocar();
            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = Fondo;
            Controls.Add(web);
            Load += async delegate { await Abrir(); };
            FormClosing += AlCerrar;
            SizeChanged += delegate { Contar(false); };
            Activated += delegate { Contar(false); };
            Deactivate += delegate { Contar(false); };
            FormClosed += delegate { servidor.Apagar(); };
            vigia.Tick += delegate
            {
                if (!enElEstudio || !servidor.SeHaCaido) return;
                if (servidor.PideReinicio) { enElEstudio = false; vigia.Stop(); var _ = Encender(); return; }
                Avisar("El motor de Denobo se ha parado.");
            };
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            // El borde y el fondo que pone Windows, oscuros
            int si = 1, borde = 0x2e2b29;
            DwmSetWindowAttribute(Handle, 20, ref si, 4);
            DwmSetWindowAttribute(Handle, 34, ref borde, 4);
            // Que Windows vuelva a calcular el marco, ya sin barra de título (WM_NCCALCSIZE)
            SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0004 | 0x0010 | 0x0020);
        }

        /// <summary>La ventana ya ha estado alguna vez en su tamaño normal.</summary>
        bool yaNormal;
        bool restaurando;
        FormWindowState estadoAntes;

        /// <summary>Al restaurarla, Windows ya la deja en su sitio. Windows Forms la recoloca después sumando una barra
        /// de título que aquí no hay (crecería un poco cada vez): ese segundo cambio se descarta. La primera vez, si se
        /// abrió maximizada, sí hace falta: es quien sabe el tamaño normal.</summary>
        void AlCambiarDeSitio(ref Message m)
        {
            restaurando = yaNormal && estadoAntes != FormWindowState.Normal && WindowState == FormWindowState.Normal;
            try { base.WndProc(ref m); }
            finally { restaurando = false; }
            if (WindowState == FormWindowState.Normal && IsHandleCreated && Visible) yaNormal = true;
        }

        /// <summary>Quita la barra de título y deja lo demás de una ventana normal: sombra, esquinas, bordes para
        /// cambiar el tamaño y colocarla a un lado. La barra la dibuja la pantalla.</summary>
        void SinBarra(ref Message m)
        {
            int arriba = Marshal.ReadInt32(m.LParam, 4);
            base.WndProc(ref m);
            // Maximizada, Windows la saca un poco de la pantalla por cada lado: ese poco no se dibuja
            if (IsZoomed(Handle)) arriba += GetSystemMetrics(33) + GetSystemMetrics(92);
            Marshal.WriteInt32(m.LParam, 4, arriba);
            m.Result = IntPtr.Zero;
        }

        /// <summary>Lo que pide la pantalla con los botones y los bordes que dibuja ella.</summary>
        void Orden(string orden)
        {
            if (orden == "minimizar") WindowState = FormWindowState.Minimized;
            else if (orden == "maximizar")
                WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
            else if (orden == "cerrar") Close();
            else if (orden == "como-estas") { Contar(true); ContarZoom(); }
            else if (orden.StartsWith("zoom:", StringComparison.Ordinal))
            {
                double z;
                if (!double.TryParse(orden.Substring(5), NumberStyles.Float, CultureInfo.InvariantCulture, out z)) return;
                zoom = Math.Max(0.5, Math.Min(2, z));
                web.ZoomFactor = zoom;
                ContarZoom();
            }
            else if (orden == "borde-arriba")
            {
                ReleaseCapture();
                Point p = Cursor.Position;
                SendMessage(Handle, WM_NCLBUTTONDOWN, new IntPtr(HTTOP), new IntPtr((p.Y << 16) | (p.X & 0xffff)));
            }
        }

        /// <summary>Le dice a la pantalla a qué tamaño se ve (también cambia con Ctrl y la rueda).</summary>
        void ContarZoom()
        {
            if (web.CoreWebView2 != null)
                web.CoreWebView2.PostWebMessageAsString("ventana:zoom:" + zoom.ToString("0.###", CultureInfo.InvariantCulture));
        }

        bool? maximizada, activa;

        /// <summary>Le dice a la pantalla cómo está la ventana, si ha cambiado algo.</summary>
        void Contar(bool todo)
        {
            if (web.CoreWebView2 == null || WindowState == FormWindowState.Minimized) return;
            bool max = WindowState == FormWindowState.Maximized, act = ActiveForm == this;
            if (todo || max != maximizada) web.CoreWebView2.PostWebMessageAsString(max ? "ventana:maximizada" : "ventana:normal");
            if (todo || act != activa) web.CoreWebView2.PostWebMessageAsString(act ? "ventana:activa" : "ventana:inactiva");
            maximizada = max;
            activa = act;
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_WINDOWPOSCHANGED)
            {
                AlCambiarDeSitio(ref m);
                return;
            }
            if (m.Msg == WM_WINDOWPOSCHANGING)
            {
                if (restaurando) // WINDOWPOS.flags: ni tamaño ni sitio
                    Marshal.WriteInt32(m.LParam, 32, Marshal.ReadInt32(m.LParam, 32) | 0x0001 | 0x0002);
                else estadoAntes = WindowState;
            }
            if (m.Msg == WM_NCCALCSIZE && m.WParam != IntPtr.Zero)
            {
                SinBarra(ref m);
                return;
            }
            if (m.Msg == Programa.MostrarVentana)
            {
                if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
                Activate();
            }
            base.WndProc(ref m);
        }

        async Task Abrir()
        {
            try
            {
                var entorno = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Rutas.Datos, "ventana"));
                await web.EnsureCoreWebView2Async(entorno);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                MessageBox.Show("A este Windows le falta «Microsoft Edge WebView2», la pieza con la que Denobo dibuja su ventana.\n\n" +
                    "Es gratis y de Microsoft: búscala como «WebView2 Runtime», instálala y vuelve a abrir Denobo.", "Denobo Studio");
                puedeCerrarse = true;
                Close();
                return;
            }
            var ajustes = web.CoreWebView2.Settings;
            ajustes.AreDevToolsEnabled = false;
            ajustes.AreBrowserAcceleratorKeysEnabled = false;
            ajustes.IsStatusBarEnabled = false;
            ajustes.IsPasswordAutosaveEnabled = false;
            ajustes.IsGeneralAutofillEnabled = false;
            // La pantalla dice de dónde se arrastra la ventana (app-region: drag en su CSS)
            ajustes.IsNonClientRegionSupportEnabled = true;
            web.CoreWebView2.NewWindowRequested += (s, e) => { e.Handled = true; AbrirFuera(e.Uri); };
            web.CoreWebView2.NavigationStarting += (s, e) =>
            {
                if (servidor.Direccion != null && e.Uri.StartsWith(servidor.Direccion, StringComparison.Ordinal)) return;
                if (e.Uri.StartsWith("data:", StringComparison.Ordinal) || e.Uri == "about:blank") return;
                e.Cancel = true;
                AbrirFuera(e.Uri);
            };
            web.CoreWebView2.WebMessageReceived += (s, e) =>
            {
                string que = e.TryGetWebMessageAsString();
                if (que == "cerrado") { puedeCerrarse = true; Close(); }
                else if (que == "otra-vez" && !enElEstudio) { var _ = Encender(); }
                // Fuera de este aviso: mover un borde no vuelve hasta que se suelta el ratón
                else if (que.StartsWith("ventana:", StringComparison.Ordinal)) BeginInvoke(new Action(() => Orden(que.Substring(8))));
            };
            // Ctrl + y Ctrl − cambian el tamaño de todo, y Ctrl 0 lo deja como venía (como en el navegador)
            web.KeyDown += (s, e) =>
            {
                if (!e.Control || e.Alt || !enElEstudio) return;
                double z = web.ZoomFactor;
                if (e.KeyCode == Keys.Oemplus || e.KeyCode == Keys.Add) z = Array.Find(Tamanos, t => t > z + 0.01);
                else if (e.KeyCode == Keys.OemMinus || e.KeyCode == Keys.Subtract) z = Array.FindLast(Tamanos, t => t < z - 0.01);
                else if (e.KeyCode == Keys.D0 || e.KeyCode == Keys.NumPad0) z = 1;
                else return;
                e.Handled = true;
                if (z > 0) web.ZoomFactor = z;
            };
            web.ZoomFactorChanged += delegate { if (enElEstudio) { zoom = web.ZoomFactor; ContarZoom(); } };
            await Encender();
        }

        async Task Encender()
        {
            servidor.Apagar();
            web.CoreWebView2.NavigateToString(Pagina(""));
            try
            {
                await servidor.Encender();
                if (IsDisposed) return;
                web.CoreWebView2.Navigate(servidor.Direccion);
                web.ZoomFactor = zoom;
                enElEstudio = true;
                vigia.Start();
            }
            catch (Exception e)
            {
                if (!IsDisposed) Avisar(e.Message);
            }
        }

        void Avisar(string que)
        {
            enElEstudio = false;
            vigia.Stop();
            web.CoreWebView2.NavigateToString(Pagina(que));
        }

        static string Pagina(string aviso)
        {
            using (var r = Assembly.GetExecutingAssembly().GetManifestResourceStream("abriendo.html"))
            using (var l = new StreamReader(r, Encoding.UTF8))
                return l.ReadToEnd()
                    .Replace("{{aviso}}", WebUtility.HtmlEncode(aviso))
                    .Replace("{{registro}}", WebUtility.HtmlEncode(Path.Combine(Rutas.Datos, "logs", "servidor.log")))
                    .Replace("{{clase}}", aviso.Length > 0 ? "parado" : "");
        }

        static void AbrirFuera(string direccion)
        {
            Uri u;
            if (Uri.TryCreate(direccion, UriKind.Absolute, out u) && (u.Scheme == "https" || u.Scheme == "http"))
                Process.Start(u.AbsoluteUri);
        }

        async void AlCerrar(object quien, FormClosingEventArgs e)
        {
            Recordar();
            if (puedeCerrarse || !enElEstudio || servidor.SeHaCaido || e.CloseReason == CloseReason.WindowsShutDown) return;
            // La pantalla guarda lo último que se ha tocado y contesta «cerrado»
            e.Cancel = true;
            web.CoreWebView2.PostWebMessageAsString("cerrar");
            await Task.Delay(4000);
            if (IsDisposed) return;
            puedeCerrarse = true;
            Close();
        }

        void Colocar()
        {
            Rectangle pantalla = Screen.PrimaryScreen.WorkingArea;
            StartPosition = FormStartPosition.Manual;
            Size = new Size(Math.Min(1500, pantalla.Width * 9 / 10), Math.Min(920, pantalla.Height * 9 / 10));
            Location = new Point(pantalla.X + (pantalla.Width - Width) / 2, pantalla.Y + (pantalla.Height - Height) / 2);
            try
            {
                string[] t = File.ReadAllText(recuerdo).Split(' ');
                var donde = new Rectangle(int.Parse(t[0]), int.Parse(t[1]), int.Parse(t[2]), int.Parse(t[3]));
                foreach (Screen s in Screen.AllScreens)
                    if (s.WorkingArea.IntersectsWith(Rectangle.Inflate(donde, -80, -80))) { Bounds = donde; break; }
                if (t[4] == "1") WindowState = FormWindowState.Maximized;
                zoom = Math.Max(0.3, Math.Min(3, double.Parse(t[5], CultureInfo.InvariantCulture)));
            }
            catch (IOException) { WindowState = FormWindowState.Maximized; }
            catch (FormatException) { }
            catch (IndexOutOfRangeException) { }
        }

        void Recordar()
        {
            Rectangle b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            string texto = string.Join(" ", b.X, b.Y, b.Width, b.Height, WindowState == FormWindowState.Maximized ? 1 : 0,
                zoom.ToString("0.###", CultureInfo.InvariantCulture));
            try { File.WriteAllText(recuerdo, texto); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }
}
