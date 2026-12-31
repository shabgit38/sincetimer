import { beforeEach, describe, expect, it, vi } from "vitest";

const cleanUpExpiredHistory = vi.hoisted(() => vi.fn());

vi.mock("../../src/lib/historyCleanup", () => ({ cleanUpExpiredHistory }));
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: vi.fn() } }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from: () => ({ select: async () => ({ data: [], error: null }) }) }),
}));

async function runJob() {
  vi.resetModules();
  const { default: handler } = await import("./send-due");
  const result: { code?: number; body?: unknown } = {};
  const response = {
    status(code: number) {
      result.code = code;
      return response;
    },
    json(body: unknown) {
      result.body = body;
    },
  };
  await handler({ headers: {}, query: {} }, response);
  return result;
}

beforeEach(() => {
  cleanUpExpiredHistory.mockReset().mockResolvedValue({ deleted: 2, warningsByUser: new Map() });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("VITE_SUPABASE_URL", "https://example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test");
  vi.stubEnv("VITE_VAPID_PUBLIC_KEY", "test");
  vi.stubEnv("VAPID_PRIVATE_KEY", "test");
  vi.stubEnv("CRON_SECRET", "");
});

describe("history cleanup in the daily job", () => {
  it("runs when nobody has push notifications on", async () => {
    const result = await runJob();

    expect(cleanUpExpiredHistory).toHaveBeenCalledOnce();
    expect(result.code).toBe(200);
    expect(result.body).toMatchObject({ checked: 0, historyCleanup: { deleted: 2, failed: false } });
  });

  it("does not run for an unauthorized request", async () => {
    vi.stubEnv("CRON_SECRET", "secret");

    expect((await runJob()).code).toBe(401);
    expect(cleanUpExpiredHistory).not.toHaveBeenCalled();
  });

  it("does not stop reminders when cleanup fails", async () => {
    cleanUpExpiredHistory.mockRejectedValue(new Error("nope"));

    const result = await runJob();
    expect(result.code).toBe(200);
    expect(result.body).toMatchObject({ historyCleanup: { deleted: 0, failed: true } });
  });
});
