/** A day as it is kept in the files: YYYY-MM-DD, where the household is. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** That day at noon, so no time zone or clock change moves it. */
export const dayDate = (iso: string) => new Date(`${iso}T12:00`);
