"use strict";

const ppro = require("premierepro");
const { entrypoints } = require("uxp");
const fs = require("fs");

entrypoints.setup({
  panels: {
    surfrPanel: {
      create() {
        document.getElementById("setup").addEventListener("click", run(firstSetup));
        document.getElementById("sync").addEventListener("click", run(syncMarkers));
        document.getElementById("delete").addEventListener("click", run(deleteMarkers));
      }
    }
  }
});

function setStatus(message) {
  document.getElementById("status").textContent = String(message);
}

function run(action) {
  return async function () {
    const buttons = Array.from(document.querySelectorAll("button"));
    buttons.forEach(button => { button.disabled = true; });
    setStatus("Working…");
    try { setStatus(await action()); }
    catch (error) { setStatus("Error: " + (error && error.message ? error.message : String(error))); }
    finally { buttons.forEach(button => { button.disabled = false; }); }
  };
}

async function activeProject() {
  const project = await ppro.Project.getActiveProject();
  if (!project || !project.path) throw new Error("Open and save a Premiere Pro project first.");
  return project;
}

function projectRootPath(project) {
  let projectPath = String(project.path || "").replace(/\\/g, "/");
  projectPath = projectPath.replace(/^file:\/*/i, "");
  try { projectPath = decodeURI(projectPath); } catch (_) {}
  // Premiere may expose a Windows drive path with UXP's `?/` prefix (for
  // example `?/A:/...`). Keep the drive portion and discard that URI residue.
  const driveIndex = projectPath.search(/[A-Za-z]:\//);
  if (driveIndex >= 0) projectPath = projectPath.slice(driveIndex);
  const parts = projectPath.split("/").filter(Boolean);
  if (parts.length < 3 || !/^[A-Za-z]:$/.test(parts[0])) {
    throw new Error("Could not normalize Premiere project path: " + String(project.path));
  }
  return parts.slice(0, -2).join("/");
}

function joinPath(folder, name) {
  return folder.replace(/[\\/]+$/, "") + "/" + name.replace(/^[\\/]+/, "");
}

async function parseSessionPath(path) {
  const data = JSON.parse(await fs.readFile(path, { encoding: "utf-8" }));
  if (!data || !Array.isArray(data.jumps)) throw new Error("This JSON has no jumps array.");
  return data;
}

async function adjacentSessionJson(project) {
  const sessionPath = joinPath(projectRootPath(project), "04 - Illustrations/session_details.json");
  try { return await parseSessionPath(sessionPath); }
  catch (error) { throw new Error("Cannot read " + sessionPath + ": " + (error && error.message ? error.message : String(error))); }
}

function validJumps(data) {
  return data.jumps.map(jump => ({
    number: String(jump.nr),
    epoch: Number(jump.gpsstartepoch || jump.gpsStartEpoch || 0),
    details: jump
  })).filter(jump => /^\d+$/.test(jump.number) && jump.epoch > 0);
}

function filenameEpoch(path) {
  const name = String(path).split(/[\\/]/).pop();
  const match = name.match(/(?:VID[_-]?)?(\d{4})(\d{2})(\d{2})[_-]?(\d{2})(\d{2})(\d{2})/i);
  if (!match) return null;
  return new Date(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +match[6]).getTime();
}

async function metadataEpoch(item) {
  try {
    const xml = await ppro.Metadata.getXMPMetadata(item);
    const match = String(xml).match(/<(?:xmp:CreateDate|xmpDM:shotDate|exif:DateTimeOriginal|photoshop:DateCreated)[^>]*>([^<]+)<\//i);
    if (!match) return null;
    const parsed = Date.parse(match[1]);
    return Number.isFinite(parsed) ? parsed : null;
  } catch (_) { return null; }
}

function markerComments(jump, source, offset) {
  const d = jump.details;
  let text = "Surfr — " + (d.timestring || "") + "\n";
  if (d.height !== undefined) text += "Height: " + Number(d.height).toFixed(1) + " m\n";
  if (d.airtime !== undefined) text += "Airtime: " + Number(d.airtime).toFixed(2) + " s\n";
  if (d.distance !== undefined && d.distance !== null) text += "Distance: " + Number(d.distance).toFixed(2) + " m\n";
  text += "Applied camera offset: " + (offset > 0 ? "+" : "") + offset.toFixed(2) + " s\n";
  text += "Calculation method: " + source + ".";
  return text;
}

async function collectClips(folder) {
  const result = [];
  const items = await folder.getItems();
  for (const item of items) {
    try {
      const nested = await ppro.FolderItem.cast(item).getItems();
      if (nested) { result.push(...await collectClips(ppro.FolderItem.cast(item))); continue; }
    } catch (_) {}
    try {
      const clip = ppro.ClipProjectItem.cast(item);
      const path = await clip.getMediaFilePath();
      if (path && /\.(insv|mp4|mov|m4v|avi|mkv|mts|m2ts|3gp|mxf)$/i.test(path)) result.push({ item, clip, path });
    } catch (_) {}
  }
  return result;
}

function parseTimecodeDuration(timecode, frameRate) {
  const match = String(timecode || "").trim().match(/^(\d{1,3}):(\d{2}):(\d{2})[:;](\d{1,3})$/);
  if (!match) return 0;
  const fps = Number(frameRate) > 0 ? Number(frameRate) : 30;
  const frames = Number(match[4]);
  if (frames >= Math.ceil(fps)) return 0;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + frames / fps;
}

async function clipDuration(clip, projectItem) {
  try {
    const out = await clip.getOutPoint(ppro.Constants.MediaType.VIDEO);
    if (out && out.seconds > 0) return out.seconds;
  } catch (_) {}
  // Premiere 25.6 does not expose Media.getDuration(); try it when available,
  // then fall back to Premiere's intrinsic project-item metadata.
  try {
    const media = await clip.getMedia();
    if (media && typeof media.getDuration === "function") {
      const duration = await media.getDuration();
      if (duration && duration.seconds > 0) return duration.seconds;
    }
    if (media && media.duration) {
      const duration = await media.duration;
      if (duration && duration.seconds > 0) return duration.seconds;
    }
  } catch (_) {}
  try {
    const metadata = await ppro.Metadata.getProjectMetadata(projectItem);
    const match = String(metadata).match(/Column\.Intrinsic\.(?:Media|Video)?Duration[^>]*>([^<]+)</i);
    if (match) {
      let frameRate = 30;
      try {
        const footage = await clip.getFootageInterpretation();
        const detectedRate = await footage.getFrameRate();
        if (Number(detectedRate) > 0) frameRate = Number(detectedRate);
      } catch (_) {}
      const duration = parseTimecodeDuration(match[1], frameRate);
      if (duration > 0) return duration;
    }
  } catch (_) {}
  try {
    const rawColumns = await ppro.Metadata.getProjectColumnsMetadata(projectItem);
    const columns = JSON.parse(rawColumns);
    const durationColumn = columns.find(column => /(?:Media|Video)?Duration/i.test(String(column.ColumnID || "")));
    if (durationColumn) {
      let frameRate = 30;
      try {
        const footage = await clip.getFootageInterpretation();
        const detectedRate = await footage.getFrameRate();
        if (Number(detectedRate) > 0) frameRate = Number(detectedRate);
      } catch (_) {}
      const duration = parseTimecodeDuration(durationColumn.ColumnValue, frameRate);
      if (duration > 0) return duration;
    }
  } catch (_) {}
  return 0;
}

function actionsTransaction(project, undoName, buildActions) {
  project.lockedAccess(() => {
    const actions = buildActions();
    if (!actions.length) return;
    project.executeTransaction(compound => {
      actions.forEach(action => compound.addAction(action));
    }, undoName);
  });
}

async function syncMarkers() {
  const project = await activeProject();
  const data = await adjacentSessionJson(project);
  return syncWithData(project, data);
}

async function syncWithData(project, data) {
  const jumps = validJumps(data);
  if (!jumps.length) throw new Error("No jumps with GPS timestamps were found.");
  const root = await project.getRootItem();
  const clips = await collectClips(root);
  const work = [];
  const noDate = [], noDuration = [];

  for (const entry of clips) {
    const markers = await ppro.Markers.getMarkers(entry.clip);
    const existing = await markers.getMarkers();
    let epoch = filenameEpoch(entry.path);
    let method = "filename timestamp";
    if (epoch === null) { epoch = await metadataEpoch(entry.item); method = "XMP metadata"; }
    if (epoch === null) { noDate.push(entry.item.name); continue; }
    const duration = await clipDuration(entry.clip, entry.item);
    if (!(duration > 0)) { noDuration.push(entry.item.name); continue; }
    work.push({ ...entry, markers, existing, epoch, method, duration });
  }

  const offset = Number(String(document.getElementById("offset").value || "0").replace(",", "."));
  if (!Number.isFinite(offset)) throw new Error("Enter a valid camera offset in seconds.");

  let added = 0, updated = 0, removed = 0;
  const operations = [];
  for (const entry of work) {
    const desired = new Map();
    for (const jump of jumps) {
      const seconds = (jump.epoch - entry.epoch) / 1000 + offset;
      if (seconds >= 0 && seconds < entry.duration) desired.set("Jump " + jump.number, { seconds, comments: markerComments(jump, entry.method, offset) });
    }
    const old = entry.existing.filter(marker => /^Jump\s+\d+$/i.test(marker.getName()));
    const oldByName = new Map();
    old.forEach(marker => {
      const name = marker.getName();
      if (!oldByName.has(name)) oldByName.set(name, []);
      oldByName.get(name).push(marker);
    });
    for (const [name, target] of desired) {
      const group = oldByName.get(name) || [];
      if (group.length) {
        const duplicates = group.slice(1);
        const marker = group[0];
        const oldTime = marker.getStart().seconds;
        if (Math.abs(oldTime - target.seconds) > 0.005) operations.push(() => entry.markers.createMoveMarkerAction(marker, ppro.TickTime.createWithSeconds(target.seconds)));
        operations.push(() => marker.createSetCommentsAction(target.comments));
        operations.push(() => marker.createSetNameAction(name));
        updated++;
        duplicates.forEach(duplicate => { operations.push(() => entry.markers.createRemoveMarkerAction(duplicate)); removed++; });
      } else {
        operations.push(() => entry.markers.createAddMarkerAction(name, "Comment", ppro.TickTime.createWithSeconds(target.seconds), ppro.TickTime.createWithSeconds(0), target.comments));
        added++;
      }
    }
    for (const [name, markersForName] of oldByName) {
      if (!desired.has(name)) markersForName.forEach(marker => { operations.push(() => entry.markers.createRemoveMarkerAction(marker)); removed++; });
    }
  }
  actionsTransaction(project, "Synchronize Surfr jump markers", () => operations.map(create => create()));
  let summary = `Sync complete: ${added} added, ${updated} updated, ${removed} removed.`;
  if (noDate.length) summary += ` ${noDate.length} clip(s) lacked a usable date: ${noDate.slice(0, 3).join(", ")}.`;
  if (noDuration.length) summary += ` ${noDuration.length} clip(s) lacked a usable duration: ${noDuration.slice(0, 3).join(", ")}.`;
  return summary;
}

async function deleteMarkers() {
  const project = await activeProject();
  const clips = await collectClips(await project.getRootItem());
  const operations = [];
  let count = 0;
  for (const entry of clips) {
    const markers = await ppro.Markers.getMarkers(entry.clip);
    const existing = await markers.getMarkers();
    for (const marker of existing) {
      if (/^Jump\s+\d+$/i.test(marker.getName())) { operations.push(() => markers.createRemoveMarkerAction(marker)); count++; }
    }
  }
  actionsTransaction(project, "Delete Surfr jump markers", () => operations.map(create => create()));
  return `${count} jump marker(s) deleted.`;
}

async function firstSetup() {
  const project = await activeProject();
  const projectRoot = projectRootPath(project);
  const rushesPath = joinPath(projectRoot, "02 - Rushes");
  let entries;
  try { entries = await getFilesRecursively(rushesPath); }
  catch (error) { throw new Error("Cannot read rushes folder " + rushesPath + ": " + (error && error.message ? error.message : String(error))); }
  const files = entries.filter(entry => !/\.lrv$/i.test(entry.name));
  const videoFiles = files.filter(entry => /\.(insv|mp4|mov|m4v|avi|mkv|mts|m2ts|3gp|mxf)$/i.test(entry.name));
  const audioFiles = files.filter(entry => /\.(wav|mp3|aif|aiff|m4a)$/i.test(entry.name));
  const imageFiles = files.filter(entry => /\.(jpg|jpeg|png|heic)$/i.test(entry.name));
  const root = await project.getRootItem();
  let children = await root.getItems();
  const binNames = ["AUDIO", "EXPORT", "ILLUSTRATIONS", "PROJET", "RUSHES"];
  const bins = new Map();
  for (const item of children) {
    if (!binNames.includes(item.name.toUpperCase())) continue;
    try { const candidate = ppro.FolderItem.cast(item); await candidate.getItems(); bins.set(item.name.toUpperCase(), candidate); } catch (_) {}
  }
  const missing = binNames.filter(name => !bins.has(name));
  if (missing.length) {
    actionsTransaction(project, "Create Surfr project bins", () => missing.map(name => root.createBinAction(name, false)));
    children = await root.getItems();
    bins.clear();
    for (const item of children) {
      if (!binNames.includes(item.name.toUpperCase())) continue;
      try { const candidate = ppro.FolderItem.cast(item); await candidate.getItems(); bins.set(item.name.toUpperCase(), candidate); } catch (_) {}
    }
  }
  const existingPaths = await collectAllMediaPaths(root);
  const importGroup = async (group, binName) => {
    const paths = group.map(entry => entry.path)
      .filter(path => !existingPaths.has(normalizeMediaPath(path)));
    if (!paths.length) return 0;
    await project.importFiles(paths, true, bins.get(binName), false);
    return paths.length;
  };
  const importedVideo = await importGroup(videoFiles, "RUSHES");
  const importedAudio = await importGroup(audioFiles, "AUDIO");
  const importedImage = await importGroup(imageFiles, "ILLUSTRATIONS");
  const sequences = await project.getSequences();
  if (!sequences.some(sequence => sequence.name === "Rough Cut - Selection 1")) {
    const rushes = await bins.get("RUSHES").getItems();
    const firstClip = rushes.find(item => {
      try { ppro.ClipProjectItem.cast(item); return true; } catch (_) { return false; }
    });
    if (firstClip) await project.createSequenceFromMedia("Rough Cut - Selection 1", [ppro.ClipProjectItem.cast(firstClip)], bins.get("PROJET"));
  }
  let json = null;
  let sessionIssue = "";
  try { json = await adjacentSessionJson(project); }
  catch (error) { sessionIssue = " Session sync skipped: " + (error && error.message ? error.message : String(error)); }
  let markerSummary = "Session sync skipped.";
  if (json && validJumps(json).length) {
    markerSummary = await syncWithData(project, json);
  }
  return `Setup complete: ${importedVideo} video(s), ${importedAudio} audio file(s), ${importedImage} image(s) imported. ${markerSummary}${sessionIssue}`;
}

async function collectAllMediaPaths(folder) {
  const paths = new Set();
  for (const item of await folder.getItems()) {
    try {
      const nested = ppro.FolderItem.cast(item);
      await nested.getItems();
      const childPaths = await collectAllMediaPaths(nested);
      childPaths.forEach(path => paths.add(path));
      continue;
    } catch (_) {}
    try {
      const path = await ppro.ClipProjectItem.cast(item).getMediaFilePath();
      if (path) paths.add(normalizeMediaPath(path));
    } catch (_) {}
  }
  return paths;
}

async function getFilesRecursively(folder) {
  const result = [];
  for (const name of await fs.readdir(folder)) {
    const childPath = joinPath(folder, name);
    const stat = await fs.lstat(childPath);
    if (stat.isDirectory()) result.push(...await getFilesRecursively(childPath));
    else if (stat.isFile()) result.push({ path: childPath, name });
  }
  return result;
}

function normalizeMediaPath(path) {
  return String(path || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

