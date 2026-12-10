(function () {
    var inPanel = false;
    try { inPanel = $.global.SurfrPanelMode === true; } catch (ignore) {}
    function notify(message) {
        if (inPanel) $.global.SurfrPanelResult = String(message);
        else alert(message);
    }

    var folderNames = ["AUDIO", "EXPORT", "ILLUSTRATIONS", "PROJET", "RUSHES"];
    var rootBin = app.project.rootItem;
    var bins = {};

    // Créer les chutiers si nécessaire
    for (var i = 0; i < folderNames.length; i++) {
        var name = folderNames[i];
        var bin = null;

        for (var j = 0; j < rootBin.children.numItems; j++) {
            if (rootBin.children[j].name === name) {
                bin = rootBin.children[j];
                break;
            }
        }

        if (!bin) {
            bin = rootBin.createBin(name);
        }

        bins[name] = bin;
    }

    var rushesBin = bins["RUSHES"];

    // Obtenir le chemin du projet
    var projectPath = app.project.path;
    if (!projectPath) {
        notify("Save the project before running First setup.");
        return;
    }

    var file = new File(projectPath);
    var parentFolder = file.parent.parent;
    var rushesFolder = new Folder(parentFolder.fsName + "/02 - Rushes");

    if (!rushesFolder.exists) {
        notify("The 02 - Rushes folder could not be found.");
        return;
    }

    // Tous les fichiers importables (même dossier)
    var rushFiles = rushesFolder.getFiles(function (f) {
        return f instanceof File && f.name.match(/\.(mp4|mov|avi|mkv|jpg|jpeg|png|heic|insv)$/i);
    });

    if (rushFiles.length === 0) {
        notify("No supported files were found in 02 - Rushes.");
        return;
    }

    // Liste des fichiers déjà importés
    var alreadyImported = {};
    function collectImportedPaths(bin) {
        for (var i = 0; i < bin.children.numItems; i++) {
            var item = bin.children[i];
            if (item && item.type === ProjectItemType.CLIP && item.getMediaPath) {
                var path = item.getMediaPath();
                if (path) {
                    alreadyImported[String(path).toLowerCase()] = true;
                }
            }
        }
    }
    collectImportedPaths(rushesBin);
    collectImportedPaths(bins["AUDIO"]);
    collectImportedPaths(bins["ILLUSTRATIONS"]);

    // Fichiers à importer (sauf doublons)
    var importPaths = [];
    var audioPaths = [];
    var illustrationPaths = [];

    for (var i = 0; i < rushFiles.length; i++) {
        var path = rushFiles[i].fsName;
        var lowerPath = String(path).toLowerCase();

        if (lowerPath.match(/\.(insv|mp4|mov|avi|mkv)$/)) {
            if (!alreadyImported[lowerPath]) {
                importPaths.push(path);
            }
        } else if (lowerPath.match(/\.(wav|mp3|aif|aiff|m4a)$/)) {
            if (!alreadyImported[lowerPath]) {
                audioPaths.push(path);
            }
        } else if (lowerPath.match(/\.(jpg|jpeg|png|heic)$/)) {
            if (!alreadyImported[lowerPath]) {
                illustrationPaths.push(path);
            }
        }
    }

    // Importer les fichiers .insv dans RUSHES
    if (importPaths.length > 0) {
        app.project.importFiles(
            importPaths,
            1,           // suppress UI
            rushesBin,   // target bin
            0            // no sequence
        );
    }

    if (audioPaths.length > 0) {
        app.project.importFiles(audioPaths, 1, bins["AUDIO"], 0);
    }

    if (illustrationPaths.length > 0) {
        app.project.importFiles(illustrationPaths, 1, bins["ILLUSTRATIONS"], 0);
    }

    // Créer une séquence de dérushage
    var seqName = "Rough Cut - Selection 1";
    var seqExists = false;
    for (var i = 0; i < bins["PROJET"].children.numItems; i++) {
        if (bins["PROJET"].children[i].name === seqName) {
            seqExists = true;
            break;
        }
    }
    if (!seqExists && rushesBin.children.numItems > 0) {
        var firstClip = rushesBin.children[0];
        if (firstClip && firstClip.type === ProjectItemType.CLIP) {
            app.project.createNewSequenceFromClips(seqName, [firstClip]);
            var newSeq = app.project.sequences[app.project.sequences.numSequences - 1];
            bins["PROJET"].appendChild(newSeq.projectItem);
        }
    }

    // Automatically synchronize jump markers when this project has a complete
    // Surfr session JSON beside it. Do not open a file picker from First setup.
    var syncSummary = "";
    var sessionDetailsFile = new File(parentFolder.fsName + "/04 - Illustrations/session_details.json");
    var hasUsableJumpData = false;
    if (sessionDetailsFile.exists && sessionDetailsFile.open("r")) {
        var sessionText = sessionDetailsFile.read();
        sessionDetailsFile.close();
        try {
            var sessionData = eval("(" + sessionText + ")");
            if (sessionData && sessionData.jumps && sessionData.jumps.length) {
                for (var jumpIndex = 0; jumpIndex < sessionData.jumps.length; jumpIndex++) {
                    var jumpEpoch = Number(sessionData.jumps[jumpIndex].gpsstartepoch || sessionData.jumps[jumpIndex].gpsStartEpoch || 0);
                    if (jumpEpoch > 0) {
                        hasUsableJumpData = true;
                        break;
                    }
                }
            }
        } catch (ignoreSessionJson) {}
    }

    if (hasUsableJumpData) {
        var previousPanelMode = false;
        try { previousPanelMode = $.global.SurfrPanelMode === true; } catch (ignorePanelMode) {}
        try {
            var scriptsFolder = "";
            try { scriptsFolder = String($.global.SurfrPanelScriptsFolder || ""); } catch (ignoreScriptsFolder) {}
            if (!scriptsFolder) scriptsFolder = new File($.fileName).parent.fsName;
            var markerScript = new File(scriptsFolder + "/Add Markers.jsx");
            if (!markerScript.exists) {
                syncSummary = "Jump marker script not found; synchronization was skipped.";
            } else {
                $.global.SurfrPanelMode = true;
                $.global.SurfrPanelResult = "";
                $.evalFile(markerScript);
                syncSummary = $.global.SurfrPanelResult || "Jump marker synchronization was cancelled.";
            }
        } catch (syncError) {
            syncSummary = "Jump marker synchronization failed: " + syncError.toString();
        } finally {
            $.global.SurfrPanelMode = previousPanelMode;
        }
    } else {
        syncSummary = "No complete Surfr session JSON found; jump marker synchronization was skipped.";
    }

    var msg = "Import complete.\n";
    msg += importPaths.length + " file(s) imported.";
    msg += "\n" + audioPaths.length + " audio file(s) imported.";
    msg += "\n" + illustrationPaths.length + " image(s) imported.";
    if (inPanel) {
        msg = "Setup complete: " +
            (importPaths.length + audioPaths.length + illustrationPaths.length) +
            " file(s) imported (" + importPaths.length + " video(s), " + audioPaths.length + " audio, " + illustrationPaths.length +
            " image(s)). " + syncSummary;
    } else {
        msg += "\n" + syncSummary;
    }
    notify(msg);
})();
