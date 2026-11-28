/** One line of plain text: no control or direction characters, no links. */
export const clean = (text: string, max: number) =>
  text
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁠-⁩]/g, " ")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
