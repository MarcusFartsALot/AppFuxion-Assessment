import { useState, useRef } from "react";
import Papa from "papaparse";
import { upload, type Workspace } from "./api";

export default function Create({
  workspace,
  done,
  cancel,
}: {
  workspace: Workspace;
  done: (id: string) => void;
  cancel: () => void;
}) {
  const [channel, setChannel] = useState("EMAIL"),
    [when, setWhen] = useState("now");
  const [file, setFile] = useState<File>(),
    [preview, setPreview] = useState<string[][]>([]);
  const [error, setError] = useState(""),
    [progress, setProgress] = useState<number | null>(null);
  const generation = useRef(0);
  function select(f?: File) {
    const token = ++generation.current;
    setFile(undefined);
    setPreview([]);
    setError("");
    if (!f) return;
    Papa.parse<string[]>(f, {
      preview: 6,
      skipEmptyLines: true,
      complete: ({ data, errors }) => {
        if (token !== generation.current) return;
        const head = data[0]?.join(",");
        if (
          errors.length ||
          ![
            "recipientId,email,phone",
            "recipientId,email,phone,timezone",
          ].includes(head) ||
          data.length < 2 ||
          data.slice(1).some((r) => r.length !== data[0].length || !r[0].trim())
        ) {
          setError("Check the CSV header and recipient rows.");
          return;
        }
        setFile(f);
        setPreview(data);
      },
      error: () => {
        if (token === generation.current) setError("Could not read this file.");
      },
    });
  }
  return (
    <section>
      <h2>Create campaign</h2>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!file) return;
          const values = new FormData(e.currentTarget);
          setError("");
          setProgress(0);
          try {
            done(
              await upload(
                workspace,
                {
                  name: String(values.get("name")),
                  template: String(values.get("template")),
                  channel,
                  scheduled:
                    when === "now"
                      ? ""
                      : String(
                          new Date(String(values.get("date"))).getTime() / 1000,
                        ),
                  transactional: String(values.has("transactional")),
                },
                file,
                setProgress,
              ),
            );
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setProgress(null);
          }
        }}
      >
        <fieldset disabled={progress !== null}>
          <label>
            Tenant ID
            <input readOnly value={workspace.tenant} />
          </label>
          <label>
            Campaign name
            <input required name="name" maxLength={100} autoFocus />
          </label>
          <label>
            Channel
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
            >
              {["EMAIL", "SMS", "PUSH"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Message template
            <textarea required name="template" maxLength={2000} />
          </label>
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
          {channel !== "EMAIL" && (
            <label>
              <input type="checkbox" name="transactional" /> Transactional
              message (can send during quiet hours)
            </label>
          )}
          <label>
            Recipient CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => select(e.target.files?.[0])}
            />
          </label>
          <small>
            Columns: recipientId, email, phone. Add timezone for local quiet
            hours.
          </small>
          {preview.length > 0 && (
            <div className="scroll">
              <table>
                <caption>Recipient preview</caption>
                <tbody>
                  {preview.map((r, i) => (
                    <tr key={i}>
                      {r.map((c, j) => (
                        <td key={j}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          {progress !== null && (
            <p role="status">
              Upload {progress}%{" "}
              {progress === 100 && "· Validating recipients…"}
            </p>
          )}
          <div className="actions">
            <button type="button" onClick={cancel}>
              Cancel
            </button>
            <button className="primary" disabled={!file}>
              Create campaign
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
