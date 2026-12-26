import localFont from "next/font/local";

// Syne and Manrope (both SIL Open Font License), kept in the project so that a build never depends on Google Fonts.
// Two files per family: "latin", and "latin-ext" for letters such as ş, ğ and İ, which loads only when they are used.
const syneLatin = localFont({ src: "./fonts/syne-latin.woff2", weight: "700 800", display: "swap", preload: true, adjustFontFallback: "Arial",
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }] });
const syneExt = localFont({ src: "./fonts/syne-latin-ext.woff2", weight: "700 800", display: "swap", preload: false, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" }] });
const manropeLatin = localFont({ src: "./fonts/manrope-latin.woff2", weight: "400 800", display: "swap", preload: true, adjustFontFallback: "Arial",
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }] });
const manropeExt = localFont({ src: "./fonts/manrope-latin-ext.woff2", weight: "400 800", display: "swap", preload: false, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" }] });

export const FONTS = {
  display: `${syneExt.style.fontFamily}, ${syneLatin.style.fontFamily}`,
  body: `${manropeExt.style.fontFamily}, ${manropeLatin.style.fontFamily}`
};
