/* ReadingPathSection — numbered list of paths with their "why read this" lines. */
import type { OnboardingTour } from "@devdigest/shared";
import { c } from "../../cardStyles";
import { PathText } from "../PathText";
import { SectionCard } from "../SectionCard";

export function ReadingPathSection({ tour, title }: { tour: OnboardingTour; title: string }) {
  const { items, note } = tour.reading_path;
  return (
    <SectionCard id="reading" title={title} icon="ListChecks" note={note}>
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        {items.map((i, n) => (
          <li key={i.path} style={c.row}>
            <span style={c.num}>{n + 1}</span>
            <PathText path={i.path} />
            {i.why && <span style={c.muted}>— {i.why}</span>}
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}
