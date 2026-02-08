import { describe, it, expect } from "@jest/globals";
import { setTwilioSmsRuntime, getTwilioSmsRuntime } from "./runtime";

// To test uninitialized state, we need to reset the module
// We'll just test the set/get flow
describe("runtime", () => {
  it("sets and gets runtime", () => {
    const mockRuntime = { version: "test", channel: {} } as any;
    setTwilioSmsRuntime(mockRuntime);
    expect(getTwilioSmsRuntime()).toBe(mockRuntime);
    expect(getTwilioSmsRuntime().version).toBe("test");
  });
});
