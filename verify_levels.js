const fs = require("fs");
const path = require("path");
const code = fs.readFileSync(path.join(__dirname, "game.js"), "utf8");
const m = code.match(/const LEVELS = (\[[\s\S]*?\]);/);
if (!m) process.exit(1);
const levels = eval(m[1]);
if (levels.length !== 5) process.exit(1);
levels.forEach((l, i) => {
  console.log(`Level ${i + 1} (${l.name}): rigs=${l.rigs.length} storms=${l.storms} quota=${l.quota}`);
  if (l.storms > 5) process.exit(1);
});
