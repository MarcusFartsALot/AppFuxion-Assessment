import { useEffect, useState } from "react";
import { createCampaign, type Channel } from "./campaigns";
import { readRecipients, type Recipients } from "./recipients";

export default function Create({
  tenant,
  done,
  cancel,
}: {
  tenant: string;
  done: (id: string) => void;
  cancel: () => void;
}) {
  const [channel, setChannel] = useState<Channel>("EMAIL");
  const [when, setWhen] = useState("now");
  const [file, setFile] = useState<File>();
  const [recipients, setRecipients] = useState<Recipients>();
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let current = true;
    setRecipients(undefined);
    setError("");
    setProgress(0);
    if (file) {
      readRecipients(file, channel, (n) => {
        if (current) setProgress(n);
      })
        .then((rows) => {
          if (current) setRecipients(rows);
        })
        .catch((err) => {
          if (current) setError(err.message);
        });
    }
    return () => {
      current = false;
    };
  }, [file, channel]);

  return (
    <section className="compose">
      <button type="button" className="back" onClick={cancel}>
        ← Campaigns
      </button>
      <h1>Create campaign</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!recipients) return;
          const values = new FormData(e.currentTarget);
          const now = Date.now() / 1000;
          const scheduled =
            when === "now"
              ? now
              : new Date(String(values.get("date"))).getTime() / 1000;
          const name = String(values.get("name")).trim();
          const template = String(values.get("template")).trim();
          if (!name || !template) {
            setError("Enter a campaign name and message.");
            return;
          }
          if (
            when === "scheduled" &&
            (!Number.isFinite(scheduled) || scheduled <= now)
          ) {
            setError("Choose a delivery time in the future.");
            return;
          }
          try {
            done(
              createCampaign(
                tenant,
                { name, template, channel, scheduled },
                recipients.total,
              ),
            );
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <fieldset className="formgrid">
          <legend>Campaign details</legend>
          <label>
            Tenant ID
            <input readOnly value={tenant} />
          </label>
          <label>
            Campaign name
            <input
              placeholder="e.g. November rewards update"
              required
              name="name"
              maxLength={100}
              autoFocus
            />
          </label>
          <label>
            Channel
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as Channel)}
            >
              {["EMAIL", "SMS", "PUSH"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="wide">
            Message template
            <textarea
              placeholder="Write the message your recipients will see"
              name="template"
              required
              maxLength={2000}
            />
          </label>
        </fieldset>
        <fieldset className="formgrid">
          <legend>Delivery schedule</legend>
          <label>
            Delivery time
            <select value={when} onChange={(e) => setWhen(e.target.value)}>
              <option value="now">Send now</option>
              <option value="scheduled">Schedule for later</option>
            </select>
          </label>
          {when === "scheduled" && (
            <label>
              Local date and time
              <input required type="datetime-local" name="date" />
            </label>
          )}
        </fieldset>
        <fieldset>
          <legend>Recipient list</legend>
          <a
            className="sample"
            download="recipients.csv"
            href={
              new URL("../../examples/recipients.csv", import.meta.url).href
            }
          >
            Download sample CSV
          </a>
          <label>
            Recipient CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => setFile(e.target.files?.[0])}
            />
          </label>
          <small>
            Use the columns recipientId, email and phone. The file stays in this
            browser.
          </small>
          {file && !recipients && !error && (
            <p role="status">
              Reading CSV · {progress}% <progress value={progress} max={100} />
            </p>
          )}
          {recipients && (
            <>
              <p role="status">
                CSV import 100% · {recipients.total.toLocaleString()} recipients
                validated
              </p>
              <div className="scroll">
                <table>
                  <caption>
                    Recipient preview · first {recipients.preview.length - 1}
                  </caption>
                  <thead>
                    <tr>
                      {recipients.preview[0].map((col) => (
                        <th key={col}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {recipients.preview.slice(1).map((row, i) => (
                      <tr key={i}>
                        {row.map((cell, j) => (
                          <td key={j}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="button" onClick={cancel}>
              Cancel
            </button>
            <button className="primary" disabled={!recipients}>
              Create campaign
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
