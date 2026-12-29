// Runs inside Premiere Pro (ExtendScript, ES3). Called by the Soundbox panel.
// cmd = { action: 'import' | 'playhead', bin: 'Soundbox', files: [{ path, duration, kind, hasAudio }], blend }
// kind 'video' or 'image': goes on a video track above the footage, without its sound; blend 'screen'
// also sets its blend mode to Screen (overlays on black), 'overlay' to Overlay (film grain on grey).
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
    var visual = cmd.files[0].kind === 'video' || cmd.files[0].kind === 'image', noun = visual ? ' clip' : ' sound';
    if (cmd.action !== 'playhead') return 'ok:Imported ' + items.length + noun + (items.length > 1 ? 's' : '') + ' into the bin "' + bin.name + '".';
    var seq = proj.activeSequence;
    if (!seq) return 'error:Imported to the bin, but no sequence is open to place the' + noun + ' in.';
    if (visual) return sbPlaceVisuals(seq, bin, items, cmd.blend);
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
// Overlays, clips and pictures: on the first unlocked video track above everything at the playhead.
function sbPlaceVisuals(seq, bin, items, blend) {
  var t = seq.getPlayerPosition().seconds, placed = 0, first = 0, blended = 0;
  var mode = blend === 'screen' ? ['Screen', 22, 'black'] : blend === 'overlay' ? ['Overlay', 19, 'grey'] : null;
  for (var i = 0; i < items.length; i++) {
    var f = items[i].file, still = f.kind === 'image', it = items[i].item;
    var dur = still ? 5 : f.duration || sbDuration(it) || 5;
    var n = sbTrackAbove(seq, t, t + dur);
    if (n < 0) return 'error:' + (placed ? 'Placed ' + placed + ', but ' : 'Imported to the bin, but ') + 'there is no free video track above your footage. Add one (right-click a track header → Add Track) and try again.';
    // Premiere puts a clip's sound on the timeline too, over whatever is there: use a picture-only copy.
    if (!still && f.hasAudio !== false) {
      it = sbPictureOnly(bin, it, dur);
      if (!it) return 'error:Imported to the bin, but Premiere Pro could not leave out its sound. Drag it onto the timeline instead.';
    }
    seq.videoTracks[n].overwriteClip(it, t);
    if (mode && sbBlend(sbClipAt(seq.videoTracks[n], t), mode[1])) blended++;
    if (!placed) first = n + 1;
    t += dur; placed++;
  }
  var note = !mode ? '' : blended === placed ? ', blended with ' + mode[0] : '. Set its blend mode to ' + mode[0] + ' (Effect Controls → Opacity) to hide the ' + mode[2];
  return 'ok:Placed ' + (placed > 1 ? placed + ' clips' : 'the clip') + ' at the playhead on V' + first + note + '.';
}
function sbTrackAbove(seq, a, b) { // index, or -1
  var top = -1, i, k;
  for (i = 0; i < seq.videoTracks.numTracks; i++) {
    var clips = seq.videoTracks[i].clips;
    for (k = 0; k < clips.numItems; k++) if (clips[k].start.seconds < b - 0.001 && clips[k].end.seconds > a + 0.001) { top = i; break; }
  }
  for (i = top + 1; i < seq.videoTracks.numTracks; i++) {
    var isLocked = false; try { isLocked = seq.videoTracks[i].isLocked(); } catch (e) {}
    if (!isLocked) return i;
  }
  return -1;
}
function sbPictureOnly(bin, item, dur) { // reuses the copy from last time
  var name = item.name + ' (picture only)';
  for (var i = 0; i < bin.children.numItems; i++) if (bin.children[i].name === name) return bin.children[i];
  var a = new Time(), b = new Time(); a.seconds = 0; b.seconds = dur;
  var sub = item.createSubClip(name, a, b, 0, 1, 0); // no hard edges, picture yes, sound no
  if (sub && sub.name) return sub;
  for (i = 0; i < bin.children.numItems; i++) if (bin.children[i].name === name) return bin.children[i];
  return null;
}
function sbClipAt(track, t) {
  for (var i = 0; i < track.clips.numItems; i++) if (Math.abs(track.clips[i].start.seconds - t) < 0.05) return track.clips[i];
  return null;
}
// Premiere numbers its blend modes (Normal 18, Overlay 19, Screen 22) without documenting it. Only touched when a
// fresh clip really says 18, and read back afterwards; otherwise the message says what to set.
function sbBlend(clip, number) {
  try {
    for (var c = 0; c < clip.components.numItems; c++) {
      var comp = clip.components[c];
      if (comp.matchName !== 'AE.ADBE Opacity' && comp.displayName !== 'Opacity') continue;
      for (var p = 0; p < comp.properties.numItems; p++) {
        var prop = comp.properties[p];
        if (prop.getValue() !== 18) continue;
        prop.setValue(number, true);
        return prop.getValue() === number;
      }
    }
  } catch (e) {}
  return false;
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
