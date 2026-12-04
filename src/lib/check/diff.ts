/**
 * Unified diff parsing: `git diff`, `git format-patch` and GitHub's `.diff` media type.
 *
 * The index describes the base branch, so every change is also placed on the old side:
 * a removed line at its own old line number, an added line at the old line it was inserted before.
 */

export type FileStatus = "added" | "modified" | "deleted" | "renamed";

export interface Change {
  kind: "add" | "del";
  /** line in the new file for additions, in the old file for deletions */
  line: number;
  /** position on the old side: where this change lands in the base file */
  at: number;
  text: string;
}

export interface Hunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  /** text after the second @@, usually the enclosing function */
  context: string;
  changes: Change[];
}

export interface DiffFile {
  path: string;
  oldPath: string | null;
  status: FileStatus;
  binary: boolean;
  added: number;
  removed: number;
  hunks: Hunk[];
}

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;

/** Strips quoting and the a/ b/ prefixes git adds. */
function cleanPath(raw: string): string | null {
  let p = raw.trim();
  const tab = p.indexOf("\t");
  if (tab >= 0) p = p.slice(0, tab);
  if (p.startsWith('"') && p.endsWith('"')) p = p.slice(1, -1).replace(/\\(.)/g, "$1");
  if (p === "/dev/null") return null;
  if (/^[ab]\//.test(p)) p = p.slice(2);
  return p.replace(/\\/g, "/");
}

export function parseDiff(text: string): DiffFile[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const files: DiffFile[] = [];
  let file: DiffFile | null = null;
  let hunk: Hunk | null = null;
  let oldNo = 0;
  let newNo = 0;
  let oldLeft = 0;
  let newLeft = 0;

  const start = (path = "", oldPath: string | null = null): DiffFile => {
    hunk = null;
    file = { path, oldPath, status: "modified", binary: false, added: 0, removed: 0, hunks: [] };
    files.push(file);
    return file;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // inside a hunk, count lines exactly: a removed line may itself start with "--"
    if (hunk && file && (oldLeft > 0 || newLeft > 0)) {
      const f: DiffFile = file;
      const h: Hunk = hunk;
      const c = line[0];
      if (c === "+") {
        h.changes.push({ kind: "add", line: newNo, at: oldNo, text: line.slice(1) });
        f.added++;
        newNo++;
        newLeft--;
        continue;
      }
      if (c === "-") {
        h.changes.push({ kind: "del", line: oldNo, at: oldNo, text: line.slice(1) });
        f.removed++;
        oldNo++;
        oldLeft--;
        continue;
      }
      if (c === " " || line === "") {
        oldNo++;
        newNo++;
        oldLeft--;
        newLeft--;
        continue;
      }
      if (c === "\\") continue; // "\ No newline at end of file"
      // malformed counts: fall through and treat as a header
      oldLeft = newLeft = 0;
    }
    if (line.startsWith("\\")) continue;

    if (line.startsWith("diff --git ")) {
      const m = /^diff --git (?:"?a\/(.+?)"? "?b\/(.+?)"?|(\S+) (\S+))$/.exec(line);
      const a = m ? cleanPath(m[1] ?? m[3]) : null;
      const b = m ? cleanPath(m[2] ?? m[4]) : null;
      start(b ?? a ?? "", a);
      continue;
    }

    if (line.startsWith("--- ") && lines[i + 1]?.startsWith("+++ ")) {
      const a = cleanPath(line.slice(4));
      const b = cleanPath(lines[i + 1].slice(4));
      let f: DiffFile = file ?? start();
      // a plain diff without "diff --git" headers, or the second file of one
      if (f.hunks.length > 0) f = start();
      f.oldPath = a;
      f.path = b ?? a ?? f.path;
      if (a === null) f.status = "added";
      else if (b === null) f.status = "deleted";
      else if (a !== b && f.status === "modified") f.status = "renamed";
      i++;
      continue;
    }

    if (!file) continue;
    const f: DiffFile = file;

    if (line.startsWith("new file mode")) f.status = "added";
    else if (line.startsWith("deleted file mode")) f.status = "deleted";
    else if (line.startsWith("rename from ")) {
      f.oldPath = line.slice(12).trim();
      f.status = "renamed";
    } else if (line.startsWith("rename to ")) f.path = line.slice(10).trim();
    else if (line.startsWith("Binary files ") || line === "GIT binary patch") f.binary = true;
    else {
      const m = HUNK.exec(line);
      if (!m) continue;
      hunk = {
        oldStart: Number(m[1]),
        oldLines: m[2] === undefined ? 1 : Number(m[2]),
        newStart: Number(m[3]),
        newLines: m[4] === undefined ? 1 : Number(m[4]),
        context: m[5].trim(),
        changes: [],
      };
      f.hunks.push(hunk);
      oldNo = hunk.oldStart;
      newNo = hunk.newStart;
      oldLeft = hunk.oldLines;
      newLeft = hunk.newLines;
    }
  }
  return files.filter((f) => f.path);
}

/** Lines on the base side that a change lands on, de-duplicated and sorted. */
export function oldSideLines(file: DiffFile): number[] {
  const set = new Set<number>();
  for (const h of file.hunks) for (const c of h.changes) set.add(Math.max(1, c.at));
  return [...set].sort((a, b) => a - b);
}
