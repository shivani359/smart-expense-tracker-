import { describe, it, expect } from "vitest";
import { suggestCategory } from "../src/categorize";
import { convert } from "../src/fx";

describe("categorize", () => {
  it("matches keywords", () => expect(suggestCategory("Zomato order")).toBe("Food"));
  it("returns null when unknown", () => expect(suggestCategory("xyz")).toBeNull());
});
describe("fx", () => {
  it("converts USD to INR", () => expect(convert(1, "USD", "INR")).toBe(83));
  it("is identity for same currency", () => expect(convert(50, "INR", "INR")).toBe(50));
});
