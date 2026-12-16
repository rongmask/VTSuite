param([switch]$CheckWindow)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$root=(Get-Item -LiteralPath $PSScriptRoot).Parent.Parent.FullName
function Invoke-VtLocalRecovery([string]$Request) {
    $info=New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName=Join-Path $root '.runtime\tools\node_modules\node-win-x64\bin\node.exe'
    $info.WorkingDirectory=$root
    $info.Arguments='src/accounts/recovery.mjs'
    if(!$Request){$info.Arguments+=' --account'}
    $info.UseShellExecute=$false
    $info.CreateNoWindow=$true
    $info.RedirectStandardInput=$true
    $info.RedirectStandardOutput=$true
    $info.RedirectStandardError=$true
    $info.StandardOutputEncoding=[Text.Encoding]::UTF8
    $info.StandardErrorEncoding=[Text.Encoding]::UTF8
    $info.EnvironmentVariables.Remove('NODE_OPTIONS')
    $proc=[Diagnostics.Process]::Start($info)
    try {
        if($Request){
            $bytes=[Text.Encoding]::UTF8.GetBytes($Request)
            try {$proc.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)}
            finally {[Array]::Clear($bytes,0,$bytes.Length)}
        }
        $proc.StandardInput.Close()
        $out=$proc.StandardOutput.ReadToEnd()
        $err=$proc.StandardError.ReadToEnd()
        $proc.WaitForExit()
        if($proc.ExitCode -ne 0){throw $err}
        return $out
    } finally {$proc.Dispose()}
}
try {$username=Invoke-VtLocalRecovery ''}
catch {[Windows.Forms.MessageBox]::Show($_.Exception.Message,'VTSuite') | Out-Null;exit 1}
$form=New-Object Windows.Forms.Form
$form.Text='VTSuite · 本机管理员密码重置'
$form.StartPosition='CenterScreen'
$form.FormBorderStyle='FixedDialog'
$form.MaximizeBox=$false
$form.Font=New-Object Drawing.Font('Microsoft YaHei UI',10)
$form.ClientSize=New-Object Drawing.Size(480,305)
$form.BackColor=[Drawing.Color]::White
function Add-VtRecoveryControl([string]$kind,[string]$text,[int]$x,[int]$y,[int]$w,[int]$h) {
    $c=New-Object ('System.Windows.Forms.'+$kind)
    $c.Text=$text
    $c.SetBounds($x,$y,$w,$h)
    $form.Controls.Add($c)
    return $c
}
$label=Add-VtRecoveryControl Label ('管理员账号    '+$username) 24 22 430 31
$label.UseMnemonic=$false
$label.ForeColor=[Drawing.Color]::FromArgb(30,74,160)
$null=Add-VtRecoveryControl Label '新密码' 24 70 103 26
$one=Add-VtRecoveryControl TextBox '' 132 67 319 30
$null=Add-VtRecoveryControl Label '确认新密码' 24 117 103 26
$two=Add-VtRecoveryControl TextBox '' 132 114 319 30
foreach($box in @($one,$two)){$box.UseSystemPasswordChar=$true;$box.MaxLength=128}
$note=Add-VtRecoveryControl Label '密码至少 8 位。提交后请确认 Windows 管理员授权。' 24 165 430 64
$cancel=Add-VtRecoveryControl Button '取消' 212 242 89 37
$save=Add-VtRecoveryControl Button '重置密码' 317 242 134 37
$save.BackColor=[Drawing.Color]::FromArgb(40,101,230)
$save.ForeColor=[Drawing.Color]::White
$save.FlatStyle='Flat'
$form.AcceptButton=$save
$form.CancelButton=$cancel
$cancel.Add_Click({$form.Close()})
$save.Add_Click({
    $note.ForeColor=[Drawing.Color]::Firebrick
    if($one.Text.Trim().Length -lt 8){$note.Text='新密码至少 8 位。';return}
    if($one.Text -cne $two.Text){$note.Text='两次输入的密码不一致。';return}
    $save.Enabled=$false
    $note.Text='请在 Windows 弹窗中确认授权。'
    $form.Refresh()
    try{
        $null=Invoke-VtLocalRecovery (@{username=$username;password=$one.Text}|ConvertTo-Json -Compress)
    }catch{
        $note.Text=$_.Exception.Message
        $save.Enabled=$true
        return
    }finally{$one.Clear();$two.Clear()}
    [Windows.Forms.MessageBox]::Show($form,'密码已重置。请用新密码登录，并重新导出账户备份。','VTSuite')|Out-Null
    $form.Close()
    Start-Process -FilePath 'http://127.0.0.1:18372/'
})
if($CheckWindow){
    if(!$username -or !$one.UseSystemPasswordChar -or !$two.UseSystemPasswordChar){throw 'Window validation failed'}
    $form.Dispose()
    Write-Output 'Window and administrator lookup OK'
    exit 0
}
try {$null=$form.ShowDialog()} finally {$form.Dispose()}
