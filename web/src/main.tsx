import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { api, type Campaign, type Workspace, type Metrics } from "./api";
import Create from "./Create";
import "./style.css";

const pretty = (time: number) => new Date(time * 1000).toLocaleString();
function Detail({
  workspace,
  id,
  back,
}: {
  workspace: Workspace;
  id: string;
  back: () => void;
}) {
  const client = useQueryClient();
  const { data: d, error } = useQuery({
    queryKey: ["detail", workspace.tenant, id],
    queryFn: () => api<Metrics>(workspace, "/" + id),
    refetchInterval: 3000,
  });
  const retry = useMutation({
    mutationFn: () =>
      api<{ queued: number }>(workspace, "/" + id + "/retry-failures", "POST"),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["detail", workspace.tenant, id] }),
  });
  const now = Math.floor(Date.now() / 60000) * 60;
  return (
    <section>
      <button onClick={back}>← Campaigns</button>
      {error && <p role="alert">{error.message}</p>}
      {d ? (
        <>
          <h2>{d.name}</h2>
          <p>
            {d.channel} · {d.status} · Created {pretty(d.created)}
          </p>
          <div className="stats">
            {Object.entries({
              Recipients: d.total,
              Sent: d.sent,
              Failed: d.failed,
              Skipped: d.skipped,
              "Retry queue": d.retryQueue,
            }).map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <h3>Delivery rate by minute</h3>
          <small>Successful attempts per active minute · Last hour</small>
          <div
            className="chart"
            role="img"
            aria-label="Delivery success percentage for each of the last 60 minutes"
          >
            {Array.from({ length: 60 }, (_, i) => {
              const bucket = d.minutes.find(
                (b) => b.minute === now - (59 - i) * 60,
              );
              return (
                <i
                  key={i}
                  title={
                    bucket
                      ? pretty(bucket.minute) +
                        " · " +
                        bucket.sent +
                        "/" +
                        bucket.attempts
                      : "No attempts"
                  }
                  style={{
                    height: bucket
                      ? Math.max(2, (100 * bucket.sent) / bucket.attempts) + "%"
                      : 1,
                    background: bucket && !bucket.sent ? "#bf5143" : undefined,
                  }}
                />
              );
            })}
          </div>
          <p>
            Throughput this minute{" "}
            <b>
              {d.minutes.find((b) => b.minute === now)?.sent ?? 0} messages/min
            </b>
          </p>
          <h3>Provider errors</h3>
          {Object.entries(d.errors).length ? (
            Object.entries(d.errors).map(([k, v]) => (
              <p key={k}>
                {k} · {v} attempts
              </p>
            ))
          ) : (
            <p>No provider errors recorded.</p>
          )}
          <button
            disabled={!d.failed || retry.isPending}
            onClick={() => retry.mutate()}
          >
            Retry failed deliveries
          </button>
          {retry.data && (
            <p role="status">{retry.data.queued} queued for retry.</p>
          )}
          {retry.error && <p role="alert">{retry.error.message}</p>}
        </>
      ) : (
        !error && <p>Loading metrics…</p>
      )}
    </section>
  );
}

function Campaigns({
  workspace,
  open,
  create,
}: {
  workspace: Workspace;
  open: (id: string) => void;
  create: () => void;
}) {
  const [q, search] = useState(""),
    [status, filter] = useState(""),
    [page, paginate] = useState(1);
  const { data, error, isFetching } = useQuery({
    queryKey: ["list", workspace.tenant, page, q, status],
    queryFn: () =>
      api<{ items: Campaign[]; hasMore: boolean }>(
        workspace,
        "?" + new URLSearchParams({ q, status, page: String(page) }),
      ),
    refetchInterval: 3000,
  });
  return (
    <>
      <div className="heading">
        <div>
          <small>Operations dashboard</small>
          <h1>Campaigns</h1>
        </div>
        <button className="primary" onClick={create}>
          + Create campaign
        </button>
      </div>
      <section>
        <div className="toolbar">
          <input
            aria-label="Search campaign name or ID"
            placeholder="Search name or ID"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              paginate(1);
            }}
          />
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => {
              filter(e.target.value);
              paginate(1);
            }}
          >
            <option value="">All statuses</option>
            {["SCHEDULED", "RUNNING", "COMPLETED", "FAILED"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {error && <p role="alert">{error.message}</p>}
        {!data && !error && <p>Loading campaigns…</p>}
        {data && (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Campaign / ID",
                      "Tenant",
                      "Channel",
                      "Recipients",
                      "Sent",
                      "Failed",
                      "Status",
                      "Created",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <button className="link" onClick={() => open(c.id)}>
                          {c.name}
                        </button>
                        <code>{c.id}</code>
                      </td>
                      <td>{c.tenant}</td>
                      <td>{c.channel}</td>
                      <td>{c.total}</td>
                      <td>{c.sent}</td>
                      <td>{c.failed}</td>
                      <td>
                        <span className={"badge " + c.status}>{c.status}</span>
                      </td>
                      <td>{pretty(c.created)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.items.length && (
              <div className="empty">
                <h3>
                  {q || status ? "No matching campaigns" : "No campaigns yet"}
                </h3>
                <p>
                  {q || status
                    ? "Try another name, ID or status."
                    : "Create a campaign and upload your recipient list to begin."}
                </p>
              </div>
            )}
            <footer>
              <span>
                {isFetching ? "Updating…" : "Refreshes every 3s"} · Page {page}
              </span>
              <div>
                <button
                  disabled={page === 1}
                  onClick={() => paginate(page - 1)}
                >
                  Previous
                </button>{" "}
                <button
                  disabled={!data.hasMore}
                  onClick={() => paginate(page + 1)}
                >
                  Next
                </button>
              </div>
            </footer>
          </>
        )}
      </section>
    </>
  );
}

function App() {
  const [tenant, setTenant] = useState("atlas"),
    [screen, go] = useState("list");
  const workspace = { tenant, key: tenant + "-demo" };
  return (
    <>
      <header>
        <b>◈ Dispatch</b>
        <label>
          Workspace{" "}
          <select
            value={tenant}
            onChange={(e) => {
              setTenant(e.target.value);
              go("list");
            }}
          >
            <option value="atlas">Atlas</option>
            <option value="orbit">Orbit</option>
          </select>
        </label>
      </header>
      <main key={tenant}>
        {screen === "list" ? (
          <Campaigns
            workspace={workspace}
            open={go}
            create={() => go("create")}
          />
        ) : screen === "create" ? (
          <Create workspace={workspace} done={go} cancel={() => go("list")} />
        ) : (
          <Detail workspace={workspace} id={screen} back={() => go("list")} />
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
