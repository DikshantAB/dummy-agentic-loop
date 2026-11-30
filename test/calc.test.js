import assert from "node:assert/strict";
import { test } from "node:test";
import { add, average, calculate, clamp, divide, median, multiply, subtract } from "../src/calc.js";

test("add", () => assert.equal(add(2, 3), 5));
test("average", () => assert.equal(average([2, 4, 6]), 4));
test("clamp", () => assert.equal(clamp(15, 0, 10), 10));

test("subtract returns a - b, including a negative operand and a zero result", () => {
  assert.equal(subtract(5, 3), 2);
  assert.equal(subtract(-4, 1), -5);
  assert.equal(subtract(3, 3), 0);
});

test("multiply returns a * b, including a negative operand and a zero result", () => {
  assert.equal(multiply(4, 3), 12);
  assert.equal(multiply(-2, 5), -10);
  assert.equal(multiply(0, 9), 0);
});

test("divide returns a / b, including a negative operand and a zero result", () => {
  assert.equal(divide(8, 2), 4);
  assert.equal(divide(-9, 3), -3);
  assert.equal(divide(0, 4), 0);
});

test("calculate matches add, subtract, multiply, and divide", () => {
  assert.equal(calculate(2, "+", 3), add(2, 3));
  assert.equal(calculate(5, "-", -1), subtract(5, -1));
  assert.equal(calculate(4, "*", 0), multiply(4, 0));
  assert.equal(calculate(9, "/", 3), divide(9, 3));
});

test("divide and calculate throw on division by zero", () => {
  assert.throws(() => divide(1, 0), { name: "Error", message: /Division by zero/ });
  assert.throws(() => calculate(1, "/", 0), { name: "Error", message: /Division by zero/ });
});

test("calculate throws for an unknown operator", () => {
  assert.throws(() => calculate(1, "%", 2), { name: "Error" });
});

test("median of an odd-length unsorted array", () => {
  assert.equal(median([3, 1, 2]), 2);
});

test("median of an even-length array is the mean of the two middle values", () => {
  assert.equal(median([1, 2, 3, 4]), 2.5);
});

test("median of a single-element array", () => {
  assert.equal(median([5]), 5);
});

test("median sorts numerically, not lexicographically", () => {
  assert.equal(median([10, 2, 3]), 3);
});

test("median does not mutate the input array", () => {
  const nums = [10, 2, 3];
  median(nums);
  assert.deepEqual(nums, [10, 2, 3]);
});

test("median of an empty array throws", () => {
  assert.throws(() => median([]));
});
