Surfr Jump Markers UXP
======================

This is the UXP alternative to the existing CEP panel. It is built for Premiere Pro 25.6.0 and later and puts jump markers on source clips.

Features
--------
- First setup derives the project root from the saved .prproj location. It imports supported media from the sibling 02 - Rushes folder, skips files already in the project, ignores .LRV files, creates the rough-cut sequence if missing, then synchronizes markers from 04 - Illustrations/session_details.json when present.
- Add / update jump markers always reads 04 - Illustrations/session_details.json beside the project folder. It does not open a file or folder picker; it reports a clear error if the expected file is missing.
- Every synchronization uses the Camera offset field directly. It defaults to 0 seconds, and negative values move markers earlier. No offset prompt is shown.
- Clip duration is read from Premiere's media out point when available, with metadata fallbacks for Premiere 25.6.
- Marker names and comments are English. Comments include jump height, airtime, distance, applied offset, and the calculation method.
- Delete jump markers removes only markers named "Jump N" from source video clips.

Load for development
--------------------
1. Install Adobe UXP Developer Tool from the Creative Cloud desktop app if it is not already installed.
2. Open UXP Developer Tool and choose Add Plugin, then select this folder (the folder containing manifest.json).
3. Load the plugin for Premiere Pro. In Premiere, open Window > UXP Plugins > Surfr Jump Markers UXP.
4. Keep this folder in place while the plugin is loaded from UXP Developer Tool.

The CEP panel remains in the sibling "Surfr Jump Markers CEP" folder and is installed separately using its own installer.

Limits
------
Premiere's UXP marker, import, and media APIs require a live Premiere session. Static code validation does not prove that the plugin can load or edit a project in the host; that needs to be checked from UXP Developer Tool in Premiere Pro 25.6.4.

The plugin requests full local file-system access so it can resolve the project-relative folders without opening repeated pickers. Its code uses the active project's folder structure for media and session data.
