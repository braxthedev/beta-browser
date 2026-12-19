; Reuse an existing desktop link or create one; apply the user's selected Veyro icon.
; The NSIS installer handles replacing the previous app files in-place.
!macro customInstall
  DetailPrint "Ensuring the Veyro desktop and Start Menu shortcuts..."
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\resources\repair-shortcuts.ps1" -InstallDir "$INSTDIR" -UserDataDir "$APPDATA\beta-browser"'
!macroend
