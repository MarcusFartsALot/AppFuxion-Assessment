import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { campaignDetail, listCampaigns } from "./campaigns";
import Create from "./Create";
import "./style.css";

const pretty = (time: number) => new Date(time * 1000).toLocaleString();
function Detail({
  tenant,
  id,
  back,
}: {
  tenant: string;
  id: string;
  back: () => void;
}) {
  const { data: d, error } = useQuery({
    queryKey: ["detail", tenant, id],
    queryFn: () => campaignDetail(tenant, id),
    refetchInterval: 3000,
  });

  const errors = Object.entries(d?.errors ?? {});
  const now = Math.floor(Date.now() / 60000) * 60;
  return (
    <section>
      <button className="back" onClick={back}>
        ← Campaigns
      </button>
      {error && <p role="alert">{error.message}</p>}
      {d ? (
        <>
          <h1>{d.name}</h1>
          <p>
            {d.channel} · {d.status} · Created {pretty(d.created)}
          </p>
          <div className="stats">
            {Object.entries({
              Recipients: d.total,
              Sent: d.sent,
              Failed: d.failed,
              Pending: d.pending,
              "Retry queue": d.retryQueue,
            }).map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <h3>Delivery rate by minute</h3>
          <small>Percentage of successful attempts · Last hour</small>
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
          <div className="axis">
            <span>60 minutes ago</span>
            <span>Now</span>
          </div>
          <p>
            Throughput this minute{" "}
            <b>
              {d.minutes.find((b) => b.minute === now)?.sent ?? 0} messages/min
            </b>
          </p>
          <h3>Provider errors</h3>
          {errors.length ? (
            errors.map(([k, v]) => (
              <p key={k}>
                {k} · {v} attempts
              </p>
            ))
          ) : (
            <p>No provider errors recorded.</p>
          )}
        </>
      ) : (
        !error && <p>Loading metrics…</p>
      )}
    </section>
  );
}

function Campaigns({
  tenant,
  open,
  create,
  visible,
}: {
  tenant: string;
  open: (id: string) => void;
  create: () => void;
  visible: boolean;
}) {
  const [q, search] = useState(""),
    [status, filter] = useState(""),
    [page, paginate] = useState(1);
  const { data, error } = useQuery({
    queryKey: ["list", tenant, page, q, status],
    enabled: visible,
    queryFn: () => listCampaigns(tenant, q, status, page),
    refetchInterval: 3000,
  });
  return (
    <>
      <div className="heading">
        <div>
          <small>
            {tenant === "atlas" ? "Atlas" : "Orbit"} workspace · Simulated
            deliveries
          </small>
          <h1>Campaigns</h1>
        </div>
        <button className="primary" onClick={create}>
          + Create campaign
        </button>
      </div>
      <section>
        <div className="toolbar">
          <label>
            Search campaigns
            <input
              aria-label="Search campaign name or ID"
              placeholder="Search name or ID"
              value={q}
              onChange={(e) => {
                search(e.target.value);
                paginate(1);
              }}
            />
          </label>
          <label>
            Status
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
          </label>
          {(q || status) && (
            <button
              onClick={() => {
                search("");
                filter("");
                paginate(1);
              }}
            >
              Clear filters
            </button>
          )}
        </div>
        {error && <p role="alert">{error.message}</p>}
        {!data && !error && <p>Loading campaigns…</p>}
        {data && (
          <>
            <div className="scroll">
              <table className="campaign-list">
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
                      <td data-label="Tenant">{c.tenant}</td>
                      <td data-label="Channel">{c.channel}</td>
                      <td data-label="Recipients">{c.total}</td>
                      <td data-label="Sent">{c.sent}</td>
                      <td data-label="Failed">{c.failed}</td>
                      <td data-label="Status">
                        <span className={"badge " + c.status}>{c.status}</span>
                      </td>
                      <td data-label="Created">{pretty(c.created)}</td>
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
                {data.matches} {data.matches === 1 ? "campaign" : "campaigns"} ·
                Page {page} of {Math.max(1, Math.ceil(data.matches / 10))}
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
  const [route, setRoute] = useState(window.location.hash);
  useEffect(() => {
    const sync = () => {
      setRoute(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [, workspace, path] = route.split("/");
  const tenant = workspace === "orbit" ? "orbit" : "atlas",
    screen = path || "list";
  function go(next: string) {
    window.location.hash = "/" + tenant + "/" + next;
  }

  return (
    <>
      <header>
        <a className="wordmark" href={"#/" + tenant + "/list"}>
          Dispatch
        </a>
        <label>
          Workspace{" "}
          <select
            value={tenant}
            onChange={(e) => {
              window.location.hash = "/" + e.target.value + "/list";
            }}
          >
            <option value="atlas">Atlas</option>
            <option value="orbit">Orbit</option>
          </select>
        </label>
      </header>
      <main key={tenant}>
        <div hidden={screen !== "list"}>
          <Campaigns
            visible={screen === "list"}
            tenant={tenant}
            open={go}
            create={() => go("create")}
          />
        </div>
        {screen === "create" ? (
          <Create tenant={tenant} done={go} cancel={() => go("list")} />
        ) : (
          screen !== "list" && (
            <Detail tenant={tenant} id={screen} back={() => go("list")} />
          )
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { networkMode: "always", retry: false } },
        })
      }
    >
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
