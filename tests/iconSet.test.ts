import { test } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "child_process";
import fs from "fs";

const G = "node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps";
const ion = JSON.parse(fs.readFileSync(`${G}/Ionicons.json`, "utf8"));
const feather = JSON.parse(fs.readFileSync(`${G}/Feather.json`, "utf8"));

test("every Feather icon the map points to exists", async () => {
  const { FEATHER_FOR } = await import("../app/components/iconMap");
  for (const [k, v] of Object.entries(FEATHER_FOR)) assert.ok(feather[v] !== undefined, `${k} → ${v}`);
});

test("every Ionicons name used in the app draws as a thin Feather icon (or is filled on purpose)", async () => {
  const { featherNameFor } = await import("../app/components/iconMap");
  const { GLYPHS } = await import("../app/components/appGlyphs");
  const { CUSTOM_FOR } = await import("../app/components/appGlyphs");
  const files = execSync("grep -rl Ionicons app --include=*.tsx --include=*.ts").toString().trim().split("\n");
  const notIcons = new Set(["text", "push", "star", "logo-google", "radio", "menu"]); // "radio" and "menu" are accessibilityRoles
  const missing = new Set<string>();
  for (const f of files) {
    if (/Icon\.tsx$|iconMap\.ts$|AppIcons\.tsx$/.test(f)) continue;
    const src = fs.readFileSync(f, "utf8");
    for (const m of src.matchAll(/['"]([a-z][a-z0-9-]*)['"]/g)) {
      const n = m[1];
      if (ion[n] !== undefined && !notIcons.has(n) && !featherNameFor(n) && !CUSTOM_FOR[n] && !GLYPHS[n]) missing.add(n);
    }
  }
  // Remaining unmapped names fall back to Ionicons; keep that list short and deliberate
  assert.deepEqual([...missing], []);
});

test("no screen imports Ionicons straight from the icon font", () => {
  const files = execSync("grep -rl Ionicons app --include=*.tsx --include=*.ts").toString().trim().split("\n");
  const direct = files.filter(f => !/components\/(Icon\.tsx|iconMap\.ts)$/.test(f) && /import \{[^}]*\bIonicons\b[^}]*\} from ['"]@expo\/vector-icons['"]/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(direct, []);
});

test("every hand-drawn icon name points at a drawing", async () => {
  const { GLYPHS } = await import("../app/components/appGlyphs");
  const { CUSTOM_FOR } = await import("../app/components/appGlyphs");
  for (const [k, v] of Object.entries(CUSTOM_FOR)) assert.ok(GLYPHS[v as string]?.length, `${k} → ${v}`);
});
