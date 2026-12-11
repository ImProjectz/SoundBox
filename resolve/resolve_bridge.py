#!/usr/bin/env python3
"""
Bridge between Sound Browser and DaVinci Resolve's scripting API.

Reads one JSON request from stdin, prints one JSON line to stdout.
  {"action": "import" | "playhead", "files": [{"path": "...", "duration": 3.2}], "bin": "Sound Browser"}

Requirements (Resolve's own rule, not ours):
  * DaVinci Resolve Studio, running, with a project open
  * Preferences > System > General > "External scripting using" = Local
The free version of Resolve does not accept external scripts. Drag & drop works in both.
"""
import json
import os
import platform
import sys


def out(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def connect():
    system = platform.system()
    if system == "Darwin":
        api = "/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Scripting"
        lib = "/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Libraries/Fusion/fusionscript.so"
    elif system == "Windows":
        api = os.path.join(os.environ.get("PROGRAMDATA", r"C:\ProgramData"),
                           "Blackmagic Design", "DaVinci Resolve", "Support", "Developer", "Scripting")
        lib = r"C:\Program Files\Blackmagic Design\DaVinci Resolve\fusionscript.dll"
    else:
        api = "/opt/resolve/Developer/Scripting"
        lib = "/opt/resolve/libs/Fusion/fusionscript.so"
    api = os.environ.get("RESOLVE_SCRIPT_API", api)
    lib = os.environ.get("RESOLVE_SCRIPT_LIB", lib)
    os.environ["RESOLVE_SCRIPT_API"] = api
    os.environ["RESOLVE_SCRIPT_LIB"] = lib
    sys.path.append(os.path.join(api, "Modules"))
    try:
        import DaVinciResolveScript as dvr  # noqa
    except ImportError:
        raise RuntimeError("Could not find Resolve's scripting module. Is DaVinci Resolve installed in the default location?")
    resolve = dvr.scriptapp("Resolve")
    if resolve is None:
        raise RuntimeError("Could not connect to DaVinci Resolve. Make sure Resolve Studio is running and "
                           "Preferences > System > General > External scripting using is set to 'Local'. "
                           "(The free version doesn't allow this — use drag & drop instead.)")
    return resolve


def norm(p):
    return os.path.normcase(os.path.abspath(p))


def get_bin(mp, name):
    root = mp.GetRootFolder()
    for sub in root.GetSubFolderList() or []:
        if sub.GetName() == name:
            return sub
    return mp.AddSubFolder(root, name) or root


def import_files(mp, folder, paths):
    """Import paths into folder, reusing clips that are already there."""
    existing = {}
    for clip in folder.GetClipList() or []:
        fp = clip.GetClipProperty("File Path")
        if fp:
            existing[norm(fp)] = clip
    mp.SetCurrentFolder(folder)
    result, missing = [], [p for p in paths if norm(p) not in existing]
    if missing:
        for clip in mp.ImportMedia(missing) or []:
            fp = clip.GetClipProperty("File Path")
            if fp:
                existing[norm(fp)] = clip
    for p in paths:
        result.append(existing.get(norm(p)))
    return result


def tc_to_frames(tc, fps):
    drop = ";" in tc
    parts = [int(x) for x in tc.replace(";", ":").split(":")]
    while len(parts) < 4:
        parts.insert(0, 0)
    h, m, s, f = parts
    base = int(round(fps))
    frames = ((h * 3600) + (m * 60) + s) * base + f
    if drop and base in (30, 60):
        dropn = 2 if base == 30 else 4
        total_minutes = h * 60 + m
        frames -= dropn * (total_minutes - total_minutes // 10)
    return frames


def clip_frames(clip, seconds, fps):
    if seconds:
        return max(1, int(round(float(seconds) * fps)))
    fr = clip.GetClipProperty("Frames")
    try:
        if fr and int(fr) > 0:
            return int(fr)
    except (TypeError, ValueError):
        pass
    dur = clip.GetClipProperty("Duration")
    if dur:
        try:
            return max(1, tc_to_frames(dur, fps))
        except ValueError:
            pass
    return int(fps * 5)


def free_audio_track(tl, start, end):
    count = tl.GetTrackCount("audio") or 0
    for i in range(1, count + 1):
        clear = True
        for item in tl.GetItemListInTrack("audio", i) or []:
            if item.GetStart() < end and item.GetEnd() > start:
                clear = False
                break
        if clear and not (tl.GetIsTrackLocked("audio", i) if hasattr(tl, "GetIsTrackLocked") else False):
            return i
    ok = False
    try:
        ok = tl.AddTrack("audio", "stereo")
    except TypeError:
        ok = tl.AddTrack("audio")
    if not ok:
        ok = tl.AddTrack("audio")
    return (tl.GetTrackCount("audio") or 1)


def main():
    req = json.loads(sys.stdin.read() or "{}")
    files = [f for f in req.get("files", []) if f.get("path") and os.path.exists(f["path"])]
    if not files:
        return out({"ok": False, "error": "No files to send (are they downloaded?)."})

    resolve = connect()
    project = resolve.GetProjectManager().GetCurrentProject()
    if not project:
        return out({"ok": False, "error": "No project is open in Resolve."})
    mp = project.GetMediaPool()
    folder = get_bin(mp, req.get("bin") or "Sound Browser")
    clips = import_files(mp, folder, [f["path"] for f in files])
    imported = sum(1 for c in clips if c)
    if not imported:
        return out({"ok": False, "error": "Resolve refused to import the file(s). Is the format supported?"})

    if req.get("action") != "playhead":
        return out({"ok": True, "message": f"Imported {imported} clip(s) into bin '{folder.GetName()}'."})

    tl = project.GetCurrentTimeline()
    if not tl:
        return out({"ok": False, "error": "Imported to the media pool, but no timeline is open to place the clip on."})
    fps = float(str(tl.GetSetting("timelineFrameRate")).split()[0] or 24)
    record = tc_to_frames(tl.GetCurrentTimecode(), fps)

    placed = 0
    for f, clip in zip(files, clips):
        if not clip:
            continue
        n = clip_frames(clip, f.get("duration"), fps)
        track = free_audio_track(tl, record, record + n)
        info = {"mediaPoolItem": clip, "startFrame": 0, "endFrame": n - 1,
                "trackIndex": track, "recordFrame": record, "mediaType": 2}
        if mp.AppendToTimeline([info]):
            placed += 1
            record += n  # multiple files are laid end to end
    if not placed:
        return out({"ok": False, "error": "Imported to the media pool, but Resolve wouldn't place it on the timeline."})
    return out({"ok": True, "message": f"Placed {placed} clip(s) at the playhead."})


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # always answer with JSON
        out({"ok": False, "error": str(e)})
