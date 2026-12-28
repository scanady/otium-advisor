import assert from "node:assert/strict";
import { test } from "node:test";
import { clauseOf, made, QUESTIONS } from "./attorney-questions.mjs";

for (const state of ["FL", "NC"])
  test(`every question for an attorney points at a clause that is there: ${state}`, () => {
    const sets = made(state);
    for (const [name, { packet }] of Object.entries(sets)) assert.deepEqual([packet.stops, packet.asks.filter((a) => !a.has)], [[], []], name);
    for (const q of QUESTIONS.filter((x) => !x.state || x.state === state)) for (const at of q.at ?? []) assert.ok(clauseOf(sets, at));
  });
