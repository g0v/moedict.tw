// Run with a checkout of jdecked/twemoji at the revision in README.md.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [checkout] = process.argv.slice(2);
if (!checkout) throw new Error("Usage: node scripts/import-emoji-flags.mjs <twemoji-checkout>");

const source = join(checkout, "assets", "svg");
const regional = "1f1(?:e[6-9a-f]|f[0-9a-f])";
const filePattern = new RegExp(`^(${regional})-(${regional})\\.svg$`);
const flags = Object.fromEntries(
  readdirSync(source)
    .sort()
    .flatMap((file) => {
      const match = file.match(filePattern);
      if (!match) return [];
      const flag = String.fromCodePoint(parseInt(match[1], 16), parseInt(match[2], 16));
      return [[flag, readFileSync(join(source, file)).toString("base64")]];
    }),
);
if (Object.keys(flags).length !== 259) throw new Error("Unexpected Twemoji flag inventory");

writeFileSync(
  new URL("../src/generated/emoji-flags.json", import.meta.url),
  `${JSON.stringify(flags, null, 2)}\n`,
);
writeFileSync(
  new URL("../public/Twemoji-CC-BY-4.0.txt", import.meta.url),
  readFileSync(join(checkout, "LICENSE-GRAPHICS"), "utf8").replace(/[ \t]+$/gm, ""),
);
