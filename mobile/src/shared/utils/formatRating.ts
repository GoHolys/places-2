const MAX_REVIEW_COUNT_DISPLAY = 999_999_999;

const reviewCountFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
  useGrouping: true
});

export function formatRating(
  rating: number | null | undefined,
  reviewCount: number | null | undefined
): string {
  if (
    rating === null ||
    rating === undefined ||
    !Number.isFinite(rating) ||
    rating <= 0 ||
    rating > 5
  ) {
    return "No rating";
  }
  const ratingLabel = rating.toFixed(1);
  if (
    reviewCount === null ||
    reviewCount === undefined ||
    !Number.isSafeInteger(reviewCount) ||
    reviewCount <= 0
  ) {
    return ratingLabel;
  }
  if (reviewCount > MAX_REVIEW_COUNT_DISPLAY) {
    return `${ratingLabel} (${reviewCountFormatter.format(MAX_REVIEW_COUNT_DISPLAY)}+)`;
  }
  return `${ratingLabel} (${reviewCountFormatter.format(reviewCount)})`;
}
