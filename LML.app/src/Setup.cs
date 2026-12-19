using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

static class Setup
{
    [DllImport("shell32.dll")]
    static extern void SHChangeNotify(int id, uint flags, IntPtr item, IntPtr other);

    public static void Install(string root)
    {
        Directory.CreateDirectory(root);
        bool demo = !File.Exists(Path.Combine(root, "Music", "library.sqlite")) && !File.Exists(Path.Combine(root, "Music", "library.json")) &&
                    !Directory.Exists(Path.Combine(root, "Music", "Audio"));
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("LML.zip")) using (
            var zip = new ZipArchive(stream, ZipArchiveMode.Read))
        {
            foreach (var entry in zip.Entries)
            {
                if (entry.Name == "" || (!demo && entry.FullName.Replace('\\', '/').StartsWith("Music/")))
                    continue;
                string path = Path.GetFullPath(Path.Combine(root, entry.FullName));
                if (!path.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("路徑錯誤");
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                entry.ExtractToFile(path, true);
            }
        }
    }
    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                   "Programs", "LML");
        if (MessageBox.Show("安裝 LML 與示範專輯，並建立桌面捷徑？\n" + root + "\n請先關閉 LML。", "LML " + Application.ProductVersion,
                            MessageBoxButtons.OKCancel) != DialogResult.OK)
            return;
        try
        {
            Install(root);
            string app = Path.Combine(root, "LML.exe");
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic link = shell.CreateShortcut(Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "LML.lnk"));
            link.TargetPath = app;
            link.WorkingDirectory = root;
            link.IconLocation = Path.Combine(root, "LML.app", "LML-2-7.ico") + ",0";
            link.Save();
            SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
            System.Diagnostics.Process.Start(app);
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "LML 安裝未完成");
        }
    }
}
