; Keep existing Beta Browser shortcuts in sync with the executable's embedded icon.
; This runs in the installing user's context, so it can also repair their pinned taskbar link.
!macro customInstall
  DetailPrint "Refreshing Beta Browser desktop, Start Menu and taskbar shortcuts..."
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\resources\repair-shortcuts.ps1" -InstallDir "$INSTDIR"'
!macroend
