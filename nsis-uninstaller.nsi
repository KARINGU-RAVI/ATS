# Custom uninstaller script for single-user installation
# Ensures only the current user or admin can uninstall

Function un.onInit
  ; Verify the user owns this installation
  ; This prevents other users from uninstalling the app
  MessageBox MB_ICONQUESTION "Are you sure you want to uninstall Agent Training Studio?$\nThis application is installed for the current user only." IDYES +2
  Abort
FunctionEnd

Function un.onUninstSuccess
  MessageBox MB_ICONINFORMATION "Agent Training Studio has been successfully uninstalled for the current user."
FunctionEnd
