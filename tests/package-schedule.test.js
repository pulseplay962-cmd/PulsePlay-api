import test from "node:test";
import assert from "node:assert/strict";

import { getPackageWeekDates } from "../services/workers/packageSchedule.js";

function windowFor(isoDate) {
    return getPackageWeekDates(new Date(`${isoDate}T13:00:00Z`));
}

test("Sunday targets the coming Monday to Friday", () => {
    assert.deepEqual(windowFor("2026-11-01"), [
        "2026-11-02",
        "2026-11-03",
        "2026-11-04",
        "2026-11-05",
        "2026-11-06"
    ]);
});

test("Saturday rolls onto the following week", () => {
    assert.deepEqual(windowFor("2026-11-07"), [
        "2026-11-09",
        "2026-11-10",
        "2026-11-11",
        "2026-11-12",
        "2026-11-13"
    ]);
});

test("midweek stays on the current package week", () => {
    assert.deepEqual(windowFor("2026-11-04"), [
        "2026-11-02",
        "2026-11-03",
        "2026-11-04",
        "2026-11-05",
        "2026-11-06"
    ]);
});

test("the window is always five consecutive weekdays", () => {
    for (const day of ["2026-11-01", "2026-11-04", "2026-11-07", "2026-12-06"]) {
        const dates = windowFor(day);

        assert.equal(dates.length, 5);

        dates.forEach((date, index) => {
            const parsed = new Date(`${date}T00:00:00Z`);
            const weekday = parsed.getUTCDay();

            assert.ok(weekday >= 1 && weekday <= 5, `${date} should be a weekday`);

            if (index > 0) {
                const previous = new Date(`${dates[index - 1]}T00:00:00Z`);
                const diff = (parsed - previous) / (24 * 60 * 60 * 1000);
                assert.equal(diff, 1, "dates should be consecutive");
            }
        });
    }
});
