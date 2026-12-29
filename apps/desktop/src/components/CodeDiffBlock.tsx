import { useMemo, useState } from "react";
import { Columns2, Rows3 } from "lucide-react";

interface CodeDiffBlockProps {
  patchText?: string;
  lines?: { tag: "equal" | "insert" | "delete"; content: string }[];
  emptyMessage?: string;
  allowSplitToggle?: boolean;
}

export function CodeDiffBlock({
  patchText,
  lines,
  emptyMessage = "Clean Git working tree (no uncommitted diff).",
  allowSplitToggle = true,
}: CodeDiffBlockProps) {
  const [viewMode, setViewMode] = useState<"unified" | "split">("unified");

  const parsedLines = useMemo(() => {
    if (lines && lines.length > 0) {
      return lines.map((l, idx) => {
        const raw = l.content.replace(/\n$/, "");
        let kind: "meta" | "hunk" | "add" | "del" | "ctx" =
          l.tag === "insert" ? "add" : l.tag === "delete" ? "del" : "ctx";
        if (raw.startsWith("diff --git") || raw.startsWith("index ") || raw.startsWith("--- ") || raw.startsWith("+++ ")) {
          kind = "meta";
        } else if (raw.startsWith("@@")) {
          kind = "hunk";
        }
        return { num: idx + 1, kind, text: raw };
      });
    }
    if (!patchText) return [];
    return patchText.split(/\r?\n/).map((raw, idx) => {
      let kind: "meta" | "hunk" | "add" | "del" | "ctx" = "ctx";
      if (raw.startsWith("diff --git") || raw.startsWith("index ") || raw.startsWith("--- ") || raw.startsWith("+++ ")) {
        kind = "meta";
      } else if (raw.startsWith("@@")) {
        kind = "hunk";
      } else if (raw.startsWith("+")) {
        kind = "add";
      } else if (raw.startsWith("-")) {
        kind = "del";
      }
      return { num: idx + 1, kind, text: raw };
    });
  }, [patchText, lines]);

  const splitPairs = useMemo(() => {
    const pairs: {
      left?: { num: number; kind: string; text: string };
      right?: { num: number; kind: string; text: string };
    }[] = [];
    let i = 0;
    while (i < parsedLines.length) {
      const cur = parsedLines[i];
      if (cur.kind === "del") {
        const dels: typeof parsedLines = [];
        const adds: typeof parsedLines = [];
        while (i < parsedLines.length && parsedLines[i].kind === "del") {
          dels.push(parsedLines[i++]);
        }
        while (i < parsedLines.length && parsedLines[i].kind === "add") {
          adds.push(parsedLines[i++]);
        }
        const count = Math.max(dels.length, adds.length);
        for (let k = 0; k < count; k++) {
          pairs.push({ left: dels[k], right: adds[k] });
        }
      } else if (cur.kind === "add") {
        pairs.push({ right: cur });
        i++;
      } else {
        pairs.push({ left: cur, right: cur });
        i++;
      }
    }
    return pairs;
  }, [parsedLines]);

  if (parsedLines.length === 0) {
    return (
      <div
        className="p-4 rounded-md border text-xs"
        style={{
          borderColor: "var(--border-hairline)",
          color: "var(--text-muted)",
          backgroundColor: "var(--log-bg)",
        }}
      >
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {allowSplitToggle && (
        <div className="flex justify-end gap-1">
          <button
            onClick={() => setViewMode("unified")}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer"
            style={{
              backgroundColor: viewMode === "unified" ? "var(--accent-soft)" : "transparent",
              color: viewMode === "unified" ? "var(--accent-primary)" : "var(--text-muted)",
              borderColor: viewMode === "unified" ? "var(--accent-primary)" : "var(--border-hairline)",
            }}
          >
            <Rows3 className="w-3 h-3" />
            Unified
          </button>
          <button
            onClick={() => setViewMode("split")}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer"
            style={{
              backgroundColor: viewMode === "split" ? "var(--accent-soft)" : "transparent",
              color: viewMode === "split" ? "var(--accent-primary)" : "var(--text-muted)",
              borderColor: viewMode === "split" ? "var(--accent-primary)" : "var(--border-hairline)",
            }}
          >
            <Columns2 className="w-3 h-3" />
            Split
          </button>
        </div>
      )}

      <div
        className="rounded-md border overflow-auto max-h-80 font-mono-tabular text-[11px]"
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--log-bg)",
        }}
      >
        {viewMode === "unified" ? (
          parsedLines.map((row) => {
            const bg =
              row.kind === "add"
                ? "var(--diff-add-bg)"
                : row.kind === "del"
                ? "var(--diff-del-bg)"
                : row.kind === "hunk"
                ? "var(--accent-soft)"
                : row.kind === "meta"
                ? "var(--bg-subtle)"
                : "transparent";

            const color =
              row.kind === "add"
                ? "var(--diff-add-text)"
                : row.kind === "del"
                ? "var(--diff-del-text)"
                : row.kind === "hunk"
                ? "var(--accent-primary)"
                : row.kind === "meta"
                ? "var(--text-secondary)"
                : "var(--text-primary)";

            return (
              <div
                key={row.num}
                className="flex border-b last:border-b-0"
                style={{
                  backgroundColor: bg,
                  color,
                  borderColor: "var(--border-hairline)",
                }}
              >
                <span
                  className="w-9 shrink-0 select-none text-right pr-2 py-0.5 border-r"
                  style={{
                    color: "var(--log-gutter)",
                    borderColor: "var(--border-hairline)",
                  }}
                >
                  {row.num}
                </span>
                <span className="px-2.5 py-0.5 whitespace-pre flex-1">{row.text}</span>
              </div>
            );
          })
        ) : (
          <div className="min-w-[600px]">
            {splitPairs.map((pair, idx) => (
              <div
                key={idx}
                className="grid grid-cols-2 border-b last:border-b-0"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <div
                  className="px-2 py-0.5 whitespace-pre overflow-hidden text-ellipsis border-r"
                  style={{
                    borderColor: "var(--border-hairline)",
                    backgroundColor:
                      pair.left?.kind === "del"
                        ? "var(--diff-del-bg)"
                        : pair.left?.kind === "hunk"
                        ? "var(--accent-soft)"
                        : "transparent",
                    color:
                      pair.left?.kind === "del"
                        ? "var(--diff-del-text)"
                        : pair.left?.kind === "hunk"
                        ? "var(--accent-primary)"
                        : "var(--text-primary)",
                  }}
                >
                  {pair.left?.text ?? ""}
                </div>
                <div
                  className="px-2 py-0.5 whitespace-pre overflow-hidden text-ellipsis"
                  style={{
                    backgroundColor:
                      pair.right?.kind === "add"
                        ? "var(--diff-add-bg)"
                        : pair.right?.kind === "hunk"
                        ? "var(--accent-soft)"
                        : "transparent",
                    color:
                      pair.right?.kind === "add"
                        ? "var(--diff-add-text)"
                        : pair.right?.kind === "hunk"
                        ? "var(--accent-primary)"
                        : "var(--text-primary)",
                  }}
                >
                  {pair.right?.text ?? ""}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
