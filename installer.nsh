; Remove the sign-in link handler the app adds when it runs. Updates run the uninstaller too, so leave it then.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\d2mainframe"
  ${endIf}
!macroend
