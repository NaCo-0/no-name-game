# apply_hall_and_sizes_patch.py
# 1) The "upgrade the Main Hall first" texts use each nation's OWN hall name (Shogun's Tenshu, Apadana Palace ...)
# 2) Castles a bit bigger on the map, bandit camps smaller.
# Run from the project root (where game.html is):   python apply_hall_and_sizes_patch.py
# It changes game.html, runtime/CastleLayer.js, runtime/CampLayer.js (backups: *.bak). Safe to run twice.
import io, re, shutil, sys

CASTLE_WIDTH = 150   # was 170  -> change this number if you want castles bigger / smaller
CAMP_WIDTH = 85      # was 140 (camps are now about half a tree tall; 100 was still too big next to the trees)

def read(p): return io.open(p, encoding="utf-8").read()
def write(p, s): io.open(p, "w", encoding="utf-8").write(s)

edits = {
 "game.html": [
  ("hall helper",
   "// ---------- Detail Sheet ----------\n",
   "// every nation has its own name for the Main Hall (Shogun's Tenshu, Apadana Palace, ...)\n"
   "const hallNameOf = (theme) => (theme && theme.labels && theme.labels.main_hall && theme.labels.main_hall.name) || \"Main Hall\";\n\n"
   "// ---------- Detail Sheet ----------\n"),
  ("detail sheet text",
   "next.blocked === \"hall_level\" ? \"Upgrade the Main Hall to Level \" + (building.level + 1) + \" first\"",
   "next.blocked === \"hall_level\" ? \"Upgrade the \" + hallNameOf(theme) + \" to Level \" + (building.level + 1) + \" first\""),
  ("server error toast",
   "    else if (err.status === 409 && err.data && err.data.code === \"stale\") { stoppedRef.current = true; setConflict(true); }\n    else showToast(err.message || \"Something went wrong\");\n  }, [onAuthLost, showToast]);",
   "    else if (err.status === 409 && err.data && err.data.code === \"stale\") { stoppedRef.current = true; setConflict(true); }\n"
   "    else if (err.status === 409 && err.data && err.data.code === \"hall_level\") showToast(\"Upgrade the \" + hallNameOf(theme) + \" first (a building can not be higher than it)\");\n"
   "    else showToast(err.message || \"Something went wrong\");\n  }, [onAuthLost, showToast, theme]);"),
 ],
}

# sizes: replace whatever number is there now
SIZES = {
 "runtime/CastleLayer.js": (r"export const CASTLE_DISPLAY_WIDTH = \d+;", "export const CASTLE_DISPLAY_WIDTH = %d;" % CASTLE_WIDTH, "castle size"),
 "runtime/CampLayer.js":   (r"export const CAMP_DISPLAY_WIDTH = \d+;",   "export const CAMP_DISPLAY_WIDTH = %d;" % CAMP_WIDTH, "camp size"),
}

new_text, problems, changed = {}, [], []
for path, (pat, new, name) in SIZES.items():
    s = read(path)
    if len(re.findall(pat, s)) != 1:
        problems.append("%s: could not find the size line for '%s'" % (path, name)); continue
    if new not in s:
        s = re.sub(pat, new, s); changed.append(name)
    new_text[path] = s
for path, lst in edits.items():
    s = new_text.get(path) or read(path)
    for name, old, new in lst:
        if new in s:
            continue                                   # already applied
        if s.count(old) != 1:
            problems.append("%s: could not find the place for '%s' (found %d times)" % (path, name, s.count(old)))
            continue
        s = s.replace(old, new); changed.append(name)
    new_text[path] = s

if problems:
    print("NOTHING was changed. Problems:")
    for p in problems: print("  -", p)
    print("Send me your current game.html / CastleLayer.js / CampLayer.js and I will patch them directly.")
    sys.exit(1)

for path, s in new_text.items():
    if s != read(path):
        shutil.copyfile(path, path + ".bak"); write(path, s)
print("Done. Applied:", ", ".join(changed) if changed else "(everything was already applied)")
