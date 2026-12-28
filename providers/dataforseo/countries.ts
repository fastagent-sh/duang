// What DataForSEO calls each country: the numeric location of Google's own geographic targets, which
// its keyword endpoints take as `location_code`. The task asks with a two-letter country code, so a
// provider that wants a number has this table.
//
// Taken from the answer of `GET /v3/dataforseo_labs/locations_and_languages`, which is free and was
// read on 2026-11-09: the entries without a parent (the countries, and Hong Kong and Taiwan, which it
// calls regions), by `country_iso_code`. That is the list Labs has keywords for. The Google Ads endpoint has its own locations list, which an
// account that is not yet verified cannot read, so that the codes are the same there is expected,
// not seen.
export const COUNTRY_LOCATIONS: Readonly<Record<string, number>> = {
  ae: 2784, // United Arab Emirates
  al: 2008, // Albania
  am: 2051, // Armenia
  ao: 2024, // Angola
  ar: 2032, // Argentina
  at: 2040, // Austria
  au: 2036, // Australia
  az: 2031, // Azerbaijan
  ba: 2070, // Bosnia and Herzegovina
  bd: 2050, // Bangladesh
  be: 2056, // Belgium
  bf: 2854, // Burkina Faso
  bg: 2100, // Bulgaria
  bh: 2048, // Bahrain
  bo: 2068, // Bolivia
  br: 2076, // Brazil
  ca: 2124, // Canada
  ch: 2756, // Switzerland
  ci: 2384, // Cote d'Ivoire
  cl: 2152, // Chile
  cm: 2120, // Cameroon
  co: 2170, // Colombia
  cr: 2188, // Costa Rica
  cy: 2196, // Cyprus
  cz: 2203, // Czechia
  de: 2276, // Germany
  dk: 2208, // Denmark
  dz: 2012, // Algeria
  ec: 2218, // Ecuador
  ee: 2233, // Estonia
  eg: 2818, // Egypt
  es: 2724, // Spain
  fi: 2246, // Finland
  fr: 2250, // France
  gb: 2826, // United Kingdom
  gh: 2288, // Ghana
  gr: 2300, // Greece
  gt: 2320, // Guatemala
  hk: 2344, // Hong Kong
  hr: 2191, // Croatia
  hu: 2348, // Hungary
  id: 2360, // Indonesia
  ie: 2372, // Ireland
  il: 2376, // Israel
  in: 2356, // India
  it: 2380, // Italy
  jo: 2400, // Jordan
  jp: 2392, // Japan
  ke: 2404, // Kenya
  kh: 2116, // Cambodia
  kr: 2410, // South Korea
  kz: 2398, // Kazakhstan
  lk: 2144, // Sri Lanka
  lt: 2440, // Lithuania
  lv: 2428, // Latvia
  ma: 2504, // Morocco
  mc: 2492, // Monaco
  md: 2498, // Moldova
  mk: 2807, // North Macedonia
  mm: 2104, // Myanmar (Burma)
  mt: 2470, // Malta
  mx: 2484, // Mexico
  my: 2458, // Malaysia
  ng: 2566, // Nigeria
  ni: 2558, // Nicaragua
  nl: 2528, // Netherlands
  no: 2578, // Norway
  nz: 2554, // New Zealand
  pa: 2591, // Panama
  pe: 2604, // Peru
  ph: 2608, // Philippines
  pk: 2586, // Pakistan
  pl: 2616, // Poland
  pt: 2620, // Portugal
  py: 2600, // Paraguay
  ro: 2642, // Romania
  rs: 2688, // Serbia
  sa: 2682, // Saudi Arabia
  se: 2752, // Sweden
  sg: 2702, // Singapore
  si: 2705, // Slovenia
  sk: 2703, // Slovakia
  sn: 2686, // Senegal
  sv: 2222, // El Salvador
  th: 2764, // Thailand
  tn: 2788, // Tunisia
  tr: 2792, // Turkiye
  tw: 2158, // Taiwan
  ua: 2804, // Ukraine
  us: 2840, // United States
  uy: 2858, // Uruguay
  ve: 2862, // Venezuela
  vn: 2704, // Vietnam
  za: 2710, // South Africa
};
