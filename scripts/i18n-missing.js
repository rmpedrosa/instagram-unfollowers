// Lists the translation keys a language does not have, so they fall back to English.
// Usage: node scripts/i18n-missing.js tr   (or es)
// Reads src/utils/i18n.ts as text: keys are the "    name: " lines inside each dictionary.
const fs = require("fs");
const path = require("path");

const lang = process.argv[2] || "tr";
const source = fs.readFileSync(path.join(__dirname, "..", "src", "utils", "i18n.ts"), "utf8");

// Body of a dictionary: from its opening line to the matching closing brace.
function block(startPattern) {
  const match = startPattern.exec(source);
  if (!match) {
    return null;
  }
  let depth = 1;
  let i = match.index + match[0].length;
  for (; i < source.length && depth > 0; i++) {
    const c = source[i];
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === '"' || c === "'" || c === "`") {
      for (i++; source[i] !== c; i++) {
        if (source[i] === "\\") i++;
      }
    }
  }
  return source.slice(match.index + match[0].length, i - 1);
}

const keysOf = body => new Set([...body.matchAll(/^\s+([A-Za-z0-9_]+):\s*["'`]/gm)].map(m => m[1]));

const english = keysOf(block(/^ {2}en:\s*\{/m));
const target = lang === "tr" ? block(/^const tr[^=]*=\s*\{/m) : block(new RegExp(`^ {2}${lang}:\\s*\\{`, "m"));
if (target === null) {
  console.error(`No dictionary for "${lang}" in src/utils/i18n.ts`);
  process.exit(1);
}
const present = keysOf(target);
const missing = [...english].filter(key => !present.has(key));
console.log(`${lang}: ${missing.length} of ${english.size} keys fall back to English`);
missing.forEach(key => console.log(key));
