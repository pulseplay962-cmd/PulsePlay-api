/**
 * Weekly package window.
 *
 * Weekly content is generated for the next Monday-Friday block. The scheduler
 * uses this window to decide whether a package already exists, so an hourly
 * run cannot queue the same five articles over and over.
 *
 * The window rolls onto the following week on Saturday: from Saturday onward
 * the "coming" week is the next one, which matches the Friday-to-Sunday
 * generation runs the site used before automation.
 */

export function isoDate(date) {
    return date.toISOString().slice(0, 10);
}

export function getPackageWeekDates(reference = new Date()) {
    const anchor = new Date(
        Date.UTC(
            reference.getUTCFullYear(),
            reference.getUTCMonth(),
            reference.getUTCDate()
        )
    );

    // Mid-week anchor: header forward two days, then back to that week's Monday.
    anchor.setUTCDate(anchor.getUTCDate() + 2);

    const daysSinceMonday = (anchor.getUTCDay() + 6) % 7;

    const monday = new Date(anchor);
    monday.setUTCDate(anchor.getUTCDate() - daysSinceMonday);

    return [0, 1, 2, 3, 4].map((offset) => {
        const day = new Date(monday);
        day.setUTCDate(monday.getUTCDate() + offset);
        return isoDate(day);
    });
}

export default {
    getPackageWeekDates,
    isoDate
};
