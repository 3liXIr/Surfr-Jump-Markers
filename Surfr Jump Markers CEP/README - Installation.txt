SURFR — JUMP MARKERS FOR PREMIERE PRO

This CEP panel provides three actions in Premiere: set up the project (First
setup), synchronize jump markers, and delete jump markers. It lets you run these
scripts from Premiere without using VS Code or ExtendScript Debugger.

Installation
1. Close Premiere Pro.
2. Open this folder in File Explorer.
3. Right-click “Install - Enable Panel.ps1” and choose “Run with PowerShell”.
   If Windows blocks the script, open PowerShell in this folder and run:
   powershell -ExecutionPolicy Bypass -File ".\Install - Enable Panel.ps1"
4. Restart Premiere Pro.
5. Open Window > Extensions > Surfr — Jump Markers.
6. Open and save your project, then choose an action in the panel.

Keyboard shortcuts
Click the panel to give it focus, even if its contents are not visible. Then use:
- Ctrl+Alt+1: First setup
- Ctrl+Alt+2: Synchronize jump markers
- Ctrl+Alt+3: Delete jump markers
These shortcuts only work while the CEP panel has focus.

CEP debugging page in Chrome
Start Premiere Pro and open the CEP panel, then double-click
“Open interface in Chrome.bat” to open:
http://127.0.0.1:8708/
This page lists Premiere's remote-debugging targets. Use the “inspect” link next
to the panel target to inspect its HTML and JavaScript. It is a debugging page,
not a standalone copy of the interface.

The installer enables PlayerDebugMode for CSXS.12 for the current Windows user.
This is required to load the local unsigned panel. The script does not request
administrator rights. A timestamped backup of the previous installation is
saved in %APPDATA%\Adobe\CEP\backups.

How it works
- First setup imports supported video, audio, and image files from 02 - Rushes
  and skips media that is already in the project. It does not import .LRV files.
- After setup, it automatically synchronizes jump markers if the adjacent
  04 - Illustrations/session_details.json contains usable jump timestamps.
- The marker script looks for 04 - Illustrations/session_details.json next to
  the project. If that file is missing or has no jump data, it asks you to select
  the full session JSON downloaded from Surfr.
- Markers are placed on source clips in the Project panel, not on the sequence.
- The first marker pass uses a 0-second camera offset without asking. Later runs
  ask for an offset when Jump N markers already exist, then add, update, or remove
  markers to match the session and the offset.
- Only markers named “Jump N” are managed. Other markers are kept.
- The panel displays a short result summary instead of a large report dialog.

Uninstallation
Delete the folder %APPDATA%\Adobe\CEP\extensions\com.mathis.surfrjumpmarkers.
PlayerDebugMode can stay enabled if other local unsigned extensions need it. To
disable it manually, remove the registry value
HKCU\Software\Adobe\CSXS.12\PlayerDebugMode.

Note
CEP uses ExtendScript as its bridge to Premiere. This panel provides buttons in
Premiere so you do not have to select and evaluate JSX files in VS Code each
time. Native UXP integration requires Premiere Pro 25.6 or later.
