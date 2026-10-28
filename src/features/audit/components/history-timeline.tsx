import { describeEvent } from "../describe";
import type { AuditEvent } from "../queries";

export function HistoryTimeline({ events: all }: { events: AuditEvent[] }) {
  const events = all.map((e) => ({ ...e, text: describeEvent(e) })).filter((e) => e.text !== null);
  if (events.length === 0) return <p className="text-sm text-muted-foreground">No history yet.</p>;
  return (
    <ol className="space-y-3 border-l pl-4">
      {events.map((e) => (
        <li key={e.id} className="relative text-sm">
          <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-muted-foreground/40" />
          <div>{e.text}</div>
          <div className="text-xs text-muted-foreground">
            {e.actorName} · {new Date(e.occurredAt).toLocaleString("en-PH")}
          </div>
        </li>
      ))}
    </ol>
  );
}
