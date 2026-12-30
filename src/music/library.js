const fs = require("fs");
const path = require("path");

/**
 * Returns sorted local audio files with a stable 1-based number.
 */
function listTracks(dir, extensions) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }

  const allowed = new Set(extensions.map((ext) => ext.toLowerCase()));
  return entries
    .filter((entry) => entry.isFile())
    .filter((entry) => allowed.has(path.extname(entry.name).toLowerCase()))
    .map((entry) => ({
      filename: entry.name,
      title: path.basename(entry.name, path.extname(entry.name)),
      path: path.join(dir, entry.name),
    }))
    .sort((a, b) => a.title.localeCompare(b.title, "fa", { numeric: true }))
    .map((track, index) => ({ ...track, number: index + 1 }));
}

/**
 * Finds local tracks whose title or file name contains the query.
 */
function searchTracks(tracks, query) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return [];
  return tracks.filter(
    (track) =>
      track.title.toLowerCase().includes(needle) || track.filename.toLowerCase().includes(needle)
  );
}

module.exports = { listTracks, searchTracks };
