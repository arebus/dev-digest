/* CriticalPathsSection — rows: path — reason — Open (GitHub blob at the tour commit). */
import type { OnboardingTour } from "@devdigest/shared";
import { c } from "../../cardStyles";
import { OpenLink } from "../OpenLink";
import { PathText } from "../PathText";
import { SectionCard } from "../SectionCard";

export function CriticalPathsSection({ tour, repoFullName, title }: { tour: OnboardingTour; repoFullName: string; title: string }) {
  const { items, note } = tour.critical_paths;
  return (
    <SectionCard id="critical" title={title} icon="Target" note={note}>
      {items.map((i) => (
        <div key={i.path} style={c.row}>
          <PathText path={i.path} />
          {i.reason && <span style={c.muted}>— {i.reason}</span>}
          <OpenLink repoFullName={repoFullName} sha={tour.commit_sha} path={i.path} />
        </div>
      ))}
    </SectionCard>
  );
}
