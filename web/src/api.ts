export type Campaign = {
  id: string;
  name: string;
  tenant: string;
  channel: string;
  template: string;
  created: number;
  scheduled: number;
  total: number;
  sent: number;
  failed: number;
  pending: number;
  skipped: number;
  status: string;
};
export type Metrics = Campaign & {
  minutes: { minute: number; attempts: number; sent: number }[];
  errors: Record<string, number>;
  retryQueue: number;
};
export type Workspace = { tenant: string; key: string };
export async function api<T>(
  workspace: Workspace,
  path: string,
  method = "GET",
): Promise<T> {
  const res = await fetch("/api/campaigns" + path, {
    method,
    headers: { Authorization: "Bearer " + workspace.key },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}
export function upload(
  workspace: Workspace,
  meta: Record<string, string>,
  file: File,
  onProgress: (n: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/campaigns");
    xhr.setRequestHeader("Authorization", "Bearer " + workspace.key);
    xhr.setRequestHeader(
      "X-Campaign",
      encodeURIComponent(
        JSON.stringify({ ...meta, tenantId: workspace.tenant }),
      ),
    );
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable)
        onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.responseType = "json";
    xhr.onload = () =>
      xhr.status === 202
        ? resolve(xhr.response.id)
        : reject(new Error(xhr.response?.error || "Upload failed."));
    xhr.onerror = () => reject(new Error("Connection lost during upload."));
    xhr.send(file);
  });
}
