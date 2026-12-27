import { test } from "node:test";
import assert from "node:assert/strict";
import { LOCAL_AI_STEPS, detectSystem, SITE_ORIGIN } from "../app/services/localAiSteps";

test("every system: download link, model command, this site's origin, never *", () => {
  assert.equal(SITE_ORIGIN, "https://nityagehlot.github.io");
  for (const sys of ["mac", "windows", "linux"] as const) {
    const all = LOCAL_AI_STEPS[sys].map(s => `${s.title}\n${s.command ?? ""}`).join("\n");
    assert.match(all, /https:\/\/ollama\.com\/download/, sys);
    assert.match(all, /ollama pull mistral/, sys);
    assert.ok(all.includes("https://nityagehlot.github.io"), sys);
    assert.ok(all.includes("OLLAMA_ORIGINS"), sys);
    assert.ok(!all.includes("OLLAMA_ORIGINS=*") && !all.includes('OLLAMA_ORIGINS "*"'), sys);
  }
  assert.ok(LOCAL_AI_STEPS.mac.some(s => s.command === 'launchctl setenv OLLAMA_ORIGINS "https://nityagehlot.github.io"'));
  assert.ok(LOCAL_AI_STEPS.linux.some(s => s.command?.includes('Environment="OLLAMA_ORIGINS=https://nityagehlot.github.io"')));
});

test("detectSystem picks the right tab", () => {
  assert.equal(detectSystem("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15"), "mac");
  assert.equal(detectSystem("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131"), "windows");
  assert.equal(detectSystem("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131"), "linux");
});

test("Mac: says to repeat the origin step after a restart (launchctl setenv doesn't persist)", () => {
  const step = LOCAL_AI_STEPS.mac.find(s => s.command?.startsWith("launchctl setenv"))!;
  assert.match(step.title, /after (you )?restart/i);
});
