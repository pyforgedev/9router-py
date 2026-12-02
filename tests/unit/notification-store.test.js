import { describe, it, expect, beforeEach, vi } from "vitest";
import { useNotificationStore } from "../../src/store/notificationStore.js";

describe("notification store", () => {
  beforeEach(() => {
    useNotificationStore.getState().clearAll();
    vi.useRealTimers();
  });

  it("adds a toast with the message and type", () => {
    useNotificationStore.getState().success("saved");
    const list = useNotificationStore.getState().notifications;
    expect(list).toHaveLength(1);
    expect(list[0].message).toBe("saved");
    expect(list[0].type).toBe("success");
  });

  it("refreshes an identical message instead of stacking a second copy", () => {
    const store = useNotificationStore.getState();
    store.info('Copied "ciora/ciora-ai-free"');
    store.info('Copied "ciora/ciora-ai-free"');
    store.info('Copied "ciora/ciora-ai-free"');
    const list = useNotificationStore.getState().notifications;
    expect(list).toHaveLength(1);
    expect(list[0].message).toBe('Copied "ciora/ciora-ai-free"');
  });

  it("keeps different messages as separate toasts", () => {
    const store = useNotificationStore.getState();
    store.success("devyui passed");
    store.error("github failed: 401");
    expect(useNotificationStore.getState().notifications).toHaveLength(2);
  });

  it("drops a toast after its duration", () => {
    vi.useFakeTimers();
    useNotificationStore.getState().success("short lived");
    expect(useNotificationStore.getState().notifications).toHaveLength(1);
    vi.advanceTimersByTime(3000);
    expect(useNotificationStore.getState().notifications).toHaveLength(0);
    vi.useRealTimers();
  });

  it("keeps error toasts longer than success toasts", () => {
    const list = useNotificationStore.getState();
    vi.useFakeTimers();
    list.success("ok");
    list.error("boom");
    vi.advanceTimersByTime(3000);
    const remaining = useNotificationStore.getState().notifications;
    expect(remaining).toHaveLength(1);
    expect(remaining[0].message).toBe("boom");
    vi.useRealTimers();
  });
});