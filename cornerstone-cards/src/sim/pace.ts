// Estimated active play time from the pace constants. Used by `npm run pace` and a unit test.
import { PACE, LIVE_DAY_SECONDS, AUTO_DAY_SECONDS, DAYS_PER_MONTH, REPORT_EVERY_MONTHS } from '../data/config';

export interface PaceEstimate { perMonthMin: number; quarterReportMin: number; perYearMin: number; lines: [string, number][] }

export function estimatePace(months = 12): PaceEstimate {
  const live = PACE.liveDaysPerMonth;
  const auto = DAYS_PER_MONTH - live;
  const lines: [string, number][] = [
    ['Live days', live * LIVE_DAY_SECONDS],
    ['Auto days', auto * AUTO_DAY_SECONDS],
    ['Planning (live days)', live * PACE.planSecondsLiveDay],
    ['Planning (auto days)', auto * PACE.planSecondsPerDay],
    ['Day close summaries', DAYS_PER_MONTH * PACE.closeSummarySecondsPerDay + live * 15],
    ['Pop-ups', PACE.popupSecondsPerMonth],
    ['Silent month close', PACE.silentCloseSeconds],
  ];
  const perMonth = lines.reduce((t, [, s]) => t + s, 0) / 60;
  const quarterReportMin = PACE.quarterReportSeconds / 60;
  const reports = Math.floor(months / REPORT_EVERY_MONTHS);
  return { perMonthMin: perMonth, quarterReportMin, perYearMin: perMonth * months + reports * quarterReportMin, lines };
}
