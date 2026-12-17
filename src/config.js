const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

const PATHS = {
  config: path.join(ROOT, "config.json"),
  mepJobs: path.join(ROOT, "data", "mep.json"),
};

/** Reads config.json: portal URL, the jobs Mariana asked for, and related keywords. */
function loadConfig() {
  return JSON.parse(fs.readFileSync(PATHS.config, "utf8"));
}

module.exports = { PATHS, loadConfig };
