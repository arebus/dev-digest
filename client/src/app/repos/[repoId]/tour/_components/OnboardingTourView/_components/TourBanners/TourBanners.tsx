/* TourBanners — skeleton, fallback and stale notices, all derived during render. */
"use client";

import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { OnboardingGenerateResponse, OnboardingReadiness, OnboardingTour } from "@devdigest/shared";
import { relativeAgo } from "@/lib/context-docs";
import { c } from "../../cardStyles";
import { hasResyncReason, shortSha } from "../../helpers";

export function TourBanners({
  tour,
  readiness,
  attempt,
  regenerating,
  resyncing,
  onRegenerate,
  onResync,
}: {
  tour: OnboardingTour;
  readiness: OnboardingReadiness;
  attempt: OnboardingGenerateResponse["attempt"] | undefined;
  regenerating: boolean;
  resyncing: boolean;
  onRegenerate: () => void;
  onResync: () => void;
}) {
  const t = useTranslations("onboarding");
  const reasonList = (reasons: readonly string[]) => (
    <ul style={{ margin: 0, paddingLeft: 18 }}>
      {reasons.map((r) => (
        <li key={r}>{t(`reasons.${r}`)}</li>
      ))}
    </ul>
  );
  const ago = relativeAgo(tour.generated_at);
  const agoText = ago ? t(`ago.${ago.key}`, { count: ago.count }) : "";
  const fellBack = attempt?.outcome === "skeleton" && tour.mode === "full";
  return (
    <>
      {tour.mode === "skeleton" && (
        <div role="status" style={c.banner}>
          <span>{t("banners.skeleton")}</span>
          {reasonList(tour.status_reasons)}
          {hasResyncReason(tour.status_reasons) && (
            <div>
              <Button size="sm" icon="RefreshCw" loading={resyncing} onClick={onResync}>
                {resyncing ? t("banners.resyncing") : t("banners.resync")}
              </Button>
            </div>
          )}
        </div>
      )}
      {fellBack && attempt && (
        <div role="status" style={c.banner}>
          <span>{t("banners.fallback")}</span>
          {reasonList(attempt.status_reasons)}
          <span>{t("banners.fallbackKept", { ago: agoText })}</span>
        </div>
      )}
      {readiness.stale && (
        <div role="status" style={c.banner}>
          <span>{t("banners.stale", { oldSha: shortSha(tour.index_sha), newSha: shortSha(readiness.index_sha) })}</span>
          <div>
            <Button size="sm" icon="RefreshCw" disabled={regenerating || !readiness.cloned} onClick={onRegenerate}>
              {t("regenerate")}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
