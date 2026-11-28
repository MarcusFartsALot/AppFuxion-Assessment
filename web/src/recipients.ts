import Papa from "papaparse";
import type { Channel } from "./campaigns";

export type Recipients = { preview: string[][]; total: number };

export function readRecipients(
  file: File,
  channel: Channel,
  onProgress: (n: number) => void,
): Promise<Recipients> {
  return new Promise((resolve, reject) => {
    let header: string[] = [];
    const preview: string[][] = [];
    const ids = new Set<string>();
    let chunksRead = 0;
    const chunkSize = 64 * 1024;
    Papa.parse<string[]>(file, {
      delimiter: ",",
      skipEmptyLines: "greedy",
      chunkSize,
      chunk(result, parser) {
        try {
          if (result.errors.length)
            throw new Error("Invalid CSV: " + result.errors[0].message);
          for (const row of result.data) {
            if (!header.length) {
              header = row.map((cell) => cell.trim());
              const columns = header.join(",");
              if (
                columns !== "recipientId,email,phone" &&
                columns !== "recipientId,email,phone,timezone"
              ) {
                throw new Error(
                  "Expected columns recipientId,email,phone and optional timezone.",
                );
              }
              preview.push(header);
              continue;
            }
            const [id, email, phone] = row.map((cell) => cell.trim());
            const number = ids.size + 2;
            if (row.length !== header.length || !id)
              throw new Error(
                "Row " + number + ": check the column count and recipient ID.",
              );
            if (ids.has(id))
              throw new Error("Row " + number + ": duplicate recipient ID.");
            if (
              channel === "EMAIL" &&
              !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
            )
              throw new Error(
                "Row " + number + ": enter a valid email address.",
              );
            if (channel === "SMS" && !/^\+[1-9]\d{6,14}$/.test(phone))
              throw new Error(
                "Row " +
                  number +
                  ": use an international phone number, starting with +.",
              );
            ids.add(id);
            if (preview.length < 6) preview.push(row);
          }
          chunksRead++;
          onProgress(
            Math.min(
              100,
              Math.floor((100 * chunksRead * chunkSize) / file.size),
            ),
          );
        } catch (error) {
          reject(error);
          parser.abort();
        }
      },
      complete() {
        if (!ids.size)
          reject(new Error("Add at least one recipient to the CSV."));
        else resolve({ preview, total: ids.size });
      },
      error: () => reject(new Error("Could not read this file.")),
    });
  });
}
