; The installer remembers its folder under Software\<publisher>\<product>.
; Releases before 1.0.0 carried another publisher name, so without this file
; an update would not find an install in a chosen folder and would put a
; second copy in the default one. The product's uninstall entry names no
; publisher and holds the folder of every release, so it is read instead.
;
; This file is included before the template defines its own names, so they are
; written out here. Keep PUBLISHER_KEY equal to bundle.publisher.
!include LogicLib.nsh

!define PUBLISHER_KEY "Software\Hoops McCann\HOI4 Mod Setup"
!define PRODUCT_UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\HOI4 Mod Setup"
!define DEFAULT_INSTALL_DIR "$LOCALAPPDATA\HOI4 Mod Setup"

; Runs before the first page, also in the passive mode the updater uses.
!define MUI_CUSTOMFUNCTION_GUIINIT AdoptFormerInstall

Function AdoptFormerInstall
  Push $0
  Push $1
  Push $2
  ReadRegStr $0 HKCU "${PUBLISHER_KEY}" ""
  ReadRegStr $1 HKCU "${PRODUCT_UNINSTALL_KEY}" "InstallLocation"
  ; The entry holds the folder in quotation marks.
  StrCpy $2 $1 1
  ${If} $2 == '"'
    StrCpy $1 $1 -1 1
  ${EndIf}
  ${If} $0 == ""
  ${AndIf} $1 != ""
  ${AndIf} ${FileExists} "$1\hoi4-mod-setup.exe"
    WriteRegStr HKCU "${PUBLISHER_KEY}" "" $1
    ; A folder given on the command line stays the user's choice.
    ${If} $INSTDIR == "${DEFAULT_INSTALL_DIR}"
      StrCpy $INSTDIR $1
    ${EndIf}
  ${EndIf}
  Pop $2
  Pop $1
  Pop $0
FunctionEnd

; A silent install shows no window, so the function above has not run yet.
!macro NSIS_HOOK_PREINSTALL
  ${If} ${Silent}
    Call AdoptFormerInstall
    SetOutPath $INSTDIR
    ${If} $INSTDIR != "${DEFAULT_INSTALL_DIR}"
      ; Removes the default folder only when it is empty.
      RMDir "${DEFAULT_INSTALL_DIR}"
    ${EndIf}
  ${EndIf}
!macroend
