# Custom installer script to restrict installation to default user
# This ensures the app is installed only for the current user and prevents other users from modifying it

Function .onInit
  ; Check if elevating to admin - we don't allow this for per-user installation
  ${If} $0 == "admin"
    MessageBox MB_ICONSTOP "This application must be installed as the current user. Please run the installer without administrator privileges."
    Abort
  ${EndIf}
  
  ; Get the current username
  nsExec::Exec 'whoami /nologo'
  Pop $0
  
  ; Store installation directory to user's AppData folder only
  ${If} $APPDATA == ""
    MessageBox MB_ICONSTOP "Unable to determine user profile directory. Installation cannot proceed."
    Abort
  ${EndIf}
  
  ; Set install directory to current user's local AppData
  StrCpy $INSTDIR "$LOCALAPPDATA\Agent Training Studio"
FunctionEnd

Function .onInstSuccess
  MessageBox MB_ICONINFORMATION "Agent Training Studio has been installed for the current user.$\nOther users will need to install the application separately."
FunctionEnd
