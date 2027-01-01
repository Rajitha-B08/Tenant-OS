// Shows a date from the API in the user's own format, for example "Jan 4, 2027, 8:41 AM"
export function formatDateTime(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}