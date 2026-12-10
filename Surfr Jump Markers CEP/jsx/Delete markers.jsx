/*
 * Supprime les marqueurs de sauts nommés « Jump N » du projet Premiere ouvert.
 * Cible les marqueurs de clip et les anciens marqueurs de séquence.
 * Les marqueurs portant un autre nom sont conservés.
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
        notify("No Premiere project is open.");
        return;
    }

    var removed = 0;
    var failures = [];

    function removeJumpMarkers(collection, label) {
        if (!collection || !collection.getFirstMarker || !collection.getNextMarker) return;
        var targets = [];
        var marker = collection.getFirstMarker();
        while (marker) {
            var next = collection.getNextMarker(marker);
            if (marker.name && /^Jump\s+\d+$/i.test(String(marker.name))) targets.push(marker);
            marker = next;
        }
        for (var i = 0; i < targets.length; i++) {
            try {
                collection.deleteMarker(targets[i]);
                removed++;
            } catch (error) {
                failures.push(label + " — " + targets[i].name + " : " + error.toString());
            }
        }
    }

    function walk(bin) {
        for (var i = 0; i < bin.children.numItems; i++) {
            var item = bin.children[i];
            if (item.type === ProjectItemType.BIN) {
                walk(item);
            } else if (item && item.getMarkers) {
                var path = "";
                try { path = item.getMediaPath() || ""; } catch (ignore) {}
                if (/\.(insv|mp4|mov|m4v|avi|mkv|mts|m2ts|3gp|mxf)$/i.test(path)) {
                    try { removeJumpMarkers(item.getMarkers(), item.name); }
                    catch (error) { failures.push(item.name + " : " + error.toString()); }
                }
            }
        }
    }

    walk(project.rootItem);

    for (var s = 0; project.sequences && s < project.sequences.numSequences; s++) {
        var sequence = project.sequences[s];
        if (sequence && sequence.markers) {
            try { removeJumpMarkers(sequence.markers, "Sequence " + sequence.name); }
            catch (error) { failures.push("Sequence " + sequence.name + ": " + error.toString()); }
        }
    }

    var saved = project.save();
    var report = removed + " jump marker(s) deleted. Other markers were kept.";
    if (inPanel && failures.length) report += " Failures: " + failures.length + ".";
    if (!inPanel) {
        report += "\nProject saved: " + saved;
        if (failures.length) report += "\n\nFailures:\n" + failures.join("\n");
    }
    notify(report);
})();

