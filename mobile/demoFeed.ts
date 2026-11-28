export type Campaign = {
  id: string;
  name: string;
  template: string;
  sent: number;
  failed: number;
  pending: number;
  status: "RUNNING" | "SCHEDULED";
};

type Scenario = {
  title: string;
  body: string;
  total: number;
  secondsPerAttempt: number;
  failureRate: number;
  startOffset: number;
};

const scenarios: Record<string, Scenario[]> = {
  atlas: [
    {
      title: "Travel card reminders",
      body: "Going abroad soon? Open your card settings to check your overseas spending preferences before your trip.",
      total: 3000,
      secondsPerAttempt: 2,
      failureRate: 0.03,
      startOffset: -120,
    },
    {
      title: "Rewards update",
      body: "Your monthly rewards statement is ready. Open Rewards to see your new points balance.",
      total: 2200,
      secondsPerAttempt: 3,
      failureRate: 0.28,
      startOffset: -240,
    },
  ],
  orbit: [
    {
      title: "Flight check-in",
      body: "Check-in is available for your upcoming flight. Review your seats and download your boarding pass.",
      total: 2800,
      secondsPerAttempt: 2,
      failureRate: 0.02,
      startOffset: -150,
    },
    {
      title: "Lounge invitation",
      body: "Your lounge invitation is ready. Open your travel wallet for details and directions to the lounge.",
      total: 1600,
      secondsPerAttempt: 3,
      failureRate: 0.04,
      startOffset: 300,
    },
  ],
};

// Start a fresh fictional cohort each hour so a reviewer can always inspect
// active campaigns. Calculate from elapsed time to avoid drift after suspension.
export function readDemoFeed(tenant: string, now: number): Campaign[] {
  const hour = Math.floor(now / 3600000);
  const elapsed = (now - hour * 3600000) / 1000;
  return scenarios[tenant].map((s, index) => {
    const age = elapsed - s.startOffset;
    const attempts = Math.min(
      s.total,
      Math.max(0, Math.floor(age / s.secondsPerAttempt)),
    );
    const failed = Math.floor(attempts * s.failureRate);
    return {
      id: [tenant, hour, index].join("-"),
      name: s.title,
      template: s.body,
      sent: attempts - failed,
      failed,
      pending: s.total - attempts,
      status: age < 0 ? "SCHEDULED" : "RUNNING",
    };
  });
}
