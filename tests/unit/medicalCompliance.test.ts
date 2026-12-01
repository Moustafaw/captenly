import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findProhibitedMedicalKeyword } from "@/lib/medicalCompliance";

describe("Law 3/1985 medical compliance guardrails", () => {
  it("flags newly covered Arabic and English medical/supplement claims", () => {
    assert.equal(findProhibitedMedicalKeyword("برنامج علاج إصابات الركبة والكتف"), "علاج إصابات");
    assert.equal(findProhibitedMedicalKeyword("تأهيل وعلاج غضروف الظهر بالسباحة"), "علاج غضروف");
    assert.equal(findProhibitedMedicalKeyword("برامج وصفات مكملات غذائية للناشئين"), "وصفات مكملات");
    assert.equal(findProhibitedMedicalKeyword("Physical therapy & injury treatment"), "physical therapy");
    assert.equal(findProhibitedMedicalKeyword("Custom supplement plan injury treatment"), "injury treatment");
    assert.ok(findProhibitedMedicalKeyword("Custom supplement prescription plan"));
  });

  it("allows legitimate swimming instruction and lifeguarding copy", () => {
    assert.equal(
      findProhibitedMedicalKeyword("تعليم السباحة الحرة وتأسيس البراعم مع شهادة إنقاذ مائي EDLF"),
      null
    );
    assert.equal(
      findProhibitedMedicalKeyword("تطوير التكنيك والسرعة لسباقات 50 متر فراشة وحرة"),
      null
    );
  });
});
