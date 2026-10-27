import { describe, expect, it } from "vitest";
import {
  IllegalTransitionError,
  isTxTerminal,
  transitionConversion,
  transitionTx,
} from "./transaction.js";

describe("transitionTx", () => {
  it("allows the happy path", () => {
    expect(transitionTx("pending", "processing")).toBe("processing");
    expect(transitionTx("processing", "confirmed")).toBe("confirmed");
    expect(transitionTx("confirmed", "reversed")).toBe("reversed");
  });

  it("rejects skipping states", () => {
    expect(() => transitionTx("pending", "confirmed")).toThrow(IllegalTransitionError);
  });

  it("rejects leaving a terminal state", () => {
    expect(() => transitionTx("failed", "processing")).toThrow(IllegalTransitionError);
    expect(isTxTerminal("failed")).toBe(true);
    expect(isTxTerminal("confirmed")).toBe(false);
  });
});

describe("transitionConversion", () => {
  it("walks created -> quoted -> processing -> completed", () => {
    let s = transitionConversion("created", "quoted");
    s = transitionConversion(s, "processing");
    s = transitionConversion(s, "completed");
    expect(s).toBe("completed");
  });

  it("can fail from any non-terminal state", () => {
    expect(transitionConversion("created", "failed")).toBe("failed");
    expect(transitionConversion("quoted", "failed")).toBe("failed");
    expect(() => transitionConversion("completed", "failed")).toThrow(IllegalTransitionError);
  });
});
