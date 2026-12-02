import { describe, expect, it } from "vitest";
import { formatMonth, parseRupees, rupees, rupeesShort } from "./format";

describe("format", () => {
  it("formats paise as rupees with Indian grouping", () => {
    expect(rupees(123456789)).toBe("₹12,34,568");
    expect(rupees(123456789, true)).toBe("₹12,34,567.89");
    expect(rupees(null)).toBe("—");
  });
  it("uses lakh and crore units", () => {
    expect(rupeesShort(258_900_000)).toBe("₹25.89 L");
    expect(rupeesShort(1_250_000_000)).toBe("₹1.25 Cr");
    expect(rupeesShort(870_000)).toBe("₹8,700");
  });
  it("parses typed rupees to exact paise", () => {
    expect(parseRupees("28,300")).toBe(2_830_000);
    expect(parseRupees("₹ 1,442.5")).toBe(144_250);
    expect(parseRupees("0.07")).toBe(7);
    expect(parseRupees("")).toBeNull();
    expect(parseRupees("12.345")).toBeNaN();
    expect(parseRupees("abc")).toBeNaN();
  });
  it("formats months", () => {
    expect(formatMonth("2027-11")).toBe("Nov 2027");
  });
});

import { urlBase64ToUint8Array } from "./push";
describe("push", () => {
  it("decodes base64url keys", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID"))).toEqual([1, 2, 3]);
    expect(Array.from(urlBase64ToUint8Array("-_8"))).toEqual([251, 255]);
  });
});
