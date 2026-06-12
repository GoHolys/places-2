const MAX_ADMIN_DISPLAY_NUMBER = 999_999_999;

const integerFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
  useGrouping: true
});

const decimalFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
  useGrouping: true
});

export function formatAdminInteger(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
    return "";
  }
  if (value > MAX_ADMIN_DISPLAY_NUMBER) {
    return `${integerFormatter.format(MAX_ADMIN_DISPLAY_NUMBER)}+`;
  }
  return integerFormatter.format(value);
}

export function formatAdminDecimal(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value < 0) {
    return "";
  }
  if (value > MAX_ADMIN_DISPLAY_NUMBER) {
    return `${decimalFormatter.format(MAX_ADMIN_DISPLAY_NUMBER)}+`;
  }
  return decimalFormatter.format(value);
}
