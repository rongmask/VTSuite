using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
[assembly: AssemblyTitle("VTSuite 管理员密码重置")]
[assembly: AssemblyProduct("VTSuite")]
[assembly: AssemblyVersion("0.7.0.0")]

class Recovery {
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Node = Path.Combine(Root,".runtime","tools","node_modules","node-win-x64","bin","node.exe");
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
    static string Run(string request) {
        if (!File.Exists(Node)) throw new IOException("请将工具放回 VTSuite 工程目录。");
        var info = new ProcessStartInfo(Node,"src/accounts/recovery.mjs"+(request==null?" --account":"")){
            WorkingDirectory=Root,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
            StandardOutputEncoding=Utf8,StandardErrorEncoding=Utf8
        };
        info.EnvironmentVariables.Remove("NODE_OPTIONS");
        using (var p=Process.Start(info)) {
            if (request!=null) {
                byte[] bytes=Utf8.GetBytes(request);
                try {p.StandardInput.BaseStream.Write(bytes,0,bytes.Length);}
                finally {Array.Clear(bytes,0,bytes.Length);}
            }
            p.StandardInput.Close();
            var error=p.StandardError.ReadToEndAsync();
            var output=p.StandardOutput.ReadToEnd();
            p.WaitForExit();
            if(p.ExitCode!=0)throw new Exception(error.Result.Trim());
            return output.Trim();
        }
    }
    static string Validate(string a,string b){
        if(a.Trim().Length<8)return "新密码至少需要 8 位。";
        if(a!=b)return "两次输入的密码不一致，请重新确认。";
        return null;
    }
    [STAThread]
    static int Main(string[] args) {
        bool preview=args.Length==1 && args[0]=="--preview";
        try {
            var app=new Application();
            var asm=Assembly.GetExecutingAssembly();
            Window win;
            using(var xml=asm.GetManifestResourceStream("Window.xaml"))win=(Window)XamlReader.Load(xml);
            using(var icon=asm.GetManifestResourceStream("Lock.ico")){
                var frames=new IconBitmapDecoder(icon,BitmapCreateOptions.PreservePixelFormat,BitmapCacheOption.OnLoad).Frames;
                win.Icon=frames[frames.Count-1];
                ((Image)win.FindName("Logo")).Source=win.Icon;
            }
            var first=(PasswordBox)win.FindName("First");
            var second=(PasswordBox)win.FindName("Second");
            var submit=(Button)win.FindName("Submit");
            var note=(TextBlock)win.FindName("Notice");
            var panel=(StackPanel)win.FindName("Panel");
            var username=Run(null);
            if(String.IsNullOrWhiteSpace(username))throw new Exception("未找到管理员账号。");
            ((TextBlock)win.FindName("Account")).Text="本机账号  ·  "+(preview?"admin":username);
            if(preview){
                if(Validate("123","123")==null||Validate("12345678","12345679")==null) return 2;
                panel.Measure(new Size(366,double.PositiveInfinity));
                var size=new Size(366,panel.DesiredSize.Height-54);
                panel.Margin=new Thickness(0);
                panel.Measure(size);panel.Arrange(new Rect(size));panel.UpdateLayout();
                var visual=new DrawingVisual();
                using(var dc=visual.RenderOpen()){
                    dc.DrawRectangle(Brushes.White,null,new Rect(0,0,426,size.Height+54));
                    dc.DrawRectangle(new VisualBrush(panel),null,new Rect(30,28,366,size.Height));
                }
                var bmp=new RenderTargetBitmap(852,(int)Math.Ceiling((size.Height+54)*2),192,192,PixelFormats.Pbgra32);
                bmp.Render(visual);
                var png=new PngBitmapEncoder();png.Frames.Add(BitmapFrame.Create(bmp));
                using(var f=File.Create(Path.Combine(Root,".runtime","temp","recovery-preview.png")))png.Save(f);
                return 0;
            }
            bool busy=false;
            ((Button)win.FindName("Cancel")).Click+=(s,e)=>win.Close();
            win.PreviewKeyDown+=(s,e)=>{
                if(e.Key==System.Windows.Input.Key.Escape && !busy){e.Handled=true;win.Close();}
            };
            win.ContentRendered+=(s,e)=>first.Focus();
            win.Closing+=(s,e)=>{e.Cancel=busy;};
            submit.Click+=async (s,e)=>{
                if(busy)return;
                note.Foreground=Brushes.Firebrick;
                var problem=Validate(first.Password,second.Password);
                if(problem!=null){note.Text=problem;if(first.Password.Trim().Length<8)first.Focus();else {second.Focus();second.SelectAll();}return;}
                busy=true; panel.IsEnabled=false;
                note.Foreground=Brushes.SteelBlue;note.Text="请在 Windows 弹窗中确认授权。";
                submit.Content="等待授权…";
                try{
                    string request=new JavaScriptSerializer().Serialize(new {username=username,password=first.Password});
                    first.Clear();second.Clear();
                    await Task.Run(()=>Run(request));
                }catch(Exception ex){
                    note.Foreground=Brushes.Firebrick;note.Text=ex.Message;
                    panel.IsEnabled=true;busy=false;submit.Content="重置密码";first.Focus();return;
                }
                busy=false;
                MessageBox.Show(win,"密码已重置。请使用新密码登录，并重新导出账户备份。","VTSuite",MessageBoxButton.OK,MessageBoxImage.Information);
                win.Close();
                try{Process.Start(new ProcessStartInfo("http://127.0.0.1:18372/"){UseShellExecute=true});}catch{}
            };
            return app.Run(win);
        }catch(Exception ex){
            if(preview)File.WriteAllText(Path.Combine(Root,".runtime","temp","recovery-preview-error.txt"),ex.ToString());
            else MessageBox.Show(ex.Message,"VTSuite",MessageBoxButton.OK,MessageBoxImage.Error);
            return 1;
        }
    }
}
