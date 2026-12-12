// Runs inside Premiere Pro (ExtendScript, ES3). Called by the Soundbox panel.
// cmd = { action: 'import' | 'playhead', bin: 'Soundbox', files: [{ path, duration }] }
function soundboxRun(cmd) {
  try {
    var proj = app.project;
    if (!proj) return 'error:No project is open in Premiere Pro.';
    var bin = sbFindBin(proj.rootItem, cmd.bin || 'Soundbox');
    var items = [], i;
    for (i = 0; i < cmd.files.length; i++) {
      var p = cmd.files[i].path, it = sbFindItem(bin, p);
      if (!it) { proj.importFiles([p], true, bin, false); it = sbFindItem(bin, p); }
      if (it) items.push({ item: it, file: cmd.files[i] });
    }
    if (!items.length) return 'error:Premiere Pro could not import the file. Is the format supported?';
    if (cmd.action !== 'playhead') return 'ok:Imported ' + items.length + (items.length > 1 ? ' sounds' : ' sound') + ' into the bin "' + bin.name + '".';
    var seq = proj.activeSequence;
    if (!seq) return 'error:Imported to the bin, but no sequence is open to place the sound in.';
    var t = seq.getPlayerPosition().seconds, placed = 0;
    for (i = 0; i < items.length; i++) {
      var dur = items[i].file.duration || sbDuration(items[i].item) || 1;
      var track = sbFreeTrack(seq, t, t + dur);
      if (!track) return 'error:' + (placed ? 'Placed ' + placed + ', but ' : '') + 'no audio track is free at the playhead. Add an audio track and try again.';
      track.overwriteClip(items[i].item, t);
      t += dur; placed++;
    }
    return 'ok:Placed ' + placed + (placed > 1 ? ' sounds' : ' sound') + ' at the playhead.';
  } catch (e) {
    return 'error:' + e.toString();
  }
}
function sbFindBin(root, name) {
  for (var i = 0; i < root.children.numItems; i++) {
    var c = root.children[i];
    if (c.type === ProjectItemType.BIN && c.name === name) return c;
  }
  return root.createBin(name);
}
function sbNorm(p) { return String(p).replace(/\\/g, '/').toLowerCase(); }
function sbFindItem(bin, p) {
  for (var i = 0; i < bin.children.numItems; i++) {
    var c = bin.children[i];
    try { if (c.type === ProjectItemType.CLIP && sbNorm(c.getMediaPath()) === sbNorm(p)) return c; } catch (e) {}
  }
  return null;
}
function sbDuration(it) {
  try { return it.getOutPoint().seconds - it.getInPoint().seconds; } catch (e) { return 0; }
}
// First unlocked audio track with nothing between a and b (seconds).
function sbFreeTrack(seq, a, b) {
  for (var i = 0; i < seq.audioTracks.numTracks; i++) {
    var tr = seq.audioTracks[i], clear = true;
    try { if (tr.isLocked()) continue; } catch (e) {}
    for (var k = 0; k < tr.clips.numItems; k++) {
      var c = tr.clips[k];
      if (c.start.seconds < b && c.end.seconds > a) { clear = false; break; }
    }
    if (clear) return tr;
  }
  return null;
}
