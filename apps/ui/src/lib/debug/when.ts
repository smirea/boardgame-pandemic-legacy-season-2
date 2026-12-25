/** A time as the debug lists show it, such as "Dec 24, 08:15 PM". */
export const when = (at: number) =>
  new Date(at).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
