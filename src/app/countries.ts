// Country choices are independent of the smaller phone-format catalogue.
const codes = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP
KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY
MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY
QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ
VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.split(/\s+/);
const names = new Intl.DisplayNames(["en"], { type: "region" });
// Keep the spellings used by the existing grant lists. Include common search terms.
const aliases: Record<string, string[]> = {
  CD: ["Congo (DRC)", "Democratic Republic of the Congo"], CG: ["Congo (Republic)", "Republic of the Congo"],
  CI: ["Ivory Coast"], ST: ["Sao Tome and Principe"], PS: ["Palestine"], TR: ["Turkey", "Türkiye"],
  US: ["United States", "USA", "United States of America"], GB: ["United Kingdom", "UK"],
  AE: ["United Arab Emirates", "UAE"], KR: ["South Korea", "Republic of Korea"],
};
export const COUNTRY_OPTIONS = codes.map((value) => {
  const name = names.of(value) ?? value;
  const [label, ...other] = aliases[value] ?? [name];
  return { value, label, keywords: [name, ...other] };
}).sort((a, b) => a.value === "IN" ? -1 : b.value === "IN" ? 1 : a.label.localeCompare(b.label));

const byName = new Map(COUNTRY_OPTIONS.flatMap((o) =>
  [o.value, o.label, ...o.keywords].map((key) => [key.toLowerCase(), o] as const)));
export function countryOption(input: unknown) {
  return typeof input === "string" ? byName.get(input.trim().toLowerCase()) ?? null : null;
}
