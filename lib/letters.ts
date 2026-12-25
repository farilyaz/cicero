/** 0x80 to 0x9f in the usual character set of Windows. Some versions of Node leave these out, and lose every €, ’ and –. */
const WINDOWS = "€\x81‚ƒ„…†‡ˆ‰Š‹Œ\x8dŽ\x8f\x90‘’“”•–—˜™š›œ\x9džŸ";

/** Turns bytes into text. Throws when nobody knows the character set. */
export function lettersOf(bytes: Uint8Array, charset = "windows-1252"): string {
  const d = new TextDecoder(charset), text = d.decode(bytes);
  return d.encoding === "windows-1252" ? text.replace(/[\x80-\x9f]/g, (c) => WINDOWS[c.charCodeAt(0) - 128]) : text;
}
