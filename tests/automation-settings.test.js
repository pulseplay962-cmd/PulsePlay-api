import test from "node:test";
import assert from "node:assert/strict";

import {
    AUTO_PUBLISH_DEFAULT,
    isTwitchAutoPublishEnabled
} from "../services/workers/automationSettings.js";

test("twitch auto-publish defaults on when the variable is unset", () => {
    assert.equal(AUTO_PUBLISH_DEFAULT, true);
    assert.equal(isTwitchAutoPublishEnabled({}), true);
});

test("blank values fall back to the default", () => {
    assert.equal(isTwitchAutoPublishEnabled({ AUTO_PUBLISH: "" }), true);
    assert.equal(isTwitchAutoPublishEnabled({ AUTO_PUBLISH: "   " }), true);
});

test("explicit false values disable twitch auto-publish", () => {
    for (const value of ["false", "FALSE", "0", "no", "off", " false "]) {
        assert.equal(
            isTwitchAutoPublishEnabled({ AUTO_PUBLISH: value }),
            false,
            `expected "${value}" to disable auto-publish`
        );
    }
});

test("explicit true values keep twitch auto-publish on", () => {
    for (const value of ["true", "TRUE", "1", "yes", "on"]) {
        assert.equal(
            isTwitchAutoPublishEnabled({ AUTO_PUBLISH: value }),
            true,
            `expected "${value}" to enable auto-publish`
        );
    }
});

test("unrecognized values keep the documented default", () => {
    assert.equal(isTwitchAutoPublishEnabled({ AUTO_PUBLISH: "sometimes" }), true);
});
