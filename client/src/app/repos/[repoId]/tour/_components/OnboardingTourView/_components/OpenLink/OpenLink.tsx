/* OpenLink — the GitHub blob of a path at the tour's commit, in a new tab. */
import { useTranslations } from "next-intl";
import { githubBlobUrl } from "@/lib/github-urls";
import { c } from "../../cardStyles";

export function OpenLink({ repoFullName, sha, path }: { repoFullName: string; sha: string; path: string }) {
  const t = useTranslations("onboarding");
  return (
    <a
      href={githubBlobUrl(repoFullName, sha, path)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("openLabel", { path })}
      style={c.link}
    >
      {t("open")}
    </a>
  );
}
