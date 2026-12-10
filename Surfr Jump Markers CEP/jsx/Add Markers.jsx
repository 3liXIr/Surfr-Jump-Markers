/*
 * Ajoute les marqueurs Surfr aux éléments vidéo du projet Premiere ouvert.
 * Données attendues : 04 - Illustrations/session_details.json avec startepoch
 * et jumps[].gpsstartepoch. Les marqueurs sont posés sur les éléments (clips),
 * pas sur la séquence. Compatible ExtendScript ES3.
 */
(function () {
    var inPanel = false;
    try { inPanel = $.global.SurfrPanelMode === true; } catch (ignore) {}
    function notify(message) {
        if (inPanel) $.global.SurfrPanelResult = String(message);
        else alert(message);
    }

    var project = app.project;
    if (!project || !app.isDocumentOpen()) {
        notify("Open and save a Premiere project.");
        return;
    }

    var correction = 0;

    function findSessionFile() {
        var projectFile = new File(project.path);
        if (projectFile.exists) {
            var projectFolder = projectFile.parent.parent;
            var adjacent = new File(projectFolder.fsName + "/04 - Illustrations/session_details.json");
            if (adjacent.exists) return adjacent;
        }
        return File.openDialog(
            "Select the full Surfr session JSON (including jump data)",
            "JSON:*.json"
        );
    }

    function readSession(file) {
        if (!file || !file.exists || !file.open("r")) return null;
        var text = file.read();
        file.close();
        try { return eval("(" + text + ")"); }
        catch (ignore) { return null; }
    }

    var sessionFile = findSessionFile();
    if (!sessionFile) return;
    var data = readSession(sessionFile);
    if (!data || !data.jumps || !data.jumps.length) {
        notify(
            "The project's session_details.json does not contain jump data.\n" +
            "Select the full session JSON downloaded from Surfr in the next step.\n" +
            "The summary file fiche_session.json cannot be used."
        );
        sessionFile = File.openDialog("Select the full Surfr session JSON", "JSON:*.json");
        if (!sessionFile) return;
        data = readSession(sessionFile);
        if (!data || !data.jumps || !data.jumps.length) {
            notify("This file contains no usable jumps.");
            return;
        }
    }

    function filenameDateEpoch(path) {
        var name = String(path).split(/[\\\/]/).pop();
        var m = name.match(/(?:VID[_-]?)?(\d{4})(\d{2})(\d{2})[_-]?(\d{2})(\d{2})(\d{2})/i);
        if (!m) return null;
        // Les dates des noms Insta360 sont l'heure locale affichée par la caméra.
        return new Date(
            parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10),
            parseInt(m[4], 10), parseInt(m[5], 10), parseInt(m[6], 10)
        ).getTime();
    }

    function metadataDateEpoch(item) {
        if (!item.getXMPMetadata) return null;
        var xml = "";
        try { xml = item.getXMPMetadata() || ""; } catch (ignore) { return null; }
        var m = xml.match(/<(?:xmp:CreateDate|xmpDM:shotDate|exif:DateTimeOriginal|photoshop:DateCreated)[^>]*>([^<]+)<\//i);
        if (!m) return null;
        var d = m[1].match(/^(\d{4})[-:](\d{2})[-:](\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/i);
        if (!d) return null;
        var ms = d[7] ? parseInt((d[7] + "000").substring(0, 3), 10) : 0;
        var epoch = Date.UTC(
            parseInt(d[1], 10), parseInt(d[2], 10) - 1, parseInt(d[3], 10),
            parseInt(d[4], 10), parseInt(d[5], 10), parseInt(d[6], 10), ms
        );
        if (d[8] && d[8].toUpperCase() !== "Z") {
            var zone = d[8].match(/^([+-])(\d{2}):?(\d{2})$/);
            if (zone) {
                var zoneMinutes = (parseInt(zone[2], 10) * 60) + parseInt(zone[3], 10);
                epoch -= (zone[1] === "+" ? 1 : -1) * zoneMinutes * 60000;
            }
        } else if (!d[8]) {
            // Une date XMP sans fuseau est interprétée comme heure locale.
            epoch = new Date(
                parseInt(d[1], 10), parseInt(d[2], 10) - 1, parseInt(d[3], 10),
                parseInt(d[4], 10), parseInt(d[5], 10), parseInt(d[6], 10), ms
            ).getTime();
        }
        return epoch;
    }

    function mediaDurationSeconds(item) {
        try {
            var outPoint = item.getOutPoint();
            if (outPoint && !isNaN(outPoint.seconds) && outPoint.seconds > 0) return outPoint.seconds;
            if (outPoint && outPoint.ticks) return Number(outPoint.ticks) / 254016000000;
        } catch (ignore) {}
        try {
            var duration = item.duration;
            if (duration && !isNaN(duration.seconds) && duration.seconds > 0) return duration.seconds;
        } catch (ignore2) {}
        return 0;
    }

    function isVideoPath(path) {
        return /\.(insv|mp4|mov|m4v|avi|mkv|mts|m2ts|3gp|mxf)$/i.test(path);
    }

    var jumps = [];
    for (var j = 0; j < data.jumps.length; j++) {
        var jump = data.jumps[j];
        var epoch = Number(jump.gpsstartepoch || jump.gpsStartEpoch || 0);
        if (epoch > 0) jumps.push({ nr: jump.nr, epoch: epoch, details: jump });
    }
    if (!jumps.length) {
        notify("Jump data was found, but GPS timestamps are missing.");
        return;
    }

    var videos = [];
    function walk(bin) {
        for (var i = 0; i < bin.children.numItems; i++) {
            var item = bin.children[i];
            if (item.type === ProjectItemType.BIN) walk(item);
            else if (item && item.getMediaPath) {
                var path = "";
                try { path = item.getMediaPath() || ""; } catch (ignore) {}
                if (path && isVideoPath(path)) videos.push({ item: item, path: path });
            }
        }
    }
    walk(project.rootItem);

    // Premier ajout sans question (correction 0 s); les synchronisations
    // suivantes demandent un décalage si des marqueurs Jump N existent déjà.
    var hasExistingJumpMarkers = false;
    function collectionHasJumpMarkers(collection) {
        if (!collection || !collection.getFirstMarker || !collection.getNextMarker) return false;
        var marker = collection.getFirstMarker();
        while (marker) {
            if (/^Jump\s+\d+$/i.test(String(marker.name || ""))) return true;
            marker = collection.getNextMarker(marker);
        }
        return false;
    }
    for (var existingVideoIndex = 0; existingVideoIndex < videos.length; existingVideoIndex++) {
        if (collectionHasJumpMarkers(videos[existingVideoIndex].item.getMarkers())) {
            hasExistingJumpMarkers = true;
            break;
        }
    }
    if (!hasExistingJumpMarkers && project.sequences) {
        for (var existingSequenceIndex = 0; existingSequenceIndex < project.sequences.numSequences; existingSequenceIndex++) {
            if (collectionHasJumpMarkers(project.sequences[existingSequenceIndex].markers)) {
                hasExistingJumpMarkers = true;
                break;
            }
        }
    }
    if (hasExistingJumpMarkers) {
        var correctionText = prompt(
            "Camera offset in seconds.\n" +
            "A negative value moves markers earlier.\n" +
            "Measure the difference on a visible jump. Enter 0 for no correction.",
            "0",
            "Surfr markers — camera offset"
        );
        if (correctionText === null) return;
        correctionText = String(correctionText).replace(",", ".");
        correction = parseFloat(correctionText);
        if (isNaN(correction)) {
            notify("Invalid offset. Enter a number of seconds, for example -17.9.");
            return;
        }
    }

    var created = [], updated = [], removed = [], noDate = [], noDuration = [], noMatch = [];
    var matchedJumps = {};
    for (var v = 0; v < videos.length; v++) {
        var video = videos[v];
        var startEpoch = filenameDateEpoch(video.path);
        var dateSource = "filename timestamp";
        if (startEpoch === null) {
            startEpoch = metadataDateEpoch(video.item);
            dateSource = "XMP metadata";
        }
        if (startEpoch === null || isNaN(startEpoch)) {
            noDate.push(video.item.name);
            continue;
        }
        var duration = mediaDurationSeconds(video.item);
        if (!(duration > 0)) {
            noDuration.push(video.item.name);
            continue;
        }

        var markers = video.item.getMarkers();
        var oldJumpMarkers = [];
        var oldByName = {};
        var oldMarker = markers.getFirstMarker();
        while (oldMarker) {
            if (/^Jump \d+$/.test(String(oldMarker.name || ""))) {
                oldJumpMarkers.push(oldMarker);
                var oldName = String(oldMarker.name);
                if (!oldByName[oldName]) oldByName[oldName] = [];
                oldByName[oldName].push(oldMarker);
            }
            oldMarker = markers.getNextMarker(oldMarker);
        }

        var desired = [];
        for (var q = 0; q < jumps.length; q++) {
            var seconds = (jumps[q].epoch - startEpoch) / 1000 + correction;
            if (seconds < 0 || seconds >= duration) continue;
            matchedJumps[String(jumps[q].nr)] = true;
            var label = "Jump " + jumps[q].nr;
            desired.push({ label: label, seconds: seconds, jump: jumps[q] });
        }

        var successfullySynced = {};
        for (var d = 0; d < desired.length; d++) {
            var target = desired[d];
            var marker = markers.createMarker(target.seconds);
            if (!marker) {
                noMatch.push(target.label + " — could not be created on " + video.item.name);
                continue;
            }
            marker.name = target.label;
            var details = target.jump.details;
            var comment = "Surfr — " + (details.timestring || "") + "\n";
            if (details.height !== undefined) comment += "Height: " + Number(details.height).toFixed(1) + " m\n";
            if (details.airtime !== undefined) comment += "Airtime: " + Number(details.airtime).toFixed(2) + " s\n";
            if (details.distance !== undefined && details.distance !== null) {
                comment += "Distance: " + Number(details.distance).toFixed(2) + " m\n";
            }
            comment += "Applied camera offset: " + (correction > 0 ? "+" : "") + correction.toFixed(2) + " s\n";
            comment += "Calculation method: " + dateSource + ".";
            marker.comments = comment;
            successfullySynced[target.label] = true;
            var action = oldByName[target.label] ? updated : created;
            action.push(target.label + " — " + video.item.name + " at " + target.seconds.toFixed(2) + " s");
        }

        // Retirer les anciens marqueurs Surfr déplacés ou devenus obsolètes.
        // Les marqueurs non nommés « Jump N » ne sont jamais touchés.
        for (var oldIndex = 0; oldIndex < oldJumpMarkers.length; oldIndex++) {
            var obsolete = oldJumpMarkers[oldIndex];
            if (!successfullySynced[String(obsolete.name)]) continue;
            try { markers.deleteMarker(obsolete); } catch (ignoreDelete) {}
        }
        for (var oldIndex2 = 0; oldIndex2 < oldJumpMarkers.length; oldIndex2++) {
            var stale = oldJumpMarkers[oldIndex2];
            var staleName = String(stale.name);
            if (successfullySynced[staleName]) continue;
            var stillDesired = false;
            for (var desiredIndex = 0; desiredIndex < desired.length; desiredIndex++) {
                if (desired[desiredIndex].label === staleName) { stillDesired = true; break; }
            }
            if (stillDesired) continue;
            try {
                markers.deleteMarker(stale);
                removed.push(staleName + " — " + video.item.name);
            } catch (ignoreStaleDelete) {}
        }
    }

    for (var unassigned = 0; unassigned < jumps.length; unassigned++) {
        if (!matchedJumps[String(jumps[unassigned].nr)]) noMatch.push("Jump " + jumps[unassigned].nr);
    }

    var saved = project.save();
    var report;
    if (inPanel) {
        report = "Added: " + created.length +
            ". Updated: " + updated.length +
            ". Removed: " + removed.length +
            ". Jumps without a matching clip: " + noMatch.length +
            ". Camera offset: " + correction + " s.";
    } else {
        report = "Project: " + project.path + "\n" +
            "JSON: " + sessionFile.fsName + "\n" +
            "Videos found: " + videos.length + "\n" +
            "Markers added: " + created.length + (created.length ? "\n" + created.join("\n") : "") + "\n" +
            "Markers updated: " + updated.length + (updated.length ? "\n" + updated.join("\n") : "") + "\n" +
            "Markers removed: " + removed.length + "\n" +
            "No usable date: " + noDate.length + (noDate.length ? "\n" + noDate.join(", ") : "") + "\n" +
            "Unknown duration: " + noDuration.length + "\n" +
            "No matching video / errors: " + noMatch.length + (noMatch.length ? "\n" + noMatch.join(", ") : "") + "\n" +
            "Camera offset: " + correction + " s\n" +
            "Project saved: " + saved;
    }
    notify(report);
})();

