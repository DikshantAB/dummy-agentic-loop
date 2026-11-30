import assert from "node:assert/strict";
import { test } from "node:test";
import { add, average, clamp } from "../src/calc.js";

test("add", () => assert.equal(add(2, 3), 5));
test("average", () => assert.equal(average([2, 4, 6]), 4));
test("clamp", () => assert.equal(clamp(15, 0, 10), 10));
