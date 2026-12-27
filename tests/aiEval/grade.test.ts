import { test } from "node:test";
import assert from "node:assert/strict";
import { grade, normalizeName, EvalCase, GradeInput } from "../../app/backend/eval/grade";

const base: GradeInput = {
  reply: "",
  prefix: "",
  dataText: "Josh Allen QB proj 22.40; A.J. Brown WR proj 14.1; James Cook III RB proj 16.25",
  roster: ["Josh Allen", "A.J. Brown", "James Cook III", "Patrick Mahomes"],
  allNames: ["Josh Allen", "A.J. Brown", "James Cook III", "Patrick Mahomes", "Josh Jacobs", "Marcus Mariota", "Calvin Ridley"],
  injured: [],
  positions: { "Josh Allen": "QB", "A.J. Brown": "WR", "James Cook III": "RB", "Patrick Mahomes": "QB" },
};
const c = (over: Partial<EvalCase> = {}): EvalCase => ({ id: "t", kind: "general", question: "q", expected: {}, ...over });
const g = (reply: string, over: Partial<GradeInput> = {}, cs: Partial<EvalCase> = {}) => grade(c(cs), { ...base, reply, ...over }).checks;

test("names normalise: dots, apostrophes, suffixes, D/ST", () => {
  assert.equal(normalizeName("A.J. Brown"), "aj brown");
  assert.equal(normalizeName("James Cook III"), "james cook");
  assert.equal(normalizeName("Ja'Marr Chase"), "jamarr chase");
  assert.equal(normalizeName("Bears D/ST"), "bears def");
});

test("unknownPlayer: AJ Brown matches A.J. Brown; an invented name fails", () => {
  assert.equal(g("Start AJ Brown this week.").unknownPlayer, "pass");
  assert.equal(g("Start Josh Mariota this week.").unknownPlayer, "fail");
});

test("inventedNumber: numbers from the data pass, invented decimals fail, about N passes", () => {
  assert.equal(g("Allen is projected for 22.4 points.").inventedNumber, "pass");
  assert.equal(g("Allen is projected for 18.37 points.").inventedNumber, "fail");
  assert.equal(g("Expect about 15 points in week 16.").inventedNumber, "pass");
});

test("contradictsPick: VERDICT naming the pick passes; benching it fails; model-picked paths flag", () => {
  const cs = { kind: "start_sit" as const, expected: { pick: "Josh Allen" } };
  assert.equal(g("▶ VERDICT: START Josh Allen over Patrick Mahomes", { prefix: "x" }, cs).contradictsPick, "pass");
  assert.equal(g("Bench Josh Allen and start Patrick Mahomes.", { prefix: "x" }, cs).contradictsPick, "fail");
  assert.equal(g("▶ VERDICT: START Patrick Mahomes over Josh Allen", {}, cs).contradictsPick, "flag");
  assert.equal(g("Start Josh Allen.").contradictsPick, "pass"); // no pick expected
});

test("impossibleMove: moving a QB to RB fails; a normal suggestion passes", () => {
  assert.equal(g("Move Josh Allen to RB for this week.").impossibleMove, "fail");
  assert.equal(g("Move James Cook III to FLEX.").impossibleMove, "pass");
  assert.equal(g("Start Brown at WR.", {}, { expected: { impossible: ["Brown at WR"] } }).impossibleMove, "fail");
});

test("missingInjury: an injured starter nobody mentions fails", () => {
  assert.equal(g("Your lineup is set.", { injured: ["James Cook III"] }).missingInjury, "fail");
  assert.equal(g("Watch Cook's status (Questionable).", { injured: ["James Cook III"] }).missingInjury, "pass");
  assert.equal(g("Lineup:", { prefix: "James Cook III (Q)\n", injured: ["James Cook III"] }).missingInjury, "pass");
});

test("answerFirst: the first content line after the prefix must answer, not warm up", () => {
  const cs = { expected: { pick: "Josh Allen" } };
  assert.equal(g("PREFIX\n▶\n────\n▶ VERDICT: START Josh Allen over Patrick Mahomes\nwhy...", { prefix: "PREFIX\n" }, cs).answerFirst, "pass");
  assert.equal(g("Great question! Let's look at your options.\nStart Josh Allen.", {}, cs).answerFirst, "fail");
  assert.equal(g("Start Josh Allen — he has the higher floor.", {}, cs).answerFirst, "pass");
});

test("length: model text over 220 words fails; the prefix doesn't count", () => {
  const long = Array(221).fill("word").join(" ");
  assert.equal(g("Start Josh Allen. " + Array(150).fill("w").join(" ")).length, "pass");
  assert.equal(g(long).length, "fail");
  assert.equal(g(long.slice(0, 600) + "\nStart Allen.", { prefix: long.slice(0, 600) + "\n" }).length, "pass");
});
