export const add = (a, b) => a + b;

export const average = (nums) => nums.reduce(add, 0) / nums.length;

export const clamp = (n, min, max) => Math.min(Math.max(n, min), max);
