Option Explicit

Dim shell, fso, root, launcherPath, iconPath, desktopPath, shortcutPath
Dim shortcut, commandLine, powershellPath

Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
launcherPath = fso.BuildPath(root, "Run-BetaBrowser.ps1")
iconPath = fso.BuildPath(root, "Beta Browser.exe")

If Not fso.FileExists(launcherPath) Then
    MsgBox "Beta Browser files are missing. Extract the complete BetaBrowser folder again.", vbCritical, "Beta Browser"
    WScript.Quit 1
End If

' Create an easy-to-recognize desktop shortcut on first launch.
On Error Resume Next
desktopPath = shell.SpecialFolders("Desktop")
shortcutPath = fso.BuildPath(desktopPath, "Beta Browser.lnk")
Set shortcut = shell.CreateShortcut(shortcutPath)
shortcut.TargetPath = WScript.FullName
shortcut.Arguments = Chr(34) & WScript.ScriptFullName & Chr(34)
shortcut.WorkingDirectory = root
shortcut.IconLocation = iconPath & ",0"
shortcut.Description = "Start Beta Browser"
shortcut.Save
Err.Clear
On Error GoTo 0

' Apply the custom icon to the extracted folder.
On Error Resume Next
shell.Run "cmd.exe /c attrib +s " & Chr(34) & root & Chr(34) & " & attrib +h +s " & Chr(34) & fso.BuildPath(root, "desktop.ini") & Chr(34), 0, True
Err.Clear
On Error GoTo 0

powershellPath = shell.ExpandEnvironmentStrings("%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe")
commandLine = Chr(34) & powershellPath & Chr(34) & " -NoLogo -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File " & Chr(34) & launcherPath & Chr(34)
shell.Run commandLine, 0, False
