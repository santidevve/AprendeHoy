import type {
  CumulativeWordPoint,
  DailyMinutePoint,
  DashboardRawData,
  DashboardStats,
  LearningWordItem,
  StatsRange,
} from '@/types/domain';

const SHORT_WEEKDAYS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
const SHORT_MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function rangeToDays(range: StatsRange): number {
  if (range === '7d') return 7;
  if (range === '90d') return 90;
  return 30;
}

function addUtcDays(isoDate: string, offsetDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

function formatAxisLabel(isoDate: string, range: StatsRange, index: number, total: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (range === '7d') {
    return SHORT_WEEKDAYS[dt.getUTCDay()];
  }
  if (index === total - 1) return 'Hoy';
  if (range === '30d') {
    if (index === 0 || (index % 7 === 0 && index < total - 3)) {
      return `${d} ${SHORT_MONTHS[m - 1]}`;
    }
    return '';
  }
  // 90d: mark start and monthly ticks (avoiding collision with 'Hoy')
  if (index === 0 || (d === 1 && index < total - 5)) {
    return SHORT_MONTHS[m - 1];
  }
  return '';
}

export function computeDashboardStats(raw: DashboardRawData): DashboardStats {
  const days = rangeToDays(raw.range);
  const startDate = addUtcDays(raw.todayIso, -(days - 1));
  const nowMs = Date.now();

  // Map daily study logs by date
  const logByDate = new Map(raw.dailyLogs.map((l) => [l.studied_on, l]));

  // Build full daily minutes series across the requested window
  const dailyMinutesSeries: DailyMinutePoint[] = [];
  let sumMinutes = 0;

  for (let i = 0; i < days; i++) {
    const date = addUtcDays(startDate, i);
    const log = logByDate.get(date);
    const readingMinutes = log ? Math.round(log.reading_seconds / 60) : 0;
    const reviewMinutes = log ? Math.round(log.review_seconds / 60) : 0;
    const minutes = log ? Math.round((log.reading_seconds + log.review_seconds) / 60) : 0;
    sumMinutes += minutes;
    dailyMinutesSeries.push({
      date,
      label: formatAxisLabel(date, raw.range, i, days),
      minutes,
      readingMinutes,
      reviewMinutes,
      metGoal: minutes >= raw.dailyGoalMinutes,
    });
  }

  const todayLog = logByDate.get(raw.todayIso);
  const todayMinutes = todayLog
    ? Math.round((todayLog.reading_seconds + todayLog.review_seconds) / 60)
    : 0;
  const averageDailyMinutes = days > 0 ? Math.round(sumMinutes / days) : 0;

  // Vocabulary KPIs
  let knownTotal = 0;
  let knownBeforeRange = 0;
  let learningTotal = 0;
  let dueTodayCount = 0;
  const knownByDate = new Map<string, number>();
  const learningCandidates: LearningWordItem[] = [];

  for (const item of raw.userVocabulary) {
    if (item.status === 'known') {
      knownTotal += 1;
      const learnedDay = (item.learned_at ?? item.updated_at).slice(0, 10);
      if (learnedDay < startDate) {
        knownBeforeRange += 1;
      } else {
        knownByDate.set(learnedDay, (knownByDate.get(learnedDay) ?? 0) + 1);
      }
    } else if (item.status === 'learning') {
      learningTotal += 1;
      if (Date.parse(item.next_review_at) <= nowMs) {
        dueTodayCount += 1;
      }
      learningCandidates.push({
        userVocabularyId: item.id,
        displayTerm: item.term.display_term,
        translation: item.term.cached_translation,
        nextReviewAt: item.next_review_at,
        repetitions: item.repetitions,
      });
    }
  }

  // Sort active learning words: earliest review due first, then newest
  learningCandidates.sort(
    (a, b) => Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt)
  );
  const learningNow = learningCandidates.slice(0, 5);

  // Build cumulative known words curve
  const cumulativeWordsSeries: CumulativeWordPoint[] = [];
  let runningKnown = knownBeforeRange;
  for (let i = 0; i < days; i++) {
    const date = addUtcDays(startDate, i);
    runningKnown += knownByDate.get(date) ?? 0;
    cumulativeWordsSeries.push({
      date,
      label: formatAxisLabel(date, raw.range, i, days),
      totalKnown: runningKnown,
    });
  }
  const knownDeltaInRange = Math.max(0, knownTotal - knownBeforeRange);

  // SRS retention rate from review_logs within range
  const reviewsInRange = raw.reviewLogs.length;
  const correctReviews = raw.reviewLogs.filter((r) => r.quality >= 2).length;
  const retentionRate =
    reviewsInRange > 0 ? Math.round((correctReviews / reviewsInRange) * 100) : null;

  const estimatedReviewMinutes = dueTodayCount > 0 ? Math.max(1, Math.ceil(dueTodayCount / 6)) : 0;

  return {
    range: raw.range,
    knownTotal,
    knownDeltaInRange,
    learningTotal,
    dueTodayCount,
    estimatedReviewMinutes,
    retentionRate,
    reviewsInRange,
    todayMinutes,
    dailyGoalMinutes: raw.dailyGoalMinutes,
    averageDailyMinutes,
    streakDays: raw.streakDays,
    dailyMinutesSeries,
    cumulativeWordsSeries,
    learningNow,
  };
}
